import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { can, getStaff } from "@/lib/session";

// Export du personnel pour la base des ressources humaines du ministère (e-DRH santé, iHRIS) :
// une ligne par agent, identifiants professionnels et affectation ; aucune donnée de paie.
export async function GET() {
  const staff = await getStaff();
  if (!can(staff, ["admin", "rh", "direction"])) return new NextResponse("Accès refusé", { status: 403 });
  const supabase = await createClient();
  const [{ data: emps }, { data: clinic }] = await Promise.all([
    supabase.from("employees").select("matricule, first_name, last_name, sex, birth_date, phone, email, job_title, category, is_cadre, contract_type, hire_date, contract_end, status, exit_date, exit_reason, department:departments(code, name), profile:profiles(profession, specialty, order_body, order_number, license_until)").order("last_name"),
    supabase.from("clinics").select("name, facility_code, region, district").eq("id", staff.clinic_id).single(),
  ]);
  await supabase.rpc("log_access", { p_patient: null, p_resource: "export_edrh", p_resource_id: null });
  const q = (v: unknown) => (v === null || v === undefined ? "" : `"${String(v).replace(/"/g, '""')}"`);
  const head = ["code_structure", "structure", "region", "district", "matricule", "nom", "prenom", "sexe", "date_naissance", "telephone", "email", "emploi", "profession", "specialite",
    "categorie", "cadre", "service_code", "service", "type_contrat", "date_prise_service", "date_fin_contrat", "position", "date_sortie", "motif_sortie", "ordre", "numero_ordre", "autorisation_exercice_jusqu_au"];
  const rows = (emps ?? []).map((e) => {
    const d = e.department as unknown as { code: string; name: string } | null, p = e.profile as unknown as { profession: string | null; specialty: string | null; order_body: string | null; order_number: string | null; license_until: string | null } | null;
    return [clinic?.facility_code, clinic?.name, clinic?.region, clinic?.district, e.matricule, e.last_name, e.first_name, e.sex, e.birth_date, e.phone, e.email, e.job_title, p?.profession, p?.specialty,
      e.category, e.is_cadre ? "oui" : "non", d?.code, d?.name, e.contract_type, e.hire_date, e.contract_end, e.status, e.exit_date, e.exit_reason, p?.order_body, p?.order_number, p?.license_until].map(q).join(";");
  });
  return new NextResponse("﻿" + [head.join(";"), ...rows].join("\r\n") + "\r\n", {
    headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="edrh-${clinic?.facility_code ?? "structure"}-${new Date().toISOString().slice(0, 10)}.csv"` },
  });
}
