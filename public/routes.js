export const roleSlugs = {
    INSTITUTION_ADMIN: "admin",
    PRINCIPAL: "principal",
    DEPARTMENT_HEAD: "hod",
    FACULTY: "faculty",
    CLASS_TUTOR: "tutor",
    STUDENT: "student",
};
export const roleNames = {
    INSTITUTION_ADMIN: "Institution Admin",
    PRINCIPAL: "Principal",
    DEPARTMENT_HEAD: "Department Head",
    FACULTY: "Faculty",
    CLASS_TUTOR: "Class Tutor",
    STUDENT: "Student",
};
export const pageSlugs = {
    INSTITUTION_ADMIN: {
        Overview: "overview",
        "Principal Recruiter": "principal-recruiter",
        "Scheme Creation": "scheme-creation",
        "Department Creation": "departments",
        "Academic Year": "academic-year",
        "Academic Setup": "academic-setup",
        Accounts: "accounts",
        Audit: "audit",
        "Print Templates": "print-templates",
        Security: "security",
    },
    PRINCIPAL: {
        Overview: "overview",
        Departments: "departments",
        "HoD Recruitment & Assign": "hod-recruiter",
        Reports: "reports",
        Security: "security",
    },
    DEPARTMENT_HEAD: {
        Overview: "overview",
        "Staff Recruitment": "staff-recruitment",
        "Subjects Setup": "subject-setup",
        "Class Tutor Assignment": "tutor-assignment",
        Approvals: "approvals",
        Progression: "progression",
        "My Teaching": "my-teaching",
        Reports: "reports",
        Security: "security",
    },
    FACULTY: {
        Overview: "overview",
        "My Teaching": "teaching",
        "My Class": "my-class",
        Submissions: "submissions",
        Security: "security",
    },
    CLASS_TUTOR: {
        Overview: "overview",
        "My Teaching": "teaching",
        "My Class": "my-class",
        Admissions: "admissions",
        Submissions: "submissions",
        Progression: "progression",
        "Activity Attendance": "activity-attendance",
        Security: "security",
    },
    STUDENT: {
        Overview: "overview",
        "My Records": "records",
        Attendance: "attendance",
        Profile: "profile",
        Security: "security",
    },
};
export function pathFor(role, view) {
    const pages = pageSlugs[role];
    let slug = pages[view];
    if (!slug && role === 'INSTITUTION_ADMIN') {
        if (view === 'Departments')
            slug = 'departments';
        if (view === 'Academic Year' || view === 'academic-year' || view === 'Academic year')
            slug = 'academic-year';
        if (view === 'Academic setup')
            slug = 'academic-setup';
        if (view === 'Students')
            slug = 'accounts';
        if (view === 'Subjects')
            slug = 'academic-setup';
    }
    if (!slug && role === 'PRINCIPAL') {
        if (view === 'Staff' || view === 'Staff directory' || view === 'HOD Recruitment & Assign' || view === 'HoD Recruitment & Assign') {
            slug = 'hod-recruiter';
        }
    }
    if (!slug && role === 'DEPARTMENT_HEAD') {
        if (view === 'Staff' || view === 'Staff directory' || view === 'Recruitment')
            slug = 'staff-recruitment';
        if (view === 'Subject setup')
            slug = 'subject-setup';
        if (view === 'Tutor assignment')
            slug = 'tutor-assignment';
        if (view === 'My teaching')
            slug = 'my-teaching';
    }
    if (!slug && (role === 'FACULTY' || role === 'CLASS_TUTOR')) {
        if (view === 'My Class' || view === 'Class')
            slug = 'my-class';
        if (view === 'My Teaching' || view === 'Teaching')
            slug = 'teaching';
        if (view === 'Admissions')
            slug = 'admissions';
        if (view === 'Submissions')
            slug = 'submissions';
        if (view === 'Progression')
            slug = 'progression';
        if (view === 'Activity Attendance')
            slug = 'activity-attendance';
        if (view === 'Security')
            slug = 'security';
    }
    return slug ? `/portal/${roleSlugs[role]}/${slug}` : "/login";
}
export function viewFor(role, path) {
    const pages = pageSlugs[role];
    const direct = Object.entries(pages).find(([, slug]) => path === `/portal/${roleSlugs[role]}/${slug}`)?.[0];
    if (direct)
        return direct;
    if (role === 'INSTITUTION_ADMIN') {
        if (path === '/portal/admin/department-creation')
            return 'Department Creation';
        if (path === '/portal/admin/schemes')
            return 'Scheme Creation';
        if (path === '/portal/admin/subjects')
            return 'Academic Setup';
        if (path === '/portal/admin/students')
            return 'Accounts';
    }
    if (role === 'PRINCIPAL') {
        if (path === '/portal/principal/staff')
            return 'HoD Recruitment & Assign';
        if (path === '/portal/principal/hod-recruiter')
            return 'HoD Recruitment & Assign';
    }
    if (role === 'DEPARTMENT_HEAD') {
        if (path === '/portal/hod/staff')
            return 'Staff Recruitment';
        if (path === '/portal/hod/staff-recruitment')
            return 'Staff Recruitment';
        if (path === '/portal/hod/subject-setup')
            return 'Subjects Setup';
        if (path === '/portal/hod/tutor-assignment')
            return 'Class Tutor Assignment';
        if (path === '/portal/hod/my-teaching')
            return 'My Teaching';
    }
    if (role === 'FACULTY' || role === 'CLASS_TUTOR') {
        if (path === '/portal/faculty/teaching' || path === '/portal/tutor/teaching')
            return 'My Teaching';
        if (path === '/portal/faculty/my-class' || path === '/portal/faculty/class' || path === '/portal/tutor/class' || path === '/portal/tutor/my-class')
            return 'My Class';
        if (path === '/portal/faculty/admissions' || path === '/portal/tutor/admissions')
            return 'Admissions';
        if (path === '/portal/faculty/submissions' || path === '/portal/tutor/submissions')
            return 'Submissions';
        if (path === '/portal/faculty/progression' || path === '/portal/tutor/progression')
            return 'Progression';
        if (path === '/portal/faculty/activity-attendance' || path === '/portal/tutor/activity-attendance')
            return 'Activity Attendance';
        if (path === '/portal/faculty/security' || path === '/portal/tutor/security')
            return 'Security';
    }
    return null;
}
export function roleForPath(path) {
    const routeRole = Object.entries(roleSlugs).find(([, slug]) => path.startsWith(`/portal/${slug}/`))?.[0];
    return routeRole && routeRole in roleSlugs ? routeRole : null;
}
