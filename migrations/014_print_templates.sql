-- ============================================================================
-- Migration 014: Built-In Admin Default A4 Print Template System
-- Strictly ONE Default Template per Report Type (Singleton Letterhead id=1)
-- Upgraded to Unified 6-Template Architecture (Regular & Minor)
-- ============================================================================

-- 1. Singleton Global Institutional Letterhead & Styling
CREATE TABLE IF NOT EXISTS print_letterhead_settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  institution_name TEXT NOT NULL DEFAULT 'Institute of Engineering and Technology, University of Calicut',
  subtitle TEXT NOT NULL DEFAULT 'Academic & Institutional Record',
  address_line TEXT DEFAULT 'Calicut University P.O., Malappuram, Kerala 673635 | Ph: 0494-2400223 | www.iet.uoc.ac.in',
  logo_data_url TEXT,
  show_logo INTEGER NOT NULL DEFAULT 1 CHECK (show_logo IN (0, 1)),
  watermark_text TEXT DEFAULT 'IET ONE — OFFICIAL RECORD',
  show_watermark INTEGER NOT NULL DEFAULT 0 CHECK (show_watermark IN (0, 1)),
  font_size_pt INTEGER NOT NULL DEFAULT 10 CHECK (font_size_pt BETWEEN 8 AND 13),
  page_margin_mm INTEGER NOT NULL DEFAULT 12 CHECK (page_margin_mm BETWEEN 5 AND 30),
  margin_top_mm INTEGER NOT NULL DEFAULT 12 CHECK (margin_top_mm BETWEEN 5 AND 30),
  margin_right_mm INTEGER NOT NULL DEFAULT 12 CHECK (margin_right_mm BETWEEN 5 AND 30),
  margin_bottom_mm INTEGER NOT NULL DEFAULT 12 CHECK (margin_bottom_mm BETWEEN 5 AND 30),
  margin_left_mm INTEGER NOT NULL DEFAULT 12 CHECK (margin_left_mm BETWEEN 5 AND 30),
  show_outline_border INTEGER NOT NULL DEFAULT 1 CHECK (show_outline_border IN (0, 1)),
  outline_border_style TEXT NOT NULL DEFAULT 'solid' CHECK (outline_border_style IN ('solid', 'double')),
  outline_border_width_px REAL NOT NULL DEFAULT 1.2 CHECK (outline_border_width_px BETWEEN 0.5 AND 3.0),
  outline_inner_padding_mm INTEGER NOT NULL DEFAULT 6 CHECK (outline_inner_padding_mm BETWEEN 3 AND 15),
  footer_note TEXT NOT NULL DEFAULT 'Generated via IET One Academic Portal',
  show_page_numbers INTEGER NOT NULL DEFAULT 1 CHECK (show_page_numbers IN (0, 1)),
  updated_by_user_id INTEGER REFERENCES users(id),
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- 2. Strictly ONE Default Template per Report Type
CREATE TABLE IF NOT EXISTS print_report_templates (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  report_type TEXT NOT NULL UNIQUE CHECK (report_type IN (
    'monthly_attendance_report',
    'semester_attendance_report',
    'subject_attendance_report',
    'assignment_marks_report',
    'series_exam_marks_report',
    'internal_marks_report',
    'student_record_card',
    'attendance_report',
    'consolidated_batch_sheet',
    'minor_programme_report'
  )),
  report_heading TEXT NOT NULL,
  page_orientation TEXT NOT NULL CHECK (page_orientation IN ('portrait', 'landscape')),
  metadata_fields_json TEXT NOT NULL,
  columns_json TEXT NOT NULL,
  signatures_json TEXT NOT NULL,
  display_options_json TEXT NOT NULL DEFAULT '{}',
  show_provisional_banner INTEGER NOT NULL DEFAULT 1 CHECK (show_provisional_banner IN (0, 1)),
  updated_by_user_id INTEGER REFERENCES users(id),
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- 3. Default Institutional Seed (Configuration Metadata Only - Zero Test Data)
INSERT OR IGNORE INTO print_letterhead_settings (
  id, institution_name, subtitle, address_line, logo_data_url, show_logo,
  watermark_text, show_watermark, font_size_pt, page_margin_mm,
  margin_top_mm, margin_right_mm, margin_bottom_mm, margin_left_mm,
  show_outline_border, outline_border_style, outline_border_width_px, outline_inner_padding_mm,
  footer_note, show_page_numbers
) VALUES (
  1,
  'Institute of Engineering and Technology, University of Calicut',
  'Academic & Institutional Record',
  'Calicut University P.O., Malappuram, Kerala 673635 | Ph: 0494-2400223 | www.iet.uoc.ac.in',
  NULL,
  1,
  'IET ONE — OFFICIAL RECORD',
  0,
  10,
  12,
  12, 12, 12, 12,
  1, 'solid', 1.2, 6,
  'Generated via IET One Academic Portal',
  1
);

-- 1) Monthly Attendance Report (Landscape)
INSERT OR IGNORE INTO print_report_templates (
  report_type, report_heading, page_orientation, metadata_fields_json, columns_json, signatures_json, display_options_json, show_provisional_banner
) VALUES (
  'monthly_attendance_report',
  'MONTHLY ATTENDANCE REPORT',
  'landscape',
  '["academic_year","scheme","department","batch","semester","subject","faculty","month","print_date"]',
  '[{"key":"sl_no","label":"Sl No","enabled":true},{"key":"reg_no","label":"Register No","enabled":true},{"key":"student_name","label":"Student Name","enabled":true},{"key":"daily_attendance_columns","label":"Daily Working Hours","enabled":true},{"key":"monthly_total_hours","label":"Monthly Total Hours","enabled":true},{"key":"attended_hours","label":"Attended Hours","enabled":true},{"key":"monthly_pct","label":"Monthly %","enabled":true}]',
  '[{"key":"faculty","label":"Subject Faculty","enabled":true},{"key":"tutor","label":"Class Tutor","enabled":true},{"key":"hod","label":"Head of Department","enabled":true}]',
  '{"daily_cell_format":"attended_of_total"}',
  1
);

-- 2) Semester-Wise Attendance Report (Portrait)
INSERT OR IGNORE INTO print_report_templates (
  report_type, report_heading, page_orientation, metadata_fields_json, columns_json, signatures_json, display_options_json, show_provisional_banner
) VALUES (
  'semester_attendance_report',
  'SEMESTER-WISE ATTENDANCE REPORT',
  'portrait',
  '["academic_year","scheme","department","batch","semester","class_tutor","date_range","print_date"]',
  '[{"key":"sl_no","label":"Sl No","enabled":true},{"key":"reg_no","label":"Register No","enabled":true},{"key":"student_name","label":"Student Name","enabled":true},{"key":"semester_total_hours","label":"Total Semester Hours","enabled":true},{"key":"attended_hours","label":"Attended Hours","enabled":true},{"key":"attendance_pct","label":"Attendance %","enabled":true},{"key":"eligibility_status","label":"Eligibility Status","enabled":true}]',
  '[{"key":"tutor","label":"Class Tutor","enabled":true},{"key":"hod","label":"Head of Department","enabled":true},{"key":"principal","label":"Principal","enabled":true}]',
  '{}',
  1
);

-- 3) Subject-Wise Attendance Report (Landscape)
INSERT OR IGNORE INTO print_report_templates (
  report_type, report_heading, page_orientation, metadata_fields_json, columns_json, signatures_json, display_options_json, show_provisional_banner
) VALUES (
  'subject_attendance_report',
  'SUBJECT-WISE ATTENDANCE REPORT',
  'landscape',
  '["academic_year","scheme","department","batch","semester","subject","faculty","print_date"]',
  '[{"key":"sl_no","label":"Sl No","enabled":true},{"key":"reg_no","label":"Register No","enabled":true},{"key":"student_name","label":"Student Name","enabled":true},{"key":"daily_attendance_columns","label":"Conducted Sessions","enabled":true},{"key":"subject_total_hours","label":"Subject Total Hours","enabled":true},{"key":"attended_hours","label":"Attended Hours","enabled":true},{"key":"subject_pct","label":"Subject %","enabled":true}]',
  '[{"key":"faculty","label":"Subject Faculty","enabled":true},{"key":"tutor","label":"Class Tutor","enabled":true},{"key":"hod","label":"Head of Department","enabled":true}]',
  '{"daily_cell_format":"attended_of_total"}',
  1
);

-- 4) Assignment Marks Report (Portrait)
INSERT OR IGNORE INTO print_report_templates (
  report_type, report_heading, page_orientation, metadata_fields_json, columns_json, signatures_json, display_options_json, show_provisional_banner
) VALUES (
  'assignment_marks_report',
  'ASSIGNMENT MARKS REPORT',
  'portrait',
  '["academic_year","scheme","department","batch","semester","subject","faculty","print_date"]',
  '[{"key":"sl_no","label":"Sl No","enabled":true},{"key":"reg_no","label":"Register No","enabled":true},{"key":"student_name","label":"Student Name","enabled":true},{"key":"assignment_1","label":"Assignment 1","enabled":true},{"key":"assignment_2","label":"Assignment 2","enabled":true},{"key":"final_assignment_mark","label":"Final Assignment Mark","enabled":true}]',
  '[{"key":"faculty","label":"Subject Faculty","enabled":true},{"key":"tutor","label":"Class Tutor","enabled":true},{"key":"hod","label":"Head of Department","enabled":true}]',
  '{"assignment_count":2,"show_max_marks_in_header":true}',
  1
);

-- 5) Series Exam Marks Report (Portrait)
INSERT OR IGNORE INTO print_report_templates (
  report_type, report_heading, page_orientation, metadata_fields_json, columns_json, signatures_json, display_options_json, show_provisional_banner
) VALUES (
  'series_exam_marks_report',
  'SERIES EXAMINATION MARKS REPORT',
  'portrait',
  '["academic_year","scheme","department","batch","semester","subject","faculty","print_date"]',
  '[{"key":"sl_no","label":"Sl No","enabled":true},{"key":"reg_no","label":"Register No","enabled":true},{"key":"student_name","label":"Student Name","enabled":true},{"key":"series_1","label":"Series 1","enabled":true},{"key":"series_2","label":"Series 2","enabled":true},{"key":"series_3","label":"Series 3","enabled":true},{"key":"final_series_exam_mark","label":"Final Series Exam Mark","enabled":true}]',
  '[{"key":"faculty","label":"Subject Faculty","enabled":true},{"key":"tutor","label":"Class Tutor","enabled":true},{"key":"hod","label":"Head of Department","enabled":true}]',
  '{"series_count":3,"best_of_count":2,"highlight_best_two":true}',
  1
);

-- 6) Final Internal Marks Report (Portrait)
INSERT OR IGNORE INTO print_report_templates (
  report_type, report_heading, page_orientation, metadata_fields_json, columns_json, signatures_json, display_options_json, show_provisional_banner
) VALUES (
  'internal_marks_report',
  'FINAL INTERNAL MARKS REPORT',
  'portrait',
  '["academic_year","scheme","department","batch","semester","subject","subject_type","faculty","print_date"]',
  '[{"key":"sl_no","label":"Sl No","enabled":true},{"key":"reg_no","label":"Register No","enabled":true},{"key":"student_name","label":"Student Name","enabled":true},{"key":"final_assignment_mark","label":"Final Assignment Mark","enabled":true},{"key":"final_series_exam_mark","label":"Final Series Exam Mark","enabled":true},{"key":"regularity_mark","label":"Regularity Mark","enabled":true},{"key":"final_internal_mark","label":"Final Internal Mark","enabled":true}]',
  '[{"key":"faculty","label":"Subject Faculty","enabled":true},{"key":"tutor","label":"Class Tutor","enabled":true},{"key":"hod","label":"Head of Department","enabled":true}]',
  '{}',
  1
);

-- 7) Student Record Card (Portrait)
INSERT OR IGNORE INTO print_report_templates (
  report_type, report_heading, page_orientation, metadata_fields_json, columns_json, signatures_json, display_options_json, show_provisional_banner
) VALUES (
  'student_record_card',
  'STUDENT ACADEMIC & ATTENDANCE RECORD CARD',
  'portrait',
  '["student_name","register_no","department","program","batch","semester","admission_year","class_tutor","print_date"]',
  '[{"key":"subject_code","label":"Course Code","enabled":true},{"key":"subject_title","label":"Course Title","enabled":true},{"key":"subject_type","label":"Type","enabled":true},{"key":"credits","label":"Credits","enabled":true},{"key":"attendance_pct","label":"Attendance %","enabled":true},{"key":"internal_score_50","label":"Internal (/50)","enabled":true},{"key":"record_status","label":"Status","enabled":true}]',
  '[{"key":"tutor","label":"Class Tutor","enabled":true},{"key":"hod","label":"Head of Department","enabled":true}]',
  '{}',
  1
);

-- Backwards compatibility aliases for legacy callers/tests:
-- attendance_report alias
INSERT OR IGNORE INTO print_report_templates (
  report_type, report_heading, page_orientation, metadata_fields_json, columns_json, signatures_json, display_options_json, show_provisional_banner
) VALUES (
  'attendance_report',
  'STATEMENT OF ATTENDANCE',
  'portrait',
  '["academic_year","scheme","department","batch","semester","subject","faculty","date_range","print_date"]',
  '[{"key":"sl_no","label":"Sl No","enabled":true},{"key":"reg_no","label":"Register No","enabled":true},{"key":"student_name","label":"Student Name","enabled":true},{"key":"total_hours","label":"Total Hours","enabled":true},{"key":"attended_hours","label":"Attended Hours","enabled":true},{"key":"attendance_pct","label":"Attendance %","enabled":true},{"key":"eligibility_status","label":"Eligibility Status","enabled":true},{"key":"remarks","label":"Remarks","enabled":true}]',
  '[{"key":"faculty","label":"Subject Faculty","enabled":true},{"key":"tutor","label":"Class Tutor","enabled":true},{"key":"hod","label":"Head of Department","enabled":true}]',
  '{}',
  1
);

-- consolidated_batch_sheet alias
INSERT OR IGNORE INTO print_report_templates (
  report_type, report_heading, page_orientation, metadata_fields_json, columns_json, signatures_json, display_options_json, show_provisional_banner
) VALUES (
  'consolidated_batch_sheet',
  'CONSOLIDATED BATCH ATTENDANCE & INTERNAL EVALUATION SHEET',
  'landscape',
  '["academic_year","scheme","department","batch","semester","class_tutor","student_count","print_date"]',
  '[{"key":"sl_no","label":"Sl No","enabled":true},{"key":"reg_no","label":"Register No","enabled":true},{"key":"student_name","label":"Student Name","enabled":true},{"key":"subject_summary_matrix","label":"Subject-Wise Attendance % & Marks","enabled":true},{"key":"overall_attendance_pct","label":"Overall Att. %","enabled":true},{"key":"overall_eligibility","label":"Eligibility Status","enabled":true},{"key":"remarks","label":"Remarks","enabled":true}]',
  '[{"key":"tutor","label":"Class Tutor","enabled":true},{"key":"hod","label":"Head of Department","enabled":true},{"key":"principal","label":"Principal","enabled":true}]',
  '{}',
  1
);

-- minor_programme_report alias
INSERT OR IGNORE INTO print_report_templates (
  report_type, report_heading, page_orientation, metadata_fields_json, columns_json, signatures_json, display_options_json, show_provisional_banner
) VALUES (
  'minor_programme_report',
  'OPTIONAL B.TECH MINOR PROGRAMME — EVALUATION & ATTENDANCE STATEMENT',
  'landscape',
  '["academic_year","minor_track","offering_department","semester_range","subject","faculty","print_date"]',
  '[{"key":"sl_no","label":"Sl No","enabled":true},{"key":"reg_no","label":"Register No","enabled":true},{"key":"student_name","label":"Student Name","enabled":true},{"key":"home_department","label":"Home Branch","enabled":true},{"key":"minor_track","label":"Minor Track","enabled":true},{"key":"minor_semester","label":"Semester","enabled":true},{"key":"extra_hours","label":"Extra Hours","enabled":true},{"key":"minor_attendance_pct","label":"Attendance %","enabled":true},{"key":"minor_internal_50","label":"Internal Mark (/50)","enabled":true},{"key":"exam_gate_status","label":"Exam Gate Status","enabled":true}]',
  '[{"key":"faculty","label":"Minor Faculty","enabled":true},{"key":"hod","label":"Offering Dept HoD","enabled":true}]',
  '{}',
  1
);
