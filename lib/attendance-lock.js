// ============================================================================
// IET ONE — AUTHORITATIVE SERVER IST MONTH LOCK & ATTENDANCE UNLOCK UTILITY
// Strictly uses Server Clock in IST (Asia/Kolkata, UTC+05:30)
// Automatically handles 28 / 29 (leap year) / 30 / 31-day months
// ============================================================================

let testClockDate = null;

const MONTH_NAMES = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'
];

/**
 * Test-only clock override hook.
 * Strictly active only when NODE_ENV === 'test'.
 */
function setTestClock(dateInput) {
  if (process.env.NODE_ENV !== 'test') return;
  if (!dateInput) {
    testClockDate = null;
    return;
  }
  const d = new Date(dateInput);
  if (isNaN(d.getTime())) {
    throw new Error(`Invalid test clock date string: ${dateInput}`);
  }
  testClockDate = d;
}

/**
 * Reset test clock override.
 */
function resetTestClock() {
  testClockDate = null;
}

/**
 * Returns current Date object (or test clock if set in test environment).
 */
function getNowIst() {
  if (process.env.NODE_ENV === 'test' && testClockDate !== null) {
    return new Date(testClockDate.getTime());
  }
  return new Date();
}

/**
 * Returns exact IST (Asia/Kolkata, UTC+05:30) calendar components.
 * Independent of server host local timezone.
 */
function getIstInfo(dateObj = getNowIst()) {
  const istOffsetMs = 330 * 60 * 1000; // +05:30 = 330 minutes
  const istTime = new Date(dateObj.getTime() + istOffsetMs);
  const year = istTime.getUTCFullYear();
  const monthNum = istTime.getUTCMonth() + 1;
  const month = String(monthNum).padStart(2, '0');
  const day = String(istTime.getUTCDate()).padStart(2, '0');
  const hours = String(istTime.getUTCHours()).padStart(2, '0');
  const minutes = String(istTime.getUTCMinutes()).padStart(2, '0');
  const seconds = String(istTime.getUTCSeconds()).padStart(2, '0');

  // Days in this month (dynamically handles leap years: Feb 28 or 29, 30, 31)
  const daysInMonth = new Date(Date.UTC(year, monthNum, 0)).getUTCDate();
  const monthName = MONTH_NAMES[monthNum - 1] || 'Mon';

  const yearMonth = `${year}-${month}`;
  const dateStr = `${year}-${month}-${day}`;
  const iso = `${year}-${month}-${day}T${hours}:${minutes}:${seconds}+05:30`;

  return {
    year,
    monthNum,
    month,
    day,
    hours,
    minutes,
    seconds,
    monthName,
    daysInMonth,
    yearMonth,
    dateStr,
    iso,
    rawDate: dateObj
  };
}

/**
 * Checks if targetDateStr (YYYY-MM-DD or YYYY-MM) belongs to a closed previous month.
 */
function isDateInClosedMonth(targetDateStr, currentIstYm = getIstInfo().yearMonth) {
  if (!targetDateStr) return false;
  const targetMonth = targetDateStr.slice(0, 7);
  return targetMonth < currentIstYm;
}

/**
 * Checks if targetDateStr (YYYY-MM-DD or YYYY-MM) belongs to the current editable month.
 */
function isDateInCurrentMonth(targetDateStr, currentIstYm = getIstInfo().yearMonth) {
  if (!targetDateStr) return false;
  const targetMonth = targetDateStr.slice(0, 7);
  return targetMonth === currentIstYm;
}

/**
 * Checks if targetDateStr is in the future compared to current IST date.
 */
function isDateInFuture(targetDateStr, currentIstDateStr = getIstInfo().dateStr) {
  if (!targetDateStr) return false;
  const targetYmd = targetDateStr.slice(0, 10);
  return targetYmd > currentIstDateStr;
}

/**
 * Computes window info and UI label for the current month.
 */
function getMonthlyWindowInfo(dateObj = getNowIst()) {
  const info = getIstInfo(dateObj);
  const windowStart = `${info.yearMonth}-01`;
  const windowEnd = `${info.yearMonth}-${String(info.daysInMonth).padStart(2, '0')}`;
  const label = `Editable Window: ${info.monthName} 1 – ${info.monthName} ${info.daysInMonth} (Closes 1st of next month at 12:00 AM IST)`;

  return {
    currentYearMonth: info.yearMonth,
    currentDate: info.dateStr,
    currentMonthName: info.monthName,
    daysInMonth: info.daysInMonth,
    windowStart,
    windowEnd,
    label
  };
}

/**
 * Atomically transitions any approved unlock requests whose 24-hour expiration has passed.
 */
function expireStaleUnlockRequests(database) {
  if (!database) return 0;
  const now = getNowIst();
  const nowIso = now.toISOString();

  try {
    const res = database.prepare(`
      UPDATE attendance_unlock_requests
      SET status='expired', updated_at=CURRENT_TIMESTAMP
      WHERE status='approved' AND (expires_at IS NOT NULL AND expires_at <= ?)
    `).run(nowIso);
    return res?.changes || 0;
  } catch (e) {
    console.error('Failed to expire stale unlock requests:', e);
    return 0;
  }
}

/**
 * Computes comprehensive lock state for an individual attendance session.
 */
function computeSessionLockState(session, isFinalLocked, activeUnlockRequest, currentIstYm = getIstInfo().yearMonth) {
  const sessionDate = session?.session_date || session?.sessionDate || '';
  const now = getNowIst();

  // 1. HoD Final Locked always takes absolute precedence
  if (isFinalLocked) {
    return {
      lock_state: 'locked_hod_final',
      can_edit: false,
      can_delete: false,
      can_request_unlock: false,
      active_unlock_request: null
    };
  }

  // 2. Current open month
  if (isDateInCurrentMonth(sessionDate, currentIstYm)) {
    return {
      lock_state: 'open_current_month',
      can_edit: true,
      can_delete: true,
      can_request_unlock: false,
      active_unlock_request: null
    };
  }

  // 3. Closed previous month
  const canDelete = false; // Never allowed to delete sessions in closed months

  if (activeUnlockRequest) {
    const isApproved = activeUnlockRequest.status === 'approved';
    const isUnexpired = isApproved && activeUnlockRequest.expires_at && (new Date(activeUnlockRequest.expires_at).getTime() > now.getTime());

    if (isUnexpired) {
      return {
        lock_state: 'unlocked_by_approver',
        can_edit: true,
        can_delete: false,
        can_request_unlock: false,
        active_unlock_request: {
          id: activeUnlockRequest.id,
          status: activeUnlockRequest.status,
          expires_at: activeUnlockRequest.expires_at,
          review_note: activeUnlockRequest.review_note || null,
          approved_at: activeUnlockRequest.approved_at || null
        }
      };
    }

    if (activeUnlockRequest.status === 'pending') {
      return {
        lock_state: 'unlock_pending',
        can_edit: false,
        can_delete: false,
        can_request_unlock: false,
        active_unlock_request: {
          id: activeUnlockRequest.id,
          status: 'pending',
          approver_role: activeUnlockRequest.approver_role,
          created_at: activeUnlockRequest.created_at
        }
      };
    }
  }

  // Otherwise, closed month without an active unlock
  return {
    lock_state: 'locked_month_closed',
    can_edit: false,
    can_delete: canDelete,
    can_request_unlock: true,
    active_unlock_request: activeUnlockRequest && ['rejected', 'expired', 'consumed'].includes(activeUnlockRequest.status)
      ? {
          id: activeUnlockRequest.id,
          status: activeUnlockRequest.status,
          review_note: activeUnlockRequest.review_note || null
        }
      : null
  };
}

module.exports = {
  setTestClock,
  resetTestClock,
  getNowIst,
  getIstInfo,
  isDateInClosedMonth,
  isDateInCurrentMonth,
  isDateInFuture,
  getMonthlyWindowInfo,
  expireStaleUnlockRequests,
  computeSessionLockState
};
