// IET One — Centralized Apple-Grade A4 Print Engine
// Authoritative Admin Default Template Renderer & Print Isolation Utility
// Zero Emojis · Strict Dark-Mode Immunity · True A4 Pagination & Typography

import { ietIcon } from './icons.js';

// Cache for fetched templates and letterhead to eliminate redundant network hits
const templateCache = new Map();

export async function fetchTemplateAndLetterhead(reportType) {
  if (templateCache.has(reportType)) {
    return templateCache.get(reportType);
  }
  const res = await fetch(`/api/print-templates/${encodeURIComponent(reportType)}`, {
    headers: { 'Accept': 'application/json' }
  });
  if (!res.ok) {
    throw new Error(`Failed to load print template for ${reportType}: ${res.statusText}`);
  }
  const data = await res.json();
  templateCache.set(reportType, data);
  return data;
}

export function clearPrintTemplateCache() {
  templateCache.clear();
}

/**
 * Generates standalone, self-contained A4 HTML ready for print or preview.
 * Fully isolated from host page styles; immune to dark mode.
 */
export function generatePrintHtml(letterhead, template, data) {
  const lh = letterhead || {};
  const tpl = template || {};
  const reportData = data || {};
  const metadata = reportData.metadata || {};
  const rows = reportData.rows || [];
  const signaturesData = reportData.signatures_data || {};
  const isFinal = Boolean(reportData.is_final);

  const orientation = (tpl.page_orientation || 'portrait').toLowerCase();
  const fontSizePt = Number(lh.font_size_pt || 10);
  const pageMarginMm = Number(lh.page_margin_mm || 12);
  const marginTopMm = Number(lh.margin_top_mm ?? pageMarginMm);
  const marginRightMm = Number(lh.margin_right_mm ?? pageMarginMm);
  const marginBottomMm = Number(lh.margin_bottom_mm ?? pageMarginMm);
  const marginLeftMm = Number(lh.margin_left_mm ?? pageMarginMm);
  const showOutlineBorder = (lh.show_outline_border === 1 || lh.show_outline_border === true);
  const outlineBorderStyle = lh.outline_border_style || 'solid';
  const outlineBorderWidthPx = Number(lh.outline_border_width_px || 1.2);
  const outlineInnerPaddingMm = Number(lh.outline_inner_padding_mm || 6);

  const heading = tpl.report_heading || 'ACADEMIC REPORT';
  const displayOptions = tpl.display_options || {};

  // Filter enabled metadata, columns, and signatures
  const enabledMetaKeys = Array.isArray(tpl.metadata_fields) ? tpl.metadata_fields : [];
  const rawColumns = (Array.isArray(tpl.columns) ? tpl.columns : []).filter(c => c.enabled);
  const enabledSignatures = (Array.isArray(tpl.signatures) ? tpl.signatures : []).filter(s => s.enabled);

  // Label mapping for metadata
  const metaLabels = {
    academic_year: 'Academic Year',
    programme_badge: 'Programme',
    minor_track: 'Minor Programme Track',
    offering_department: 'Offering Department',
    scheme: 'Scheme',
    department: 'Department',
    batch: 'Batch',
    semester: 'Semester',
    semester_range: 'Semester Range',
    subject: 'Course / Subject',
    subject_type: 'Subject Type',
    faculty: 'Faculty Member',
    class_tutor: 'Class Tutor',
    month: 'Month',
    date_range: 'Date Range',
    print_date: 'Date of Generation',
    student_count: 'Total Students',
    student_name: 'Student Name',
    register_no: 'Register Number',
    program: 'Programme',
    admission_year: 'Admission Year'
  };

  const nowIst = new Date().toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true
  });

  const printDateValue = metadata.print_date || new Date().toLocaleDateString('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    year: 'numeric'
  });

  // Metadata items to render
  const metaItems = [];
  for (const key of enabledMetaKeys) {
    let val = metadata[key];
    if (key === 'print_date' && !val) val = printDateValue;
    if (val !== undefined && val !== null && String(val).trim() !== '') {
      metaItems.push({
        label: metaLabels[key] || key.replace(/_/g, ' ').toUpperCase(),
        value: String(val)
      });
    }
  }

  // Detect dynamic date columns from data (for Monthly or Subject-wise attendance)
  const workingDates = Array.isArray(reportData.working_dates) ? reportData.working_dates : [];
  const hasDynamicDates = workingDates.length > 0;

  // Build the effective column list expanding dynamic date columns if applicable
  const effectiveColumns = [];
  rawColumns.forEach(col => {
    if (col.key === 'daily_attendance_columns') {
      if (hasDynamicDates) {
        workingDates.forEach(d => {
          // Format date display: e.g. "12/11" from "2026-11-12"
          const parts = d.split('-');
          const dayMonth = parts.length === 3 ? `${parts[2]}/${parts[1]}` : d;
          effectiveColumns.push({
            key: d,
            isDynamicDate: true,
            label: dayMonth
          });
        });
      } else {
        effectiveColumns.push(col);
      }
    } else {
      effectiveColumns.push(col);
    }
  });

  // Detect Lab Subject for CIE marks column mapping
  const isLabSubject = String(metadata.subject_type || '').toUpperCase() === 'LAB' ||
                       String(metadata.subject || '').toUpperCase().includes('LAB') ||
                       Boolean(reportData.is_lab);

  // Column header renderer
  const thHtml = effectiveColumns.map(col => {
    let label = col.label;
    if (isLabSubject) {
      if (col.key === 'assignments_15') label = 'Practical & Viva (/30)';
      else if (col.key === 'best_two_series_30') label = 'Internal Exam (/15)';
    }
    const isNum = ['total_hours', 'attended_hours', 'attendance_pct', 'monthly_total_hours', 'monthly_pct', 'subject_total_hours', 'subject_pct', 'assignment_1', 'assignment_2', 'final_assignment_mark', 'series_1', 'series_2', 'series_3', 'final_series_exam_mark', 'regularity_mark', 'final_internal_mark', 'credits', 'extra_hours', 'minor_attendance_pct', 'minor_internal_50'].includes(col.key);
    const isCenter = ['sl_no', 'reg_no', 'eligibility_status', 'lock_status', 'record_status', 'exam_gate_status'].includes(col.key) || col.isDynamicDate;
    const align = isNum ? 'right' : (isCenter ? 'center' : 'left');
    const widthStyle = col.isDynamicDate ? 'min-width:28px;max-width:38px;padding:2px 3px;' : '';
    return `<th class="col-${col.key}" style="text-align:${align};${widthStyle}">${escapeHtml(label)}</th>`;
  }).join('');

  // Daily cell format strategy
  const dailyCellFormat = displayOptions.daily_cell_format || 'attended_of_total';

  // Render Table Rows
  let trHtml = '';
  if (rows.length === 0) {
    trHtml = `<tr><td colspan="${effectiveColumns.length}" style="text-align:center;padding:24px;color:#64748b;font-style:italic">No records available for this report.</td></tr>`;
  } else {
    trHtml = rows.map((row, idx) => {
      const tdCells = effectiveColumns.map(col => {
        let val;

        if (col.isDynamicDate) {
          // Retrieve value for dynamic date column
          val = row[col.key] || (row.daily_attendance_columns && row.daily_attendance_columns[col.key]);
          if (val === undefined || val === null || val === '') {
            val = '—';
          }
        } else {
          val = row[col.key];
        }

        // Sl No auto-generation if not supplied
        if (col.key === 'sl_no' && (val === undefined || val === null || val === '')) {
          val = idx + 1;
        }

        // Lab subject mapping fallback
        if (isLabSubject) {
          if (col.key === 'assignments_15' && (val === undefined || val === null)) {
            val = row.practical_30 ?? row.practical ?? '—';
          } else if (col.key === 'best_two_series_30' && (val === undefined || val === null)) {
            val = row.internal_exam_15 ?? row.internal_exam ?? '—';
          }
        }

        const isNum = ['total_hours', 'attended_hours', 'attendance_pct', 'monthly_total_hours', 'monthly_pct', 'subject_total_hours', 'subject_pct', 'assignment_1', 'assignment_2', 'final_assignment_mark', 'series_1', 'series_2', 'series_3', 'final_series_exam_mark', 'regularity_mark', 'final_internal_mark', 'credits', 'extra_hours', 'minor_attendance_pct', 'minor_internal_50'].includes(col.key);
        const isCenter = ['sl_no', 'reg_no', 'eligibility_status', 'lock_status', 'record_status', 'exam_gate_status'].includes(col.key) || col.isDynamicDate;
        const align = isNum ? 'right' : (isCenter ? 'center' : 'left');

        let displayVal = (val === null || val === undefined || val === '') ? '—' : String(val);

        // Highlight badging for status
        let cellContent = escapeHtml(displayVal);
        if (col.key === 'eligibility_status' || col.key === 'overall_eligibility') {
          const isEligible = displayVal.toLowerCase().includes('eligible') && !displayVal.toLowerCase().includes('not');
          cellContent = `<span class="tag-status ${isEligible ? 'tag-ok' : 'tag-warn'}">${cellContent}</span>`;
        } else if (col.key === 'lock_status' || col.key === 'record_status') {
          const isLocked = displayVal.toUpperCase().includes('LOCK') || displayVal.toUpperCase().includes('FINAL') || displayVal.toUpperCase().includes('PASS');
          cellContent = `<span class="tag-status ${isLocked ? 'tag-ok' : 'tag-neutral'}">${cellContent}</span>`;
        } else if (col.key === 'exam_gate_status') {
          const isPermitted = displayVal.toUpperCase().includes('PERMITTED') || displayVal.toUpperCase().includes('ELIGIBLE');
          cellContent = `<span class="tag-status ${isPermitted ? 'tag-ok' : 'tag-warn'}">${cellContent}</span>`;
        }

        const tdStyle = col.isDynamicDate ? 'font-size:0.85em;padding:2px 3px;' : '';
        return `<td class="col-${col.key}" style="text-align:${align};${tdStyle}">${cellContent}</td>`;
      }).join('');

      return `<tr>${tdCells}</tr>`;
    }).join('');
  }

  // Render Signatures
  let sigHtml = '';
  if (enabledSignatures.length > 0) {
    sigHtml = `
      <div class="iet-print-signatures">
        ${enabledSignatures.map(sig => {
          const signerName = signaturesData[sig.key] || '';
          return `
            <div class="sig-col">
              <div class="sig-line"></div>
              <div class="sig-title">${escapeHtml(sig.label)}</div>
              ${signerName ? `<div class="sig-name">${escapeHtml(signerName)}</div>` : ''}
              <div class="sig-date">Date: ________________</div>
            </div>
          `;
        }).join('')}
      </div>
    `;
  }

  // Provisional / Final Banner
  let bannerHtml = '';
  if (tpl.show_provisional_banner) {
    if (isFinal) {
      bannerHtml = `<div class="iet-print-banner banner-final">OFFICIAL FINAL RECORD — VERIFIED &amp; APPROVED</div>`;
    } else {
      bannerHtml = `<div class="iet-print-banner banner-provisional">PROVISIONAL STATEMENT — SUBJECT TO SCRUTINY &amp; INSTITUTIONAL APPROVAL</div>`;
    }
  }

  // Minor Programme Badge
  let programmeBadgeHtml = '';
  if (metadata.programme_badge) {
    programmeBadgeHtml = `<div class="iet-programme-badge">${escapeHtml(metadata.programme_badge)}</div>`;
  }

  // Watermark markup
  const watermarkHtml = (lh.show_watermark && lh.watermark_text)
    ? `<div class="iet-watermark" aria-hidden="true">${escapeHtml(lh.watermark_text)}</div>`
    : '';

  // Letterhead Logo
  const logoHtml = (lh.show_logo && lh.logo_data_url)
    ? `<div class="lh-logo"><img src="${lh.logo_data_url}" alt="Institution Seal" width="60" height="60"></div>`
    : '';

  // Density class for tables with many columns
  const tableDenseClass = effectiveColumns.length > 10 ? 'dense-table' : '';

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>${escapeHtml(heading)} — IET One</title>
  <style>
    @page {
      size: A4 ${orientation};
      margin: ${marginTopMm}mm ${marginRightMm}mm ${marginBottomMm}mm ${marginLeftMm}mm;
    }
    *, *::before, *::after {
      box-sizing: border-box;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    html, body {
      margin: 0;
      padding: 0;
      background: #ffffff !important;
      color: #111111 !important;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
      font-size: ${fontSizePt}pt;
      line-height: 1.35;
      width: 100%;
      height: 100%;
    }

    /* Multi-Page Outline Border Frame on EVERY printed page */
    .a4-page-outline-frame {
      position: fixed;
      inset: 0;
      border: ${outlineBorderWidthPx}px ${outlineBorderStyle} #1e293b;
      pointer-events: none;
      box-sizing: border-box;
      z-index: 9999;
      ${showOutlineBorder ? '' : 'display: none !important;'}
    }

    /* Centered A4 Report Container (ZERO edge-to-edge bleed) */
    .iet-print-sheet {
      position: relative;
      background: #ffffff !important;
      color: #111111 !important;
      width: 100%;
      max-width: 100%;
      margin: 0 auto;
      box-sizing: border-box;
      padding: ${showOutlineBorder ? outlineInnerPaddingMm : 0}mm;
    }

    /* Watermark */
    .iet-watermark {
      position: fixed;
      top: 50%;
      left: 50%;
      transform: translate(-50%, -50%) rotate(-32deg);
      font-size: 3.2rem;
      font-weight: 800;
      color: rgba(15, 23, 42, 0.05);
      text-transform: uppercase;
      letter-spacing: 0.18em;
      pointer-events: none;
      z-index: 0;
      white-space: nowrap;
      user-select: none;
    }

    /* Letterhead */
    .iet-print-letterhead {
      display: flex;
      align-items: center;
      gap: 16px;
      border-bottom: 2px solid #0f172a;
      padding-bottom: 8px;
      margin-bottom: 12px;
      page-break-inside: avoid;
    }
    .lh-logo img {
      display: block;
      max-height: 60px;
      width: auto;
      object-fit: contain;
    }
    .lh-text {
      flex: 1;
      text-align: center;
    }
    .lh-inst {
      font-size: 1.15em;
      font-weight: 700;
      letter-spacing: 0.03em;
      text-transform: uppercase;
      color: #0f172a;
      margin: 0 0 2px 0;
    }
    .lh-sub {
      font-size: 0.88em;
      font-weight: 600;
      color: #334155;
      margin: 0 0 2px 0;
    }
    .lh-addr {
      font-size: 0.76em;
      color: #64748b;
      margin: 0;
      line-height: 1.25;
    }

    /* Heading & Status Banner */
    .iet-report-header {
      text-align: center;
      margin-bottom: 10px;
      page-break-inside: avoid;
    }
    .iet-programme-badge {
      display: inline-block;
      font-size: 0.76em;
      font-weight: 700;
      letter-spacing: 0.05em;
      padding: 2px 10px;
      border-radius: 9999px;
      background: #e0e7ff;
      color: #3730a3;
      margin-bottom: 6px;
      text-transform: uppercase;
    }
    .iet-report-heading {
      font-size: 1.08em;
      font-weight: 700;
      letter-spacing: 0.05em;
      text-transform: uppercase;
      color: #0f172a;
      margin: 0 0 6px 0;
    }
    .iet-print-banner {
      display: inline-block;
      font-size: 0.72em;
      font-weight: 700;
      letter-spacing: 0.06em;
      padding: 3px 10px;
      border-radius: 4px;
      text-transform: uppercase;
      margin-bottom: 4px;
    }
    .banner-provisional {
      background: #fef3c7;
      color: #92400e;
      border: 1px solid #fde68a;
    }
    .banner-final {
      background: #dcfce7;
      color: #166534;
      border: 1px solid #bbf7d0;
    }

    /* Metadata Grid */
    .iet-meta-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
      gap: 4px 14px;
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      border-radius: 6px;
      padding: 8px 12px;
      margin-bottom: 12px;
      font-size: 0.85em;
      page-break-inside: avoid;
    }
    .meta-row {
      display: flex;
      align-items: baseline;
      gap: 6px;
    }
    .meta-lbl {
      font-weight: 600;
      color: #475569;
      white-space: nowrap;
    }
    .meta-val {
      color: #0f172a;
      font-weight: 500;
    }

    /* Main Data Table */
    .iet-print-table-wrap {
      width: 100%;
      margin-bottom: 16px;
    }
    table.iet-print-table {
      width: 100%;
      border-collapse: collapse;
      font-size: 0.9em;
      line-height: 1.25;
    }
    table.iet-print-table.dense-table {
      font-size: 0.78em;
    }
    table.iet-print-table thead {
      display: table-header-group;
    }
    table.iet-print-table tr {
      page-break-inside: avoid;
    }
    table.iet-print-table th,
    table.iet-print-table td {
      border: 1px solid #cbd5e1;
      padding: 4px 6px;
      vertical-align: middle;
    }
    table.iet-print-table.dense-table th,
    table.iet-print-table.dense-table td {
      padding: 2px 4px;
    }
    table.iet-print-table th {
      background: #f1f5f9;
      color: #0f172a;
      font-weight: 700;
      font-size: 0.82em;
      text-transform: uppercase;
      letter-spacing: 0.02em;
    }
    table.iet-print-table tbody tr:nth-child(even) {
      background: #fafbfc;
    }
    .tag-status {
      display: inline-block;
      font-size: 0.8em;
      font-weight: 600;
      padding: 1px 5px;
      border-radius: 3px;
    }
    .tag-ok {
      background: #dcfce7;
      color: #15803d;
    }
    .tag-warn {
      background: #fee2e2;
      color: #b91c1c;
    }
    .tag-neutral {
      background: #f1f5f9;
      color: #475569;
    }

    /* Signatures Block */
    .iet-print-signatures {
      display: flex;
      justify-content: space-between;
      gap: 20px;
      margin-top: 32px;
      margin-bottom: 16px;
      page-break-inside: avoid;
    }
    .sig-col {
      flex: 1;
      max-width: 220px;
      text-align: center;
    }
    .sig-line {
      border-top: 1.5px solid #0f172a;
      margin: 0 auto 6px auto;
      width: 100%;
    }
    .sig-title {
      font-size: 0.84em;
      font-weight: 700;
      color: #0f172a;
      text-transform: uppercase;
    }
    .sig-name {
      font-size: 0.78em;
      color: #334155;
      margin-top: 2px;
    }
    .sig-date {
      font-size: 0.72em;
      color: #64748b;
      margin-top: 4px;
    }

    /* Footer */
    .iet-print-footer {
      border-top: 1px solid #cbd5e1;
      padding-top: 6px;
      margin-top: 20px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      font-size: 0.75em;
      color: #64748b;
      page-break-inside: avoid;
    }
    @media print {
      body {
        margin: 0;
        background: #ffffff !important;
      }
      .no-print {
        display: none !important;
      }
    }
  </style>
</head>
<body>
  ${showOutlineBorder ? `<div class="a4-page-outline-frame"></div>` : ''}
  ${watermarkHtml}
  <div class="iet-print-sheet">
    <!-- Letterhead -->
    <header class="iet-print-letterhead">
      ${logoHtml}
      <div class="lh-text">
        <h1 class="lh-inst">${escapeHtml(lh.institution_name || 'INSTITUTE OF ENGINEERING AND TECHNOLOGY')}</h1>
        ${lh.subtitle ? `<div class="lh-sub">${escapeHtml(lh.subtitle)}</div>` : ''}
        ${lh.address_line ? `<div class="lh-addr">${escapeHtml(lh.address_line)}</div>` : ''}
      </div>
    </header>

    <!-- Report Title -->
    <div class="iet-report-header">
      ${programmeBadgeHtml}
      <h2 class="iet-report-heading">${escapeHtml(heading)}</h2>
      ${bannerHtml}
    </div>

    <!-- Metadata Grid -->
    ${metaItems.length > 0 ? `
      <div class="iet-meta-grid">
        ${metaItems.map(m => `
          <div class="meta-row">
            <span class="meta-lbl">${escapeHtml(m.label)}:</span>
            <span class="meta-val">${escapeHtml(m.value)}</span>
          </div>
        `).join('')}
      </div>
    ` : ''}

    <!-- Data Table -->
    <div class="iet-print-table-wrap">
      <table class="iet-print-table ${tableDenseClass}">
        <thead>
          <tr>${thHtml}</tr>
        </thead>
        <tbody>
          ${trHtml}
        </tbody>
      </table>
    </div>

    <!-- Signatures -->
    ${sigHtml}

    <!-- Footer -->
    <footer class="iet-print-footer">
      <div>${escapeHtml(lh.footer_note || 'Generated via IET One')} · Generated on ${nowIst}</div>
      ${lh.show_page_numbers ? `<div>Official Institutional Document</div>` : ''}
    </footer>
  </div>
</body>
</html>`;
}

/**
 * Triggers clean browser print via an isolated iframe.
 * Never prints any page UI, sidebar, toasts, or dark mode artifacts.
 */
export function printDocument(htmlContent, orientation = 'portrait') {
  const oldIframe = document.getElementById('ietPrintFrame');
  if (oldIframe) oldIframe.remove();

  const iframe = document.createElement('iframe');
  iframe.id = 'ietPrintFrame';
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = 'none';
  iframe.style.zIndex = '-9999';
  iframe.setAttribute('aria-hidden', 'true');
  document.body.appendChild(iframe);

  const doc = iframe.contentWindow.document;
  doc.open();
  doc.write(htmlContent);
  doc.close();

  setTimeout(() => {
    try {
      iframe.contentWindow.focus();
      iframe.contentWindow.print();
    } catch (e) {
      console.error('Print trigger failed:', e);
    }
  }, 350);
}

/**
 * Opens an interactive, scaled A4 modal preview on top of the active portal.
 */
export async function openPrintPreview(reportType, reportData) {
  let modal = document.getElementById('ietPrintPreviewModal');
  if (!modal) {
    modal = document.createElement('div');
    modal.id = 'ietPrintPreviewModal';
    modal.className = 'modal-backdrop iet-print-modal-backdrop';
    document.body.appendChild(modal);
  }

  modal.innerHTML = `
    <div class="iet-print-modal-box">
      <div class="iet-print-modal-header">
        <div class="iet-print-modal-title">
          <span class="iet-print-modal-icon">${ietIcon('printer')}</span>
          <div>
            <strong>Document Print Preview</strong>
            <small style="display:block;opacity:0.75">Institutional A4 Template — Pure White Output</small>
          </div>
        </div>
        <div class="iet-print-modal-actions">
          <button class="btn primary small" id="ietPrintModalDoPrint">
            ${ietIcon('printer')} Print / Save PDF
          </button>
          <button class="btn secondary small" id="ietPrintModalClose" aria-label="Close preview">
            ${ietIcon('close')} Close
          </button>
        </div>
      </div>
      <div class="iet-print-modal-body">
        <div class="iet-print-loading-notice">
          <span class="boot-spinner" style="width:24px;height:24px;display:inline-block;margin-right:8px"></span>
          Preparing A4 report preview…
        </div>
      </div>
    </div>
  `;

  modal.classList.add('open');

  const closeBtn = document.getElementById('ietPrintModalClose');
  const printBtn = document.getElementById('ietPrintModalDoPrint');
  const bodyEl = modal.querySelector('.iet-print-modal-body');

  function closeModal() {
    modal.classList.remove('open');
    window.removeEventListener('keydown', handleKey);
  }

  function handleKey(e) {
    if (e.key === 'Escape') closeModal();
  }

  closeBtn.onclick = closeModal;
  modal.onclick = (e) => {
    if (e.target === modal) closeModal();
  };
  window.addEventListener('keydown', handleKey);

  try {
    const { letterhead, template } = await fetchTemplateAndLetterhead(reportType);
    const html = generatePrintHtml(letterhead, template, reportData);
    const orientation = template.page_orientation || 'portrait';

    bodyEl.innerHTML = `
      <div class="iet-a4-sheet-container ${orientation}">
        <iframe class="iet-a4-preview-frame" sandbox="allow-same-origin" srcdoc="${escapeHtmlAttr(html)}"></iframe>
      </div>
    `;

    printBtn.onclick = () => {
      printDocument(html, orientation);
    };
  } catch (err) {
    bodyEl.innerHTML = `
      <div class="empty" style="color:#ef4444;padding:40px">
        ${ietIcon('alert')} Failed to generate print preview: ${escapeHtml(err.message)}
      </div>
    `;
  }
}

function escapeHtml(str) {
  return String(str ?? '').replace(/[&<>"']/g, c => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  }[c]));
}

function escapeHtmlAttr(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

// Expose globally on window for non-module handlers and direct DOM access
if (typeof window !== 'undefined') {
  window.IETPrintEngine = {
    fetchTemplateAndLetterhead,
    generatePrintHtml,
    printDocument,
    openPrintPreview,
    clearPrintTemplateCache
  };
}
