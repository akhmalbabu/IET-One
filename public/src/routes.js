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
        Departments: "departments",
        Subjects: "subjects",
        Accounts: "accounts",
        Audit: "audit",
    },
    PRINCIPAL: {
        Overview: "overview",
        Departments: "departments",
        Staff: "staff",
    },
    DEPARTMENT_HEAD: {
        Overview: "overview",
        "Subject setup": "subject-setup",
        "Tutor assignment": "tutor-assignment",
        Approvals: "approvals",
        Progression: "progression",
    },
    FACULTY: {
        Overview: "overview",
        "My Teaching": "teaching",
        Submissions: "submissions",
    },
    CLASS_TUTOR: {
        Overview: "overview",
        "My Class": "class",
        Admissions: "admissions",
        Submissions: "submissions",
        Progression: "progression",
        "Activity Attendance": "activity-attendance",
    },
    STUDENT: {
        Overview: "overview",
        "My Records": "records",
        Attendance: "attendance",
    },
};
export function pathFor(role, view) {
    const slug = pageSlugs[role][view];
    return slug ? `/portal/${roleSlugs[role]}/${slug}` : "/login";
}
export function viewFor(role, path) {
    const pages = pageSlugs[role];
    return Object.entries(pages).find(([, slug]) => path === `/portal/${roleSlugs[role]}/${slug}`)?.[0] ?? null;
}
export function roleForPath(path) {
    const routeRole = Object.entries(roleSlugs).find(([, slug]) => path.startsWith(`/portal/${slug}/`))?.[0];
    return routeRole && routeRole in roleSlugs ? routeRole : null;
}
