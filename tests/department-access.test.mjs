import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";

const source = await readFile(new URL("../src/lib/department-access.ts", import.meta.url), "utf8");
const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext } });
const { canOpenDepartment } = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString("base64")}`);

const department = { id: "laboratoire", clinic_id: "hopital", active: true, head_id: "chef", nurse_manager_id: "cadre" };
const staff = { id: "agent", clinic_id: "hopital", department_id: null, role: "labo", extra_roles: [] };

test("un agent rattaché, le chef et le cadre accèdent à leur département", () => {
  assert.equal(canOpenDepartment({ ...staff, department_id: department.id }, department), true);
  assert.equal(canOpenDepartment({ ...staff, id: department.head_id }, department), true);
  assert.equal(canOpenDepartment({ ...staff, id: department.nurse_manager_id }, department), true);
});

test("les habilitations d’administration et de direction s’appliquent dans le même hôpital", () => {
  assert.equal(canOpenDepartment({ ...staff, role: "admin" }, department), true);
  assert.equal(canOpenDepartment({ ...staff, extra_roles: ["direction"] }, department), true);
});

test("le rôle métier seul ne donne pas accès à un autre département", () => {
  assert.equal(canOpenDepartment(staff, department), false);
  assert.equal(canOpenDepartment({ ...staff, department_id: "imagerie" }, department), false);
});

test("un département inactif ou d’un autre hôpital reste fermé, même à un administrateur", () => {
  const admin = { ...staff, role: "admin", department_id: department.id };
  assert.equal(canOpenDepartment(admin, { ...department, active: false }), false);
  assert.equal(canOpenDepartment(admin, { ...department, clinic_id: "autre-hopital" }), false);
});
