// Centralized registries and default configurations for IET One A4 Print Templates
// Unified 6-Template Engine for Regular & Minor Programmes

const REPORT_REGISTRIES = {
  monthly_attendance_report: {
    report_type: 'monthly_attendance_report',
    name: 'Monthly Attendance Report',
    description: 'Daily working hours log, attended hours, and monthly attendance %',
    default_orientation: 'landscape',
    available_metadata: [
      { key: 'academic_year', label: 'Academic Year' },
      { key: 'scheme', label: 'Scheme' },
      { key: 'department', label: 'Department' },
      { key: 'batch', label: 'Batch' },
      { key: 'semester', label: 'Semester' },
      { key: 'subject', label: 'Course / Subject' },
      { key: 'faculty', label: 'Faculty Member' },
      { key: 'month', label: 'Month' },
      { key: 'print_date', label: 'Print Date' },
      { key: 'programme_badge', label: 'Programme Badge' },
      { key: 'minor_track', label: 'Minor Track' },
      { key: 'offering_department', label: 'Offering Department' }
    ],
    available_columns: [
      { key: 'sl_no', label: 'Sl No' },
      { key: 'reg_no', label: 'Register No' },
      { key: 'student_name', label: 'Student Name' },
      { key: 'daily_attendance_columns', label: 'Daily Working Hours' },
      { key: 'monthly_total_hours', label: 'Monthly Total Hours' },
      { key: 'attended_hours', label: 'Attended Hours' },
      { key: 'monthly_pct', label: 'Monthly %' }
    ],
    available_signatures: [
      { key: 'faculty', label: 'Subject Faculty' },
      { key: 'tutor', label: 'Class Tutor' },
      { key: 'hod', label: 'Head of Department' }
    ]
  },

  semester_attendance_report: {
    report_type: 'semester_attendance_report',
    name: 'Semester-Wise Attendance Report',
    description: 'Aggregate semester attended hours, percentage, and eligibility status',
    default_orientation: 'portrait',
    available_metadata: [
      { key: 'academic_year', label: 'Academic Year' },
      { key: 'scheme', label: 'Scheme' },
      { key: 'department', label: 'Department' },
      { key: 'batch', label: 'Batch' },
      { key: 'semester', label: 'Semester' },
      { key: 'subject', label: 'Course / Subject' },
      { key: 'class_tutor', label: 'Class Tutor' },
      { key: 'date_range', label: 'Date Range' },
      { key: 'print_date', label: 'Print Date' },
      { key: 'programme_badge', label: 'Programme Badge' },
      { key: 'minor_track', label: 'Minor Track' },
      { key: 'offering_department', label: 'Offering Department' }
    ],
    available_columns: [
      { key: 'sl_no', label: 'Sl No' },
      { key: 'reg_no', label: 'Register No' },
      { key: 'student_name', label: 'Student Name' },
      { key: 'semester_total_hours', label: 'Total Semester Hours' },
      { key: 'attended_hours', label: 'Attended Hours' },
      { key: 'attendance_pct', label: 'Attendance %' },
      { key: 'eligibility_status', label: 'Eligibility Status' }
    ],
    available_signatures: [
      { key: 'tutor', label: 'Class Tutor' },
      { key: 'hod', label: 'Head of Department' },
      { key: 'principal', label: 'Principal' }
    ]
  },

  subject_attendance_report: {
    report_type: 'subject_attendance_report',
    name: 'Subject-Wise Attendance Report',
    description: 'Specific course conducted sessions, per-session attended hours, and subject %',
    default_orientation: 'landscape',
    available_metadata: [
      { key: 'academic_year', label: 'Academic Year' },
      { key: 'scheme', label: 'Scheme' },
      { key: 'department', label: 'Department' },
      { key: 'batch', label: 'Batch' },
      { key: 'semester', label: 'Semester' },
      { key: 'subject', label: 'Course / Subject' },
      { key: 'faculty', label: 'Faculty Member' },
      { key: 'print_date', label: 'Print Date' },
      { key: 'programme_badge', label: 'Programme Badge' },
      { key: 'minor_track', label: 'Minor Track' },
      { key: 'offering_department', label: 'Offering Department' }
    ],
    available_columns: [
      { key: 'sl_no', label: 'Sl No' },
      { key: 'reg_no', label: 'Register No' },
      { key: 'student_name', label: 'Student Name' },
      { key: 'daily_attendance_columns', label: 'Conducted Sessions' },
      { key: 'subject_total_hours', label: 'Subject Total Hours' },
      { key: 'attended_hours', label: 'Attended Hours' },
      { key: 'subject_pct', label: 'Subject %' }
    ],
    available_signatures: [
      { key: 'faculty', label: 'Subject Faculty' },
      { key: 'tutor', label: 'Class Tutor' },
      { key: 'hod', label: 'Head of Department' }
    ]
  },

  assignment_marks_report: {
    report_type: 'assignment_marks_report',
    name: 'Assignment Marks Report',
    description: 'Continuous evaluation assignments and final assignment marks',
    default_orientation: 'portrait',
    available_metadata: [
      { key: 'academic_year', label: 'Academic Year' },
      { key: 'scheme', label: 'Scheme' },
      { key: 'department', label: 'Department' },
      { key: 'batch', label: 'Batch' },
      { key: 'semester', label: 'Semester' },
      { key: 'subject', label: 'Course / Subject' },
      { key: 'faculty', label: 'Faculty Member' },
      { key: 'print_date', label: 'Print Date' },
      { key: 'programme_badge', label: 'Programme Badge' },
      { key: 'minor_track', label: 'Minor Track' },
      { key: 'offering_department', label: 'Offering Department' }
    ],
    available_columns: [
      { key: 'sl_no', label: 'Sl No' },
      { key: 'reg_no', label: 'Register No' },
      { key: 'student_name', label: 'Student Name' },
      { key: 'assignment_1', label: 'Assignment 1' },
      { key: 'assignment_2', label: 'Assignment 2' },
      { key: 'final_assignment_mark', label: 'Final Assignment Mark' }
    ],
    available_signatures: [
      { key: 'faculty', label: 'Subject Faculty' },
      { key: 'tutor', label: 'Class Tutor' },
      { key: 'hod', label: 'Head of Department' }
    ]
  },

  series_exam_marks_report: {
    report_type: 'series_exam_marks_report',
    name: 'Series Examination Marks Report',
    description: 'Internal assessment tests with automated Best 2 of 3 calculation',
    default_orientation: 'portrait',
    available_metadata: [
      { key: 'academic_year', label: 'Academic Year' },
      { key: 'scheme', label: 'Scheme' },
      { key: 'department', label: 'Department' },
      { key: 'batch', label: 'Batch' },
      { key: 'semester', label: 'Semester' },
      { key: 'subject', label: 'Course / Subject' },
      { key: 'faculty', label: 'Faculty Member' },
      { key: 'print_date', label: 'Print Date' },
      { key: 'programme_badge', label: 'Programme Badge' },
      { key: 'minor_track', label: 'Minor Track' },
      { key: 'offering_department', label: 'Offering Department' }
    ],
    available_columns: [
      { key: 'sl_no', label: 'Sl No' },
      { key: 'reg_no', label: 'Register No' },
      { key: 'student_name', label: 'Student Name' },
      { key: 'series_1', label: 'Series 1' },
      { key: 'series_2', label: 'Series 2' },
      { key: 'series_3', label: 'Series 3' },
      { key: 'final_series_exam_mark', label: 'Final Series Exam Mark' }
    ],
    available_signatures: [
      { key: 'faculty', label: 'Subject Faculty' },
      { key: 'tutor', label: 'Class Tutor' },
      { key: 'hod', label: 'Head of Department' }
    ]
  },

  internal_marks_report: {
    report_type: 'internal_marks_report',
    name: 'Final Internal Marks Report',
    description: 'Continuous Internal Evaluation (CIE) summary out of 50',
    default_orientation: 'portrait',
    available_metadata: [
      { key: 'academic_year', label: 'Academic Year' },
      { key: 'scheme', label: 'Scheme' },
      { key: 'department', label: 'Department' },
      { key: 'batch', label: 'Batch' },
      { key: 'semester', label: 'Semester' },
      { key: 'subject', label: 'Course / Subject' },
      { key: 'subject_type', label: 'Subject Type' },
      { key: 'faculty', label: 'Faculty Member' },
      { key: 'print_date', label: 'Print Date' },
      { key: 'programme_badge', label: 'Programme Badge' },
      { key: 'minor_track', label: 'Minor Track' },
      { key: 'offering_department', label: 'Offering Department' }
    ],
    available_columns: [
      { key: 'sl_no', label: 'Sl No' },
      { key: 'reg_no', label: 'Register No' },
      { key: 'student_name', label: 'Student Name' },
      { key: 'final_assignment_mark', label: 'Final Assignment Mark' },
      { key: 'final_series_exam_mark', label: 'Final Series Exam Mark' },
      { key: 'regularity_mark', label: 'Regularity Mark' },
      { key: 'final_internal_mark', label: 'Final Internal Mark' }
    ],
    available_signatures: [
      { key: 'faculty', label: 'Subject Faculty' },
      { key: 'tutor', label: 'Class Tutor' },
      { key: 'hod', label: 'Head of Department' }
    ]
  },

  student_record_card: {
    report_type: 'student_record_card',
    name: 'Student Record Card',
    description: 'Comprehensive student semester-wise academic and attendance card',
    default_orientation: 'portrait',
    available_metadata: [
      { key: 'student_name', label: 'Student Name' },
      { key: 'register_no', label: 'Register No' },
      { key: 'department', label: 'Department' },
      { key: 'program', label: 'Program' },
      { key: 'batch', label: 'Batch' },
      { key: 'semester', label: 'Semester' },
      { key: 'admission_year', label: 'Admission Year' },
      { key: 'class_tutor', label: 'Class Tutor' },
      { key: 'print_date', label: 'Print Date' }
    ],
    available_columns: [
      { key: 'subject_code', label: 'Course Code' },
      { key: 'subject_title', label: 'Course Title' },
      { key: 'subject_type', label: 'Type' },
      { key: 'credits', label: 'Credits' },
      { key: 'attendance_pct', label: 'Attendance %' },
      { key: 'internal_score_50', label: 'Internal (/50)' },
      { key: 'record_status', label: 'Status' }
    ],
    available_signatures: [
      { key: 'tutor', label: 'Class Tutor' },
      { key: 'hod', label: 'Head of Department' }
    ]
  },

  // Backwards compatibility aliases
  attendance_report: {
    report_type: 'attendance_report',
    name: 'Attendance Report (Legacy)',
    description: 'Attendance details ONLY (zero marks)',
    default_orientation: 'portrait',
    available_metadata: [
      { key: 'academic_year', label: 'Academic Year' },
      { key: 'scheme', label: 'Scheme' },
      { key: 'department', label: 'Department' },
      { key: 'batch', label: 'Batch' },
      { key: 'semester', label: 'Semester' },
      { key: 'subject', label: 'Course / Subject' },
      { key: 'faculty', label: 'Subject Faculty' },
      { key: 'date_range', label: 'Date Range' },
      { key: 'print_date', label: 'Print Date' }
    ],
    available_columns: [
      { key: 'sl_no', label: 'Sl No' },
      { key: 'reg_no', label: 'Register No' },
      { key: 'student_name', label: 'Student Name' },
      { key: 'total_hours', label: 'Total Hours' },
      { key: 'attended_hours', label: 'Attended Hours' },
      { key: 'attendance_pct', label: 'Attendance %' },
      { key: 'eligibility_status', label: 'Eligibility Status' },
      { key: 'remarks', label: 'Remarks' }
    ],
    available_signatures: [
      { key: 'faculty', label: 'Subject Faculty' },
      { key: 'tutor', label: 'Class Tutor' },
      { key: 'hod', label: 'Head of Department' }
    ]
  },

  consolidated_batch_sheet: {
    report_type: 'consolidated_batch_sheet',
    name: 'Consolidated Batch Sheet (Legacy)',
    description: 'Subject-wise attendance % & internal marks summary per batch',
    default_orientation: 'landscape',
    available_metadata: [
      { key: 'academic_year', label: 'Academic Year' },
      { key: 'scheme', label: 'Scheme' },
      { key: 'department', label: 'Department' },
      { key: 'batch', label: 'Batch' },
      { key: 'semester', label: 'Semester' },
      { key: 'class_tutor', label: 'Class Tutor' },
      { key: 'student_count', label: 'Total Students' },
      { key: 'print_date', label: 'Print Date' }
    ],
    available_columns: [
      { key: 'sl_no', label: 'Sl No' },
      { key: 'reg_no', label: 'Register No' },
      { key: 'student_name', label: 'Student Name' },
      { key: 'subject_summary_matrix', label: 'Subject-Wise Attendance % & Marks' },
      { key: 'overall_attendance_pct', label: 'Overall Att. %' },
      { key: 'overall_eligibility', label: 'Eligibility Status' },
      { key: 'remarks', label: 'Remarks' }
    ],
    available_signatures: [
      { key: 'tutor', label: 'Class Tutor' },
      { key: 'hod', label: 'Head of Department' },
      { key: 'principal', label: 'Principal' }
    ]
  },

  minor_programme_report: {
    report_type: 'minor_programme_report',
    name: 'Minor Programme Report (Legacy)',
    description: 'Optional Minor extra-hours attendance & marks',
    default_orientation: 'landscape',
    available_metadata: [
      { key: 'academic_year', label: 'Academic Year' },
      { key: 'minor_track', label: 'Minor Track' },
      { key: 'offering_department', label: 'Offering Department' },
      { key: 'semester_range', label: 'Semester Range' },
      { key: 'subject', label: 'Course / Subject' },
      { key: 'faculty', label: 'Minor Faculty' },
      { key: 'print_date', label: 'Print Date' }
    ],
    available_columns: [
      { key: 'sl_no', label: 'Sl No' },
      { key: 'reg_no', label: 'Register No' },
      { key: 'student_name', label: 'Student Name' },
      { key: 'home_department', label: 'Home Branch' },
      { key: 'minor_track', label: 'Minor Track' },
      { key: 'minor_semester', label: 'Semester' },
      { key: 'extra_hours', label: 'Extra Hours' },
      { key: 'minor_attendance_pct', label: 'Attendance %' },
      { key: 'minor_internal_50', label: 'Internal Mark (/50)' },
      { key: 'exam_gate_status', label: 'Exam Gate Status' }
    ],
    available_signatures: [
      { key: 'faculty', label: 'Minor Faculty' },
      { key: 'hod', label: 'Offering Dept HoD' }
    ]
  }
};

const DEFAULT_TEMPLATES = {
  monthly_attendance_report: {
    report_heading: 'MONTHLY ATTENDANCE REPORT',
    page_orientation: 'landscape',
    metadata_fields: ['academic_year', 'scheme', 'department', 'batch', 'semester', 'subject', 'faculty', 'month', 'print_date'],
    columns: [
      { key: 'sl_no', label: 'Sl No', enabled: true },
      { key: 'reg_no', label: 'Register No', enabled: true },
      { key: 'student_name', label: 'Student Name', enabled: true },
      { key: 'daily_attendance_columns', label: 'Daily Working Hours', enabled: true },
      { key: 'monthly_total_hours', label: 'Monthly Total Hours', enabled: true },
      { key: 'attended_hours', label: 'Attended Hours', enabled: true },
      { key: 'monthly_pct', label: 'Monthly %', enabled: true }
    ],
    signatures: [
      { key: 'faculty', label: 'Subject Faculty', enabled: true },
      { key: 'tutor', label: 'Class Tutor', enabled: true },
      { key: 'hod', label: 'Head of Department', enabled: true }
    ],
    display_options: { daily_cell_format: 'attended_of_total' },
    show_provisional_banner: true
  },

  semester_attendance_report: {
    report_heading: 'SEMESTER-WISE ATTENDANCE REPORT',
    page_orientation: 'portrait',
    metadata_fields: ['academic_year', 'scheme', 'department', 'batch', 'semester', 'class_tutor', 'date_range', 'print_date'],
    columns: [
      { key: 'sl_no', label: 'Sl No', enabled: true },
      { key: 'reg_no', label: 'Register No', enabled: true },
      { key: 'student_name', label: 'Student Name', enabled: true },
      { key: 'semester_total_hours', label: 'Total Semester Hours', enabled: true },
      { key: 'attended_hours', label: 'Attended Hours', enabled: true },
      { key: 'attendance_pct', label: 'Attendance %', enabled: true },
      { key: 'eligibility_status', label: 'Eligibility Status', enabled: true }
    ],
    signatures: [
      { key: 'tutor', label: 'Class Tutor', enabled: true },
      { key: 'hod', label: 'Head of Department', enabled: true },
      { key: 'principal', label: 'Principal', enabled: true }
    ],
    display_options: {},
    show_provisional_banner: true
  },

  subject_attendance_report: {
    report_heading: 'SUBJECT-WISE ATTENDANCE REPORT',
    page_orientation: 'landscape',
    metadata_fields: ['academic_year', 'scheme', 'department', 'batch', 'semester', 'subject', 'faculty', 'print_date'],
    columns: [
      { key: 'sl_no', label: 'Sl No', enabled: true },
      { key: 'reg_no', label: 'Register No', enabled: true },
      { key: 'student_name', label: 'Student Name', enabled: true },
      { key: 'daily_attendance_columns', label: 'Conducted Sessions', enabled: true },
      { key: 'subject_total_hours', label: 'Subject Total Hours', enabled: true },
      { key: 'attended_hours', label: 'Attended Hours', enabled: true },
      { key: 'subject_pct', label: 'Subject %', enabled: true }
    ],
    signatures: [
      { key: 'faculty', label: 'Subject Faculty', enabled: true },
      { key: 'tutor', label: 'Class Tutor', enabled: true },
      { key: 'hod', label: 'Head of Department', enabled: true }
    ],
    display_options: { daily_cell_format: 'attended_of_total' },
    show_provisional_banner: true
  },

  assignment_marks_report: {
    report_heading: 'ASSIGNMENT MARKS REPORT',
    page_orientation: 'portrait',
    metadata_fields: ['academic_year', 'scheme', 'department', 'batch', 'semester', 'subject', 'faculty', 'print_date'],
    columns: [
      { key: 'sl_no', label: 'Sl No', enabled: true },
      { key: 'reg_no', label: 'Register No', enabled: true },
      { key: 'student_name', label: 'Student Name', enabled: true },
      { key: 'assignment_1', label: 'Assignment 1', enabled: true },
      { key: 'assignment_2', label: 'Assignment 2', enabled: true },
      { key: 'final_assignment_mark', label: 'Final Assignment Mark', enabled: true }
    ],
    signatures: [
      { key: 'faculty', label: 'Subject Faculty', enabled: true },
      { key: 'tutor', label: 'Class Tutor', enabled: true },
      { key: 'hod', label: 'Head of Department', enabled: true }
    ],
    display_options: { assignment_count: 2, show_max_marks_in_header: true },
    show_provisional_banner: true
  },

  series_exam_marks_report: {
    report_heading: 'SERIES EXAMINATION MARKS REPORT',
    page_orientation: 'portrait',
    metadata_fields: ['academic_year', 'scheme', 'department', 'batch', 'semester', 'subject', 'faculty', 'print_date'],
    columns: [
      { key: 'sl_no', label: 'Sl No', enabled: true },
      { key: 'reg_no', label: 'Register No', enabled: true },
      { key: 'student_name', label: 'Student Name', enabled: true },
      { key: 'series_1', label: 'Series 1', enabled: true },
      { key: 'series_2', label: 'Series 2', enabled: true },
      { key: 'series_3', label: 'Series 3', enabled: true },
      { key: 'final_series_exam_mark', label: 'Final Series Exam Mark', enabled: true }
    ],
    signatures: [
      { key: 'faculty', label: 'Subject Faculty', enabled: true },
      { key: 'tutor', label: 'Class Tutor', enabled: true },
      { key: 'hod', label: 'Head of Department', enabled: true }
    ],
    display_options: { series_count: 3, best_of_count: 2, highlight_best_two: true },
    show_provisional_banner: true
  },

  internal_marks_report: {
    report_heading: 'FINAL INTERNAL MARKS REPORT',
    page_orientation: 'portrait',
    metadata_fields: ['academic_year', 'scheme', 'department', 'batch', 'semester', 'subject', 'subject_type', 'faculty', 'print_date'],
    columns: [
      { key: 'sl_no', label: 'Sl No', enabled: true },
      { key: 'reg_no', label: 'Register No', enabled: true },
      { key: 'student_name', label: 'Student Name', enabled: true },
      { key: 'final_assignment_mark', label: 'Final Assignment Mark', enabled: true },
      { key: 'final_series_exam_mark', label: 'Final Series Exam Mark', enabled: true },
      { key: 'regularity_mark', label: 'Regularity Mark', enabled: true },
      { key: 'final_internal_mark', label: 'Final Internal Mark', enabled: true }
    ],
    signatures: [
      { key: 'faculty', label: 'Subject Faculty', enabled: true },
      { key: 'tutor', label: 'Class Tutor', enabled: true },
      { key: 'hod', label: 'Head of Department', enabled: true }
    ],
    display_options: {},
    show_provisional_banner: true
  },

  student_record_card: {
    report_heading: 'STUDENT ACADEMIC & ATTENDANCE RECORD CARD',
    page_orientation: 'portrait',
    metadata_fields: ['student_name', 'register_no', 'department', 'program', 'batch', 'semester', 'admission_year', 'class_tutor', 'print_date'],
    columns: [
      { key: 'subject_code', label: 'Course Code', enabled: true },
      { key: 'subject_title', label: 'Course Title', enabled: true },
      { key: 'subject_type', label: 'Type', enabled: true },
      { key: 'credits', label: 'Credits', enabled: true },
      { key: 'attendance_pct', label: 'Attendance %', enabled: true },
      { key: 'internal_score_50', label: 'Internal (/50)', enabled: true },
      { key: 'record_status', label: 'Status', enabled: true }
    ],
    signatures: [
      { key: 'tutor', label: 'Class Tutor', enabled: true },
      { key: 'hod', label: 'Head of Department', enabled: true }
    ],
    display_options: {},
    show_provisional_banner: true
  },

  // Legacy aliases
  attendance_report: {
    report_heading: 'STATEMENT OF ATTENDANCE',
    page_orientation: 'portrait',
    metadata_fields: ['academic_year', 'scheme', 'department', 'batch', 'semester', 'subject', 'faculty', 'date_range', 'print_date'],
    columns: [
      { key: 'sl_no', label: 'Sl No', enabled: true },
      { key: 'reg_no', label: 'Register No', enabled: true },
      { key: 'student_name', label: 'Student Name', enabled: true },
      { key: 'total_hours', label: 'Total Hours', enabled: true },
      { key: 'attended_hours', label: 'Attended Hours', enabled: true },
      { key: 'attendance_pct', label: 'Attendance %', enabled: true },
      { key: 'eligibility_status', label: 'Eligibility Status', enabled: true },
      { key: 'remarks', label: 'Remarks', enabled: true }
    ],
    signatures: [
      { key: 'faculty', label: 'Subject Faculty', enabled: true },
      { key: 'tutor', label: 'Class Tutor', enabled: true },
      { key: 'hod', label: 'Head of Department', enabled: true }
    ],
    display_options: {},
    show_provisional_banner: true
  },

  consolidated_batch_sheet: {
    report_heading: 'CONSOLIDATED BATCH ATTENDANCE & INTERNAL EVALUATION SHEET',
    page_orientation: 'landscape',
    metadata_fields: ['academic_year', 'scheme', 'department', 'batch', 'semester', 'class_tutor', 'student_count', 'print_date'],
    columns: [
      { key: 'sl_no', label: 'Sl No', enabled: true },
      { key: 'reg_no', label: 'Register No', enabled: true },
      { key: 'student_name', label: 'Student Name', enabled: true },
      { key: 'subject_summary_matrix', label: 'Subject-Wise Attendance % & Marks', enabled: true },
      { key: 'overall_attendance_pct', label: 'Overall Att. %', enabled: true },
      { key: 'overall_eligibility', label: 'Eligibility Status', enabled: true },
      { key: 'remarks', label: 'Remarks', enabled: true }
    ],
    signatures: [
      { key: 'tutor', label: 'Class Tutor', enabled: true },
      { key: 'hod', label: 'Head of Department', enabled: true },
      { key: 'principal', label: 'Principal', enabled: true }
    ],
    display_options: {},
    show_provisional_banner: true
  },

  minor_programme_report: {
    report_heading: 'OPTIONAL B.TECH MINOR PROGRAMME — EVALUATION & ATTENDANCE STATEMENT',
    page_orientation: 'landscape',
    metadata_fields: ['academic_year', 'minor_track', 'offering_department', 'semester_range', 'subject', 'faculty', 'print_date'],
    columns: [
      { key: 'sl_no', label: 'Sl No', enabled: true },
      { key: 'reg_no', label: 'Register No', enabled: true },
      { key: 'student_name', label: 'Student Name', enabled: true },
      { key: 'home_department', label: 'Home Branch', enabled: true },
      { key: 'minor_track', label: 'Minor Track', enabled: true },
      { key: 'minor_semester', label: 'Semester', enabled: true },
      { key: 'extra_hours', label: 'Extra Hours', enabled: true },
      { key: 'minor_attendance_pct', label: 'Attendance %', enabled: true },
      { key: 'minor_internal_50', label: 'Internal Mark (/50)', enabled: true },
      { key: 'exam_gate_status', label: 'Exam Gate Status', enabled: true }
    ],
    signatures: [
      { key: 'faculty', label: 'Minor Faculty', enabled: true },
      { key: 'hod', label: 'Offering Dept HoD', enabled: true }
    ],
    display_options: {},
    show_provisional_banner: true
  }
};

const DEFAULT_LETTERHEAD = {
  institution_name: 'Institute of Engineering and Technology, University of Calicut',
  subtitle: 'Academic & Institutional Record',
  address_line: 'Calicut University P.O., Malappuram, Kerala 673635 | Ph: 0494-2400223 | www.iet.uoc.ac.in',
  logo_data_url: null,
  show_logo: true,
  watermark_text: 'IET ONE — OFFICIAL RECORD',
  show_watermark: false,
  font_size_pt: 10,
  page_margin_mm: 12,
  margin_top_mm: 12,
  margin_right_mm: 12,
  margin_bottom_mm: 12,
  margin_left_mm: 12,
  show_outline_border: 1,
  outline_border_style: 'solid',
  outline_border_width_px: 1.2,
  outline_inner_padding_mm: 6,
  footer_note: 'Generated via IET One Academic Portal',
  show_page_numbers: true
};

module.exports = {
  REPORT_REGISTRIES,
  DEFAULT_TEMPLATES,
  DEFAULT_LETTERHEAD
};
