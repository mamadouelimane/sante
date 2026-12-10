import type { Staff } from "./types";

type StaffScope = Pick<Staff, "id" | "clinic_id" | "department_id" | "role" | "extra_roles">;
type DepartmentScope = {
  id: string;
  clinic_id: string;
  active: boolean;
  head_id: string | null;
  nurse_manager_id: string | null;
};

export function canOpenDepartment(staff: StaffScope, department: DepartmentScope) {
  if (!department.active || department.clinic_id !== staff.clinic_id) return false;

  return staff.department_id === department.id
    || department.head_id === staff.id
    || department.nurse_manager_id === staff.id
    || [staff.role, ...(staff.extra_roles ?? [])].some((role) => role === "admin" || role === "direction");
}
