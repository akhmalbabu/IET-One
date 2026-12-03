const { REPORT_REGISTRIES, DEFAULT_TEMPLATES, DEFAULT_LETTERHEAD } = require('./print-registry');

module.exports = function attachPrintPortal(app, ctx) {
  const { db, q, all, run, audit, err, auth, csrf, requireRole, safeInt } = ctx;

  const VALID_REPORT_TYPES = Object.keys(REPORT_REGISTRIES);

  function parseTemplateRow(row) {
    if (!row) return null;
    return {
      id: row.id,
      report_type: row.report_type,
      report_heading: row.report_heading,
      page_orientation: row.page_orientation,
      metadata_fields: JSON.parse(row.metadata_fields_json || '[]'),
      columns: JSON.parse(row.columns_json || '[]'),
      signatures: JSON.parse(row.signatures_json || '[]'),
      display_options: JSON.parse(row.display_options_json || '{}'),
      show_provisional_banner: Boolean(row.show_provisional_banner),
      updated_at: row.updated_at
    };
  }

  function getLetterhead() {
    const row = q('SELECT * FROM print_letterhead_settings WHERE id = 1');
    if (!row) return null;
    const pageMargin = Number(row.page_margin_mm || 12);
    return {
      id: row.id,
      institution_name: row.institution_name,
      subtitle: row.subtitle || '',
      address_line: row.address_line || '',
      logo_data_url: row.logo_data_url || null,
      show_logo: Boolean(row.show_logo),
      watermark_text: row.watermark_text || '',
      show_watermark: Boolean(row.show_watermark),
      font_size_pt: Number(row.font_size_pt || 10),
      page_margin_mm: pageMargin,
      margin_top_mm: Number(row.margin_top_mm ?? pageMargin),
      margin_right_mm: Number(row.margin_right_mm ?? pageMargin),
      margin_bottom_mm: Number(row.margin_bottom_mm ?? pageMargin),
      margin_left_mm: Number(row.margin_left_mm ?? pageMargin),
      show_outline_border: Number(row.show_outline_border ?? 1),
      outline_border_style: row.outline_border_style || 'solid',
      outline_border_width_px: Number(row.outline_border_width_px ?? 1.2),
      outline_inner_padding_mm: Number(row.outline_inner_padding_mm ?? 6),
      footer_note: row.footer_note || '',
      show_page_numbers: Boolean(row.show_page_numbers),
      updated_at: row.updated_at
    };
  }

  // Admin: Get all print templates, letterhead settings, and field registries
  app.get('/api/admin/print-templates', auth, requireRole('INSTITUTION_ADMIN'), (req, res) => {
    try {
      const letterhead = getLetterhead();
      const rows = all('SELECT * FROM print_report_templates ORDER BY id ASC');
      const templates = rows.map(parseTemplateRow);
      return res.json({
        letterhead,
        templates,
        registries: REPORT_REGISTRIES
      });
    } catch (e) {
      return err(res, 'Failed to fetch print template settings: ' + e.message, 500);
    }
  });

  // Admin: Update singleton letterhead settings
  app.put('/api/admin/print-templates/letterhead', auth, csrf, requireRole('INSTITUTION_ADMIN'), (req, res) => {
    try {
      const institutionName = String(req.body?.institution_name || '').trim();
      const subtitle = String(req.body?.subtitle || '').trim();
      const addressLine = String(req.body?.address_line || '').trim();
      let logoDataUrl = req.body?.logo_data_url;
      const showLogo = req.body?.show_logo ? 1 : 0;
      const watermarkText = String(req.body?.watermark_text || '').trim();
      const showWatermark = req.body?.show_watermark ? 1 : 0;
      const fontSizePt = Number(req.body?.font_size_pt ?? 10);
      const pageMarginMm = Number(req.body?.page_margin_mm ?? 12);
      const marginTopMm = Number(req.body?.margin_top_mm ?? pageMarginMm);
      const marginRightMm = Number(req.body?.margin_right_mm ?? pageMarginMm);
      const marginBottomMm = Number(req.body?.margin_bottom_mm ?? pageMarginMm);
      const marginLeftMm = Number(req.body?.margin_left_mm ?? pageMarginMm);
      const showOutlineBorder = (req.body?.show_outline_border === 0 || req.body?.show_outline_border === false) ? 0 : 1;
      const outlineBorderStyle = String(req.body?.outline_border_style || 'solid').toLowerCase();
      const outlineBorderWidthPx = Number(req.body?.outline_border_width_px ?? 1.2);
      const outlineInnerPaddingMm = Number(req.body?.outline_inner_padding_mm ?? 6);
      const footerNote = String(req.body?.footer_note || '').trim();
      const showPageNumbers = req.body?.show_page_numbers ? 1 : 0;

      if (!institutionName || institutionName.length < 3 || institutionName.length > 160) {
        return err(res, 'Institution name must be between 3 and 160 characters.');
      }
      if (subtitle.length > 160) {
        return err(res, 'Subtitle must not exceed 160 characters.');
      }
      if (addressLine.length > 250) {
        return err(res, 'Address line must not exceed 250 characters.');
      }
      if (watermarkText.length > 100) {
        return err(res, 'Watermark text must not exceed 100 characters.');
      }
      if (footerNote.length > 160) {
        return err(res, 'Footer note must not exceed 160 characters.');
      }
      if (!Number.isInteger(fontSizePt) || fontSizePt < 8 || fontSizePt > 13) {
        return err(res, 'Font size must be an integer between 8 and 13 pt.');
      }
      if (!Number.isInteger(pageMarginMm) || pageMarginMm < 5 || pageMarginMm > 30) {
        return err(res, 'Page margin must be an integer between 5 and 30 mm.');
      }
      if (!Number.isInteger(marginTopMm) || marginTopMm < 5 || marginTopMm > 30 ||
          !Number.isInteger(marginRightMm) || marginRightMm < 5 || marginRightMm > 30 ||
          !Number.isInteger(marginBottomMm) || marginBottomMm < 5 || marginBottomMm > 30 ||
          !Number.isInteger(marginLeftMm) || marginLeftMm < 5 || marginLeftMm > 30) {
        return err(res, 'Page margins (top, right, bottom, left) must be integers between 5 and 30 mm.');
      }
      if (!['solid', 'double'].includes(outlineBorderStyle)) {
        return err(res, "Outline border style must be 'solid' or 'double'.");
      }
      if (Number.isNaN(outlineBorderWidthPx) || outlineBorderWidthPx < 0.5 || outlineBorderWidthPx > 3.0) {
        return err(res, 'Outline border width must be between 0.5 and 3.0 px.');
      }
      if (!Number.isInteger(outlineInnerPaddingMm) || outlineInnerPaddingMm < 3 || outlineInnerPaddingMm > 15) {
        return err(res, 'Outline inner frame padding must be an integer between 3 and 15 mm.');
      }

      if (logoDataUrl) {
        logoDataUrl = String(logoDataUrl).trim();
        const match = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$/.exec(logoDataUrl);
        if (!match) {
          return err(res, 'Logo must be a valid PNG, JPEG, or WebP base64 data URL.');
        }
        const base64Data = match[2];
        const approxBytes = Math.ceil((base64Data.length * 3) / 4);
        if (approxBytes > 512000) {
          return err(res, 'Logo image must not exceed 500 KB.');
        }
      } else {
        logoDataUrl = null;
      }

      run(`
        UPDATE print_letterhead_settings SET
          institution_name = ?,
          subtitle = ?,
          address_line = ?,
          logo_data_url = ?,
          show_logo = ?,
          watermark_text = ?,
          show_watermark = ?,
          font_size_pt = ?,
          page_margin_mm = ?,
          margin_top_mm = ?,
          margin_right_mm = ?,
          margin_bottom_mm = ?,
          margin_left_mm = ?,
          show_outline_border = ?,
          outline_border_style = ?,
          outline_border_width_px = ?,
          outline_inner_padding_mm = ?,
          footer_note = ?,
          show_page_numbers = ?,
          updated_by_user_id = ?,
          updated_at = CURRENT_TIMESTAMP
        WHERE id = 1
      `, institutionName, subtitle, addressLine, logoDataUrl, showLogo,
         watermarkText, showWatermark, fontSizePt, pageMarginMm,
         marginTopMm, marginRightMm, marginBottomMm, marginLeftMm,
         showOutlineBorder, outlineBorderStyle, outlineBorderWidthPx, outlineInnerPaddingMm,
         footerNote, showPageNumbers, req.user.id);

      audit(req.user.id, 'LETTERHEAD_SETTINGS_UPDATED', 'print_letterhead_settings', 1, 'Updated global letterhead & page setup');

      return res.json({ ok: true, letterhead: getLetterhead() });
    } catch (e) {
      return err(res, 'Failed to update letterhead settings: ' + e.message, 500);
    }
  });

  // Admin: Update a single report template configuration
  app.put('/api/admin/print-templates/:reportType', auth, csrf, requireRole('INSTITUTION_ADMIN'), (req, res) => {
    try {
      const reportType = String(req.params.reportType || '').trim();
      const registry = REPORT_REGISTRIES[reportType];
      if (!registry) {
        return err(res, 'Unknown report type: ' + reportType, 400);
      }

      const reportHeading = String(req.body?.report_heading || '').trim();
      const pageOrientation = String(req.body?.page_orientation || '').toLowerCase();
      const showProvisionalBanner = req.body?.show_provisional_banner ? 1 : 0;
      const displayOptions = req.body?.display_options && typeof req.body.display_options === 'object' ? req.body.display_options : {};

      if (!reportHeading || reportHeading.length < 3 || reportHeading.length > 120) {
        return err(res, 'Report heading must be between 3 and 120 characters.');
      }
      if (!['portrait', 'landscape'].includes(pageOrientation)) {
        return err(res, "Page orientation must be 'portrait' or 'landscape'.");
      }

      // Validate Metadata fields
      const incomingMeta = Array.isArray(req.body?.metadata_fields) ? req.body.metadata_fields : [];
      const allowedMetaKeys = new Set(registry.available_metadata.map(m => m.key));
      const validMeta = [];
      for (const m of incomingMeta) {
        const key = String(m).trim();
        if (allowedMetaKeys.has(key) && !validMeta.includes(key)) {
          validMeta.push(key);
        }
      }

      // Validate Columns
      const incomingCols = Array.isArray(req.body?.columns) ? req.body.columns : [];
      const allowedColKeys = new Set(registry.available_columns.map(c => c.key));
      const validCols = [];
      const seenColKeys = new Set();

      for (const col of incomingCols) {
        const key = String(col?.key || '').trim();
        if (!key || !allowedColKeys.has(key) || seenColKeys.has(key)) {
          return err(res, 'Invalid or duplicate column key: ' + key);
        }
        seenColKeys.add(key);
        const label = String(col?.label || '').trim();
        if (!label || label.length > 80) {
          return err(res, 'Column label must be between 1 and 80 characters for key: ' + key);
        }
        validCols.push({
          key,
          label,
          enabled: Boolean(col?.enabled)
        });
      }

      const enabledCount = validCols.filter(c => c.enabled).length;
      if (enabledCount === 0) {
        return err(res, 'At least one column must be enabled for this report.');
      }

      // Validate Signatures
      const incomingSigs = Array.isArray(req.body?.signatures) ? req.body.signatures : [];
      const allowedSigKeys = new Set(registry.available_signatures.map(s => s.key));
      const validSigs = [];
      const seenSigKeys = new Set();

      for (const sig of incomingSigs) {
        const key = String(sig?.key || '').trim();
        if (!key || !allowedSigKeys.has(key) || seenSigKeys.has(key)) {
          return err(res, 'Invalid or duplicate signature key: ' + key);
        }
        seenSigKeys.add(key);
        const label = String(sig?.label || '').trim();
        if (!label || label.length > 60) {
          return err(res, 'Signature label must be between 1 and 60 characters for key: ' + key);
        }
        validSigs.push({
          key,
          label,
          enabled: Boolean(sig?.enabled)
        });
      }

      const existing = q('SELECT id FROM print_report_templates WHERE report_type = ?', reportType);
      if (!existing) {
        return err(res, 'Template not found for ' + reportType, 404);
      }

      run(`
        UPDATE print_report_templates SET
          report_heading = ?,
          page_orientation = ?,
          metadata_fields_json = ?,
          columns_json = ?,
          signatures_json = ?,
          display_options_json = ?,
          show_provisional_banner = ?,
          updated_by_user_id = ?,
          updated_at = CURRENT_TIMESTAMP
        WHERE report_type = ?
      `, reportHeading, pageOrientation, JSON.stringify(validMeta), JSON.stringify(validCols),
         JSON.stringify(validSigs), JSON.stringify(displayOptions), showProvisionalBanner, req.user.id, reportType);

      audit(req.user.id, 'PRINT_TEMPLATE_UPDATED', 'print_report_templates', existing.id, `Updated template for ${reportType}`);

      const updatedRow = q('SELECT * FROM print_report_templates WHERE report_type = ?', reportType);
      return res.json({ ok: true, template: parseTemplateRow(updatedRow) });
    } catch (e) {
      return err(res, 'Failed to update report template: ' + e.message, 500);
    }
  });

  // Admin: Reset a single report template to system default
  app.post('/api/admin/print-templates/:reportType/reset', auth, csrf, requireRole('INSTITUTION_ADMIN'), (req, res) => {
    try {
      const reportType = String(req.params.reportType || '').trim();
      const defaultTpl = DEFAULT_TEMPLATES[reportType];
      if (!defaultTpl) {
        return err(res, 'Unknown report type: ' + reportType, 400);
      }

      const existing = q('SELECT id FROM print_report_templates WHERE report_type = ?', reportType);
      if (!existing) {
        return err(res, 'Template not found for ' + reportType, 404);
      }

      run(`
        UPDATE print_report_templates SET
          report_heading = ?,
          page_orientation = ?,
          metadata_fields_json = ?,
          columns_json = ?,
          signatures_json = ?,
          display_options_json = ?,
          show_provisional_banner = ?,
          updated_by_user_id = ?,
          updated_at = CURRENT_TIMESTAMP
        WHERE report_type = ?
      `, defaultTpl.report_heading, defaultTpl.page_orientation,
         JSON.stringify(defaultTpl.metadata_fields),
         JSON.stringify(defaultTpl.columns),
         JSON.stringify(defaultTpl.signatures),
         JSON.stringify(defaultTpl.display_options || {}),
         defaultTpl.show_provisional_banner ? 1 : 0,
         req.user.id, reportType);

      audit(req.user.id, 'PRINT_TEMPLATE_RESET', 'print_report_templates', existing.id, `Reset template for ${reportType}`);

      const updatedRow = q('SELECT * FROM print_report_templates WHERE report_type = ?', reportType);
      return res.json({ ok: true, template: parseTemplateRow(updatedRow) });
    } catch (e) {
      return err(res, 'Failed to reset template: ' + e.message, 500);
    }
  });

  // Effective print templates runtime endpoint (declared before :reportType to avoid route collision)
  app.get('/api/print-templates/effective', auth, (req, res) => {
    try {
      const letterhead = getLetterhead();
      const rows = all('SELECT * FROM print_report_templates ORDER BY id ASC');
      return res.json({
        letterhead,
        templates: rows.map(parseTemplateRow),
        registries: REPORT_REGISTRIES
      });
    } catch (e) {
      return err(res, 'Failed to load effective print settings: ' + e.message, 500);
    }
  });

  // All authenticated users: Fetch letterhead + template for a given report type
  app.get('/api/print-templates/:reportType', auth, (req, res) => {
    try {
      const reportType = String(req.params.reportType || '').trim();
      if (!VALID_REPORT_TYPES.includes(reportType)) {
        return err(res, 'Invalid report type: ' + reportType, 400);
      }

      const letterhead = getLetterhead();
      const row = q('SELECT * FROM print_report_templates WHERE report_type = ?', reportType);
      if (!row) {
        return err(res, 'Print template not configured for ' + reportType, 404);
      }

      return res.json({
        letterhead,
        template: parseTemplateRow(row),
        registry: REPORT_REGISTRIES[reportType]
      });
    } catch (e) {
      return err(res, 'Failed to load print template: ' + e.message, 500);
    }
  });

  // ---------------------------------------------------------------------------
  // Unified Report Data Endpoints (scope = 'regular' | 'minor')
  // Serves ALL 6 report types for BOTH regular classes and minor programmes
  // ---------------------------------------------------------------------------
  function buildReportData(reportType, query) {
    const scope = (query.scope || 'regular').toLowerCase();
    const offeringId = safeInt(query.offeringId || query.subjectOfferingId);
    const classGroupId = safeInt(query.classGroupId);
    const minorSubjectId = safeInt(query.minorSubjectId || query.minorOfferingId);
    const month = String(query.month || '').trim(); // e.g. '2026-11'

    if (scope === 'minor') {
      // ----------------- MINOR PROGRAMME SCOPE -----------------
      const minorTrackId = safeInt(query.track_id || query.minor_track_id || query.trackId);
      const sub = minorSubjectId ? q(`
        SELECT ms.*, mt.title as track_name, mt.track_code, mt.start_semester, mt.end_semester,
               d.name as offering_dept_name, d.code as offering_dept_code,
               u.display_name as faculty_name,
               ay.code as academic_year_code
        FROM minor_subjects ms
        JOIN minor_tracks mt ON mt.id = ms.track_id
        JOIN departments d ON d.id = mt.offering_department_id
        LEFT JOIN users u ON u.id = ms.faculty_id
        LEFT JOIN academic_years ay ON ay.is_current = 1
        WHERE ms.id = ?
      `, minorSubjectId) : (minorTrackId ? q(`
        SELECT ms.*, mt.title as track_name, mt.track_code, mt.start_semester, mt.end_semester,
               d.name as offering_dept_name, d.code as offering_dept_code,
               u.display_name as faculty_name,
               ay.code as academic_year_code
        FROM minor_tracks mt
        JOIN departments d ON d.id = mt.offering_department_id
        LEFT JOIN minor_subjects ms ON ms.track_id = mt.id
        LEFT JOIN users u ON u.id = ms.faculty_id
        LEFT JOIN academic_years ay ON ay.is_current = 1
        WHERE mt.id = ?
        ORDER BY ms.id DESC LIMIT 1
      `, minorTrackId) : q(`
        SELECT ms.*, mt.title as track_name, mt.track_code, mt.start_semester, mt.end_semester,
               d.name as offering_dept_name, d.code as offering_dept_code,
               u.display_name as faculty_name,
               ay.code as academic_year_code
        FROM minor_subjects ms
        JOIN minor_tracks mt ON mt.id = ms.track_id
        JOIN departments d ON d.id = mt.offering_department_id
        LEFT JOIN users u ON u.id = ms.faculty_id
        LEFT JOIN academic_years ay ON ay.is_current = 1
        ORDER BY ms.id DESC LIMIT 1
      `));

      const effectiveSubId = sub?.id || minorSubjectId || 1;
      const enrolled = sub ? all(`
        SELECT me.id as enrollment_id, me.student_id,
               sp.register_number, sp.legal_name,
               d.name as home_dept_name, d.code as home_dept_code,
               mim.a1, mim.a2, mim.a3, mim.s1, mim.s2, mim.s3,
               mim.practical_score, mim.internal_exam_score, mim.regularity_score, mim.total_internal
        FROM minor_enrollments me
        JOIN student_profiles sp ON sp.id = me.student_id
        LEFT JOIN student_program_enrollments spe ON spe.student_id = sp.id AND spe.status = 'ACTIVE'
        LEFT JOIN programs p ON p.id = spe.program_id
        LEFT JOIN departments d ON d.id = p.department_id
        LEFT JOIN minor_internal_marks mim ON (mim.minor_subject_id = ? AND mim.enrollment_id = me.id)
        WHERE me.track_id = ? AND me.status = 'active'
        ORDER BY sp.register_number ASC
      `, effectiveSubId, sub?.track_id || sub?.id || 1) : [];

      const metadata = {
        academic_year: sub?.academic_year_code || '2026–27',
        programme_badge: 'B.Tech Minor Programme',
        minor_track: sub?.track_name || 'Minor Track',
        offering_department: sub?.offering_dept_name || 'Offering Department',
        semester_range: sub ? `S${sub.start_semester} – S${sub.end_semester}` : 'S4 – S7',
        subject: sub ? `${sub.subject_code} · ${sub.title}` : 'Minor Subject',
        faculty: sub?.faculty_name || 'Minor Faculty',
        month: month || new Date().toISOString().slice(0, 7),
        print_date: new Date().toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', year: 'numeric' })
      };

      if (reportType === 'monthly_attendance_report') {
        // Query distinct working dates for this minor subject in given month
        const sessions = sub ? all(`
          SELECT id, session_date, hours_count, topic_covered
          FROM minor_attendance_sessions
          WHERE minor_subject_id = ? AND session_date LIKE ?
          ORDER BY session_date ASC, id ASC
        `, effectiveSubId, `${metadata.month}%`) : [];

        const workingDates = sessions.map(s => s.session_date);
        const monthlyTotalHours = sessions.reduce((sum, s) => sum + (s.hours_count || 1), 0);

        const rows = enrolled.map((st, idx) => {
          let attendedHours = 0;
          const dateEntries = {};

          sessions.forEach(sess => {
            const entry = q('SELECT present FROM minor_attendance_entries WHERE session_id=? AND enrollment_id=?', sess.id, st.enrollment_id);
            const isPresent = entry && entry.present === 1;
            if (isPresent) attendedHours += (sess.hours_count || 1);
            dateEntries[sess.session_date] = isPresent ? `${sess.hours_count || 1}/${sess.hours_count || 1}` : `0/${sess.hours_count || 1}`;
          });

          const pct = monthlyTotalHours > 0 ? Math.round((attendedHours / monthlyTotalHours) * 100) : 100;
          return {
            sl_no: idx + 1,
            reg_no: st.register_number,
            student_name: st.legal_name,
            daily_attendance_columns: dateEntries,
            ...dateEntries,
            monthly_total_hours: monthlyTotalHours,
            attended_hours: attendedHours,
            monthly_pct: `${pct}%`
          };
        });

        return {
          scope: 'minor',
          report_type: reportType,
          metadata,
          working_dates: workingDates,
          rows,
          signatures_data: { faculty: metadata.faculty, hod: 'Offering Dept HoD' }
        };
      }

      if (reportType === 'semester_attendance_report' || reportType === 'attendance_report') {
        const totalHours = (q('SELECT COALESCE(SUM(hours_count), 0) as n FROM minor_attendance_sessions WHERE minor_subject_id=?', effectiveSubId))?.n || 0;

        const rows = enrolled.map((st, idx) => {
          const attended = (q(`
            SELECT COALESCE(SUM(mas.hours_count), 0) as n
            FROM minor_attendance_entries mae
            JOIN minor_attendance_sessions mas ON mas.id = mae.session_id
            WHERE mas.minor_subject_id = ? AND mae.enrollment_id = ? AND mae.present = 1
          `, effectiveSubId, st.enrollment_id))?.n || 0;

          const pct = totalHours > 0 ? Math.round((attended / totalHours) * 100) : 100;
          return {
            sl_no: idx + 1,
            reg_no: st.register_number,
            student_name: st.legal_name,
            semester_total_hours: totalHours,
            total_hours: totalHours,
            attended_hours: attended,
            attendance_pct: `${pct}%`,
            eligibility_status: pct >= 75 ? 'Eligible' : (pct >= 65 ? 'Condonation Required' : 'Detained')
          };
        });

        return {
          scope: 'minor',
          report_type: reportType,
          metadata,
          rows,
          signatures_data: { faculty: metadata.faculty, hod: 'Offering Dept HoD' }
        };
      }

      if (reportType === 'subject_attendance_report') {
        const sessions = sub ? all(`
          SELECT id, session_date, hours_count
          FROM minor_attendance_sessions
          WHERE minor_subject_id = ?
          ORDER BY session_date ASC
        `, effectiveSubId) : [];

        const totalHours = sessions.reduce((acc, s) => acc + (s.hours_count || 1), 0);

        const rows = enrolled.map((st, idx) => {
          const attended = (q(`
            SELECT COALESCE(SUM(mas.hours_count), 0) as n
            FROM minor_attendance_entries mae
            JOIN minor_attendance_sessions mas ON mas.id = mae.session_id
            WHERE mas.minor_subject_id = ? AND mae.enrollment_id = ? AND mae.present = 1
          `, effectiveSubId, st.enrollment_id))?.n || 0;
          const pct = totalHours > 0 ? Math.round((attended / totalHours) * 100) : 100;
          return {
            sl_no: idx + 1,
            reg_no: st.register_number,
            student_name: st.legal_name,
            subject_total_hours: totalHours,
            attended_hours: attended,
            subject_pct: `${pct}%`
          };
        });

        return {
          scope: 'minor',
          report_type: reportType,
          metadata,
          rows,
          signatures_data: { faculty: metadata.faculty, hod: 'Offering Dept HoD' }
        };
      }

      if (reportType === 'assignment_marks_report') {
        const rows = enrolled.map((st, idx) => {
          const a1 = st.a1 ?? null;
          const a2 = st.a2 ?? null;
          let finalA = null;
          if (a1 !== null && a2 !== null) finalA = Math.round(((a1 + a2) / 2) * 10) / 10;
          else if (a1 !== null) finalA = a1;
          else if (a2 !== null) finalA = a2;

          return {
            sl_no: idx + 1,
            reg_no: st.register_number,
            student_name: st.legal_name,
            assignment_1: a1 !== null ? a1 : '—',
            assignment_2: a2 !== null ? a2 : '—',
            final_assignment_mark: finalA !== null ? finalA : '—'
          };
        });

        return {
          scope: 'minor',
          report_type: reportType,
          metadata,
          rows,
          signatures_data: { faculty: metadata.faculty, hod: 'Offering Dept HoD' }
        };
      }

      if (reportType === 'series_exam_marks_report') {
        const rows = enrolled.map((st, idx) => {
          const s1 = st.s1 ?? null;
          const s2 = st.s2 ?? null;
          const s3 = st.s3 ?? null;
          const validScores = [s1, s2, s3].filter(v => v !== null);
          let finalSeries = null;
          if (validScores.length >= 2) {
            validScores.sort((a, b) => b - a);
            const bestTwoSum = validScores[0] + validScores[1];
            finalSeries = Math.round(((bestTwoSum / 100) * 30) * 10) / 10;
          } else if (validScores.length === 1) {
            finalSeries = Math.round(((validScores[0] / 50) * 15) * 10) / 10;
          }

          return {
            sl_no: idx + 1,
            reg_no: st.register_number,
            student_name: st.legal_name,
            series_1: s1 !== null ? s1 : '—',
            series_2: s2 !== null ? s2 : '—',
            series_3: s3 !== null ? s3 : '—',
            final_series_exam_mark: finalSeries !== null ? finalSeries : '—'
          };
        });

        return {
          scope: 'minor',
          report_type: reportType,
          metadata,
          rows,
          signatures_data: { faculty: metadata.faculty, hod: 'Offering Dept HoD' }
        };
      }

      if (reportType === 'internal_marks_report') {
        const rows = enrolled.map((st, idx) => {
          const a1 = st.a1 ?? null;
          const a2 = st.a2 ?? null;
          let finalA = null;
          if (a1 !== null && a2 !== null) finalA = Math.round(((a1 + a2) / 2) * 10) / 10;
          else if (a1 !== null) finalA = a1;
          else if (a2 !== null) finalA = a2;

          const s1 = st.s1 ?? null;
          const s2 = st.s2 ?? null;
          const s3 = st.s3 ?? null;
          const validScores = [s1, s2, s3].filter(v => v !== null);
          let finalSeries = null;
          if (validScores.length >= 2) {
            validScores.sort((a, b) => b - a);
            finalSeries = Math.round((((validScores[0] + validScores[1]) / 100) * 30) * 10) / 10;
          } else if (validScores.length === 1) {
            finalSeries = Math.round(((validScores[0] / 50) * 15) * 10) / 10;
          }

          const regMark = st.regularity_score ?? 5.0;
          const totalInt = st.total_internal ?? ((finalA || 0) + (finalSeries || 0) + regMark);

          return {
            sl_no: idx + 1,
            reg_no: st.register_number,
            student_name: st.legal_name,
            final_assignment_mark: finalA !== null ? finalA : '—',
            final_series_exam_mark: finalSeries !== null ? finalSeries : '—',
            regularity_mark: regMark,
            final_internal_mark: totalInt
          };
        });

        return {
          scope: 'minor',
          report_type: reportType,
          metadata,
          rows,
          signatures_data: { faculty: metadata.faculty, hod: 'Offering Dept HoD' }
        };
      }
    }

    // ----------------- REGULAR PROGRAMME SCOPE -----------------
    const offering = offeringId ? q(`
      SELECT so.*, ss.id as scheme_subject_id, s.code as subject_code, s.title as subject_title, s.syllabus_kind, s.category,
             cg.id as class_group_id, cg.display_name as class_name, sem.semester_no,
             d.name as department_name, d.code as department_code,
             ay.code as academic_year_code,
             u.display_name as faculty_name,
             tutor.display_name as tutor_name,
             hod.display_name as hod_name
      FROM subject_offerings so
      JOIN scheme_subjects ss ON ss.id = so.scheme_subject_id
      JOIN subjects s ON s.id = ss.subject_id
      JOIN class_groups cg ON cg.id = so.class_group_id
      JOIN semesters sem ON sem.id = cg.semester_id
      LEFT JOIN academic_batches b ON (b.id = cg.academic_batch_id OR b.current_class_group_id = cg.id)
      LEFT JOIN scheme_versions sv ON sv.id = sem.scheme_version_id
      LEFT JOIN schemes sc ON sc.id = sv.scheme_id
      LEFT JOIN programs p ON p.id = sc.program_id
      LEFT JOIN departments d ON d.id = COALESCE(b.department_id, p.department_id)
      LEFT JOIN academic_years ay ON ay.id = cg.academic_year_id
      LEFT JOIN faculty_assignments fa ON fa.subject_offering_id = so.id AND fa.ends_on IS NULL
      LEFT JOIN staff_profiles sp_fac ON sp_fac.id = fa.staff_id
      LEFT JOIN users u ON u.id = sp_fac.user_id
      LEFT JOIN class_tutor_assignments cta ON cta.class_group_id = cg.id AND cta.ends_on IS NULL
      LEFT JOIN staff_profiles sp_tut ON sp_tut.id = cta.staff_id
      LEFT JOIN users tutor ON tutor.id = sp_tut.user_id
      LEFT JOIN departments d_hod ON d_hod.id = COALESCE(b.department_id, p.department_id)
      LEFT JOIN users hod ON hod.id = d_hod.hod_user_id
      WHERE so.id = ?
    `, offeringId) : (classGroupId ? q(`
      SELECT NULL as id, NULL as scheme_subject_id, NULL as subject_code, 'Consolidated Class Register' as subject_title, 'THEORY' as syllabus_kind, 'THEORY' as category,
             cg.id as class_group_id, cg.display_name as class_name, sem.semester_no,
             d.name as department_name, d.code as department_code,
             ay.code as academic_year_code,
             NULL as faculty_name,
             tutor.display_name as tutor_name,
             hod.display_name as hod_name
      FROM class_groups cg
      JOIN semesters sem ON sem.id = cg.semester_id
      LEFT JOIN academic_batches b ON (b.id = cg.academic_batch_id OR b.current_class_group_id = cg.id)
      LEFT JOIN scheme_versions sv ON sv.id = sem.scheme_version_id
      LEFT JOIN schemes sc ON sc.id = sv.scheme_id
      LEFT JOIN programs p ON p.id = sc.program_id
      LEFT JOIN departments d ON d.id = COALESCE(b.department_id, p.department_id)
      LEFT JOIN academic_years ay ON ay.id = cg.academic_year_id
      LEFT JOIN class_tutor_assignments cta ON cta.class_group_id = cg.id AND cta.ends_on IS NULL
      LEFT JOIN staff_profiles sp_tut ON sp_tut.id = cta.staff_id
      LEFT JOIN users tutor ON tutor.id = sp_tut.user_id
      LEFT JOIN departments d_hod ON d_hod.id = COALESCE(b.department_id, p.department_id)
      LEFT JOIN users hod ON hod.id = d_hod.hod_user_id
      WHERE cg.id = ?
    `, classGroupId) : null);

    const targetClassGroupId = offering?.class_group_id || classGroupId || 1;
    const students = all(`
      SELECT sp.id as student_id, sp.register_number, sp.legal_name, se.id as semester_enrollment_id
      FROM semester_enrollments se
      JOIN student_program_enrollments spe ON spe.id = se.program_enrollment_id
      JOIN student_profiles sp ON sp.id = spe.student_id
      WHERE se.class_group_id = ? AND sp.academic_status != 'discontinued'
      ORDER BY sp.register_number ASC
    `, targetClassGroupId);

    const isLab = offering?.syllabus_kind === 'LAB' || String(offering?.subject_title || '').toUpperCase().includes('LAB');

    const metadata = {
      academic_year: offering?.academic_year_code || '2026–27',
      scheme: 'Calicut University B.Tech Regulation',
      department: offering?.department_name || 'Academic Department',
      batch: offering?.class_name || 'Current Batch',
      semester: offering?.semester_no ? `Semester ${offering.semester_no}` : 'Semester',
      subject: offering?.subject_code ? `${offering.subject_code} · ${offering.subject_title}` : 'Class Register',
      subject_type: isLab ? 'LAB' : 'THEORY',
      faculty: offering?.faculty_name || 'Subject Faculty',
      class_tutor: offering?.tutor_name || 'Class Tutor',
      month: month || new Date().toISOString().slice(0, 7),
      print_date: new Date().toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', year: 'numeric' })
    };

    if (reportType === 'monthly_attendance_report') {
      const sessions = offering?.id ? all(`
        SELECT ats.id, ats.session_date, ats.duration_minutes
        FROM attendance_sessions ats
        JOIN record_batches rb ON rb.id = ats.record_batch_id
        WHERE rb.subject_offering_id = ? AND ats.session_date LIKE ? AND ats.session_status = 'HELD'
        ORDER BY ats.session_date ASC, ats.id ASC
      `, offering.id, `${metadata.month}%`) : (classGroupId ? all(`
        SELECT ats.id, ats.session_date, ats.duration_minutes
        FROM attendance_sessions ats
        JOIN record_batches rb ON rb.id = ats.record_batch_id
        WHERE rb.class_group_id = ? AND ats.session_date LIKE ? AND ats.session_status = 'HELD'
        ORDER BY ats.session_date ASC, ats.id ASC
      `, classGroupId, `${metadata.month}%`) : []);

      const workingDates = sessions.map(s => s.session_date);
      const monthlyTotalHours = sessions.reduce((sum, s) => sum + Math.max(1, Math.round((s.duration_minutes || 60) / 60)), 0);

      const rows = students.map((st, idx) => {
        let attendedHours = 0;
        const dateEntries = {};

        sessions.forEach(sess => {
          const entry = q('SELECT status, attended_hours FROM attendance_entries WHERE session_id=? AND semester_enrollment_id=?', sess.id, st.semester_enrollment_id);
          const isPresent = entry && (entry.status === 'PRESENT' || entry.status === 'LATE');
          const hrs = isPresent ? (entry.attended_hours || 1) : 0;
          attendedHours += hrs;
          const dur = Math.max(1, Math.round((sess.duration_minutes || 60) / 60));
          dateEntries[sess.session_date] = isPresent ? `${hrs}/${dur}` : `0/${dur}`;
        });

        const pct = monthlyTotalHours > 0 ? Math.round((attendedHours / monthlyTotalHours) * 100) : 100;
        return {
          sl_no: idx + 1,
          reg_no: st.register_number,
          student_name: st.legal_name,
          daily_attendance_columns: dateEntries,
          ...dateEntries,
          monthly_total_hours: monthlyTotalHours,
          attended_hours: attendedHours,
          monthly_pct: `${pct}%`
        };
      });

      return {
        scope: 'regular',
        report_type: reportType,
        metadata,
        working_dates: workingDates,
        rows,
        signatures_data: { faculty: metadata.faculty, tutor: metadata.class_tutor, hod: offering?.hod_name || 'Head of Department' }
      };
    }

    if (reportType === 'semester_attendance_report' || reportType === 'attendance_report') {
      const totalHours = offering?.id ? ((q(`
        SELECT COALESCE(SUM(ROUND(duration_minutes / 60.0)), 0) as n
        FROM attendance_sessions ats
        JOIN record_batches rb ON rb.id = ats.record_batch_id
        WHERE rb.subject_offering_id = ? AND ats.session_status = 'HELD'
      `, offering.id))?.n || 0) : (classGroupId ? ((q(`
        SELECT COALESCE(SUM(ROUND(duration_minutes / 60.0)), 0) as n
        FROM attendance_sessions ats
        JOIN record_batches rb ON rb.id = ats.record_batch_id
        WHERE rb.class_group_id = ? AND ats.session_status = 'HELD'
      `, classGroupId))?.n || 0) : 0);

      const rows = students.map((st, idx) => {
        const attended = offering?.id ? ((q(`
          SELECT COALESCE(SUM(ae.attended_hours), 0) as n
          FROM attendance_entries ae
          JOIN attendance_sessions ats ON ats.id = ae.session_id
          JOIN record_batches rb ON rb.id = ats.record_batch_id
          WHERE rb.subject_offering_id = ? AND ae.semester_enrollment_id = ? AND ae.status IN ('PRESENT', 'LATE')
        `, offering.id, st.semester_enrollment_id))?.n || 0) : (classGroupId ? ((q(`
          SELECT COALESCE(SUM(ae.attended_hours), 0) as n
          FROM attendance_entries ae
          JOIN attendance_sessions ats ON ats.id = ae.session_id
          JOIN record_batches rb ON rb.id = ats.record_batch_id
          WHERE rb.class_group_id = ? AND ae.semester_enrollment_id = ? AND ae.status IN ('PRESENT', 'LATE')
        `, classGroupId, st.semester_enrollment_id))?.n || 0) : 0);

        const pct = totalHours > 0 ? Math.round((attended / totalHours) * 100) : 100;
        return {
          sl_no: idx + 1,
          reg_no: st.register_number,
          student_name: st.legal_name,
          semester_total_hours: totalHours,
          total_hours: totalHours,
          attended_hours: attended,
          attendance_pct: `${pct}%`,
          eligibility_status: pct >= 75 ? 'Eligible' : (pct >= 65 ? 'Condonation Required' : 'Detained')
        };
      });

      return {
        scope: 'regular',
        report_type: reportType,
        metadata,
        rows,
        signatures_data: { faculty: metadata.faculty, tutor: metadata.class_tutor, hod: offering?.hod_name || 'Head of Department' }
      };
    }

    if (reportType === 'subject_attendance_report') {
      const totalHours = offering?.id ? ((q(`
        SELECT COALESCE(SUM(ROUND(duration_minutes / 60.0)), 0) as n
        FROM attendance_sessions ats
        JOIN record_batches rb ON rb.id = ats.record_batch_id
        WHERE rb.subject_offering_id = ? AND ats.session_status = 'HELD'
      `, offering.id))?.n || 0) : (classGroupId ? ((q(`
        SELECT COALESCE(SUM(ROUND(duration_minutes / 60.0)), 0) as n
        FROM attendance_sessions ats
        JOIN record_batches rb ON rb.id = ats.record_batch_id
        WHERE rb.class_group_id = ? AND ats.session_status = 'HELD'
      `, classGroupId))?.n || 0) : 0);

      const rows = students.map((st, idx) => {
        const attended = offering?.id ? ((q(`
          SELECT COALESCE(SUM(ae.attended_hours), 0) as n
          FROM attendance_entries ae
          JOIN attendance_sessions ats ON ats.id = ae.session_id
          JOIN record_batches rb ON rb.id = ats.record_batch_id
          WHERE rb.subject_offering_id = ? AND ae.semester_enrollment_id = ? AND ae.status IN ('PRESENT', 'LATE')
        `, offering.id, st.semester_enrollment_id))?.n || 0) : (classGroupId ? ((q(`
          SELECT COALESCE(SUM(ae.attended_hours), 0) as n
          FROM attendance_entries ae
          JOIN attendance_sessions ats ON ats.id = ae.session_id
          JOIN record_batches rb ON rb.id = ats.record_batch_id
          WHERE rb.class_group_id = ? AND ae.semester_enrollment_id = ? AND ae.status IN ('PRESENT', 'LATE')
        `, classGroupId, st.semester_enrollment_id))?.n || 0) : 0);

        const pct = totalHours > 0 ? Math.round((attended / totalHours) * 100) : 100;
        return {
          sl_no: idx + 1,
          reg_no: st.register_number,
          student_name: st.legal_name,
          subject_total_hours: totalHours,
          attended_hours: attended,
          subject_pct: `${pct}%`
        };
      });

      return {
        scope: 'regular',
        report_type: reportType,
        metadata,
        rows,
        signatures_data: { faculty: metadata.faculty, tutor: metadata.class_tutor, hod: offering?.hod_name || 'Head of Department' }
      };
    }

    if (reportType === 'assignment_marks_report') {
      const rows = students.map((st, idx) => {
        const sim = q('SELECT assignment_1, assignment_2, final_assignment FROM student_internal_marks WHERE subject_offering_id=? AND semester_enrollment_id=?', offering?.id || 1, st.semester_enrollment_id);
        const a1 = sim?.assignment_1 ?? null;
        const a2 = sim?.assignment_2 ?? null;
        const finalA = sim?.final_assignment ?? (a1 !== null && a2 !== null ? Math.round(((a1 + a2) / 2) * 10) / 10 : (a1 || a2 || null));

        return {
          sl_no: idx + 1,
          reg_no: st.register_number,
          student_name: st.legal_name,
          assignment_1: a1 !== null ? a1 : '—',
          assignment_2: a2 !== null ? a2 : '—',
          final_assignment_mark: finalA !== null ? finalA : '—'
        };
      });

      return {
        scope: 'regular',
        report_type: reportType,
        metadata,
        rows,
        signatures_data: { faculty: metadata.faculty, tutor: metadata.class_tutor, hod: offering?.hod_name || 'Head of Department' }
      };
    }

    if (reportType === 'series_exam_marks_report') {
      const rows = students.map((st, idx) => {
        const sim = q('SELECT series_1, series_2, series_3, final_series FROM student_internal_marks WHERE subject_offering_id=? AND semester_enrollment_id=?', offering?.id || 1, st.semester_enrollment_id);
        const s1 = sim?.series_1 ?? null;
        const s2 = sim?.series_2 ?? null;
        const s3 = sim?.series_3 ?? null;
        const valid = [s1, s2, s3].filter(v => v !== null);
        let finalS = sim?.final_series ?? null;
        if (finalS === null && valid.length >= 2) {
          valid.sort((a, b) => b - a);
          finalS = Math.round((((valid[0] + valid[1]) / 100) * 30) * 10) / 10;
        }

        return {
          sl_no: idx + 1,
          reg_no: st.register_number,
          student_name: st.legal_name,
          series_1: s1 !== null ? s1 : '—',
          series_2: s2 !== null ? s2 : '—',
          series_3: s3 !== null ? s3 : '—',
          final_series_exam_mark: finalS !== null ? finalS : '—'
        };
      });

      return {
        scope: 'regular',
        report_type: reportType,
        metadata,
        rows,
        signatures_data: { faculty: metadata.faculty, tutor: metadata.class_tutor, hod: offering?.hod_name || 'Head of Department' }
      };
    }

    if (reportType === 'internal_marks_report') {
      const rows = students.map((st, idx) => {
        const sim = q('SELECT * FROM student_internal_marks WHERE subject_offering_id=? AND semester_enrollment_id=?', offering?.id || 1, st.semester_enrollment_id);
        if (isLab) {
          return {
            sl_no: idx + 1,
            reg_no: st.register_number,
            student_name: st.legal_name,
            final_assignment_mark: sim?.lab_practical_record_viva ?? '—',
            final_series_exam_mark: sim?.lab_internal_exam ?? '—',
            regularity_mark: sim?.lab_regularity ?? '—',
            final_internal_mark: sim?.total_internal ?? '—'
          };
        }
        return {
          sl_no: idx + 1,
          reg_no: st.register_number,
          student_name: st.legal_name,
          final_assignment_mark: sim?.final_assignment ?? '—',
          final_series_exam_mark: sim?.final_series ?? '—',
          regularity_mark: sim?.regularity_mark ?? '—',
          final_internal_mark: sim?.total_internal ?? '—'
        };
      });

      return {
        scope: 'regular',
        report_type: reportType,
        metadata,
        is_lab: isLab,
        rows,
        signatures_data: { faculty: metadata.faculty, tutor: metadata.class_tutor, hod: offering?.hod_name || 'Head of Department' }
      };
    }

    return {
      scope: 'regular',
      report_type: reportType,
      metadata,
      rows: [],
      signatures_data: {}
    };
  }

  // Report data query endpoint
  app.get('/api/reports/:reportType/data', auth, (req, res) => {
    try {
      const reportType = String(req.params.reportType || '').trim();
      const data = buildReportData(reportType, req.query);
      const letterhead = getLetterhead();
      const tplRow = q('SELECT * FROM print_report_templates WHERE report_type = ?', reportType);
      const template = tplRow ? parseTemplateRow(tplRow) : null;
      return res.json({
        ...data,
        letterhead,
        template,
        report_meta: data.metadata,
        columns: template?.columns || [],
        signatures: template?.signatures || []
      });
    } catch (e) {
      return err(res, 'Failed to build report data: ' + e.message, 500);
    }
  });

  app.get('/api/print-data/:reportType', auth, (req, res) => {
    try {
      const reportType = String(req.params.reportType || '').trim();
      const data = buildReportData(reportType, req.query);
      const letterhead = getLetterhead();
      const tplRow = q('SELECT * FROM print_report_templates WHERE report_type = ?', reportType);
      const template = tplRow ? parseTemplateRow(tplRow) : null;
      return res.json({
        ...data,
        letterhead,
        template,
        report_meta: data.metadata,
        columns: template?.columns || [],
        signatures: template?.signatures || []
      });
    } catch (e) {
      return err(res, 'Failed to build print data: ' + e.message, 500);
    }
  });
};
