import { getStaff } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

/** Export anonymisé pour le registre des cancers : une ligne par cas, sans nom ni numéro de dossier. */
export async function GET(req: Request) {
  const staff = await getStaff();
  if (!["admin", "medecin", "direction", "qualite"].includes(staff.role)) return new Response("Accès refusé", { status: 403 });
  const year = Number(new URL(req.url).searchParams.get("annee")) || new Date().getFullYear();
  const supabase = await createClient();
  const { data } = await supabase.from("cancer_cases").select("id, icd_code, site, histology, basis, diagnosed_on, tnm, stage, status, patient:patients(sex, birth_date, address)").gte("diagnosed_on", `${year}-01-01`).lte("diagnosed_on", `${year}-12-31`).order("diagnosed_on");
  const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const rows = (data ?? []).map((c, i) => {
    const p = c.patient as unknown as { sex: string | null; birth_date: string | null; address: string | null } | null;
    const age = p?.birth_date ? Math.floor((new Date(c.diagnosed_on).getTime() - new Date(p.birth_date).getTime()) / 31557600000) : "";
    return [`${year}-${String(i + 1).padStart(4, "0")}`, p?.sex ?? "", age, c.icd_code, c.site, c.histology, c.basis, c.diagnosed_on, c.tnm, c.stage, c.status].map(esc).join(";");
  });
  const csv = ["numero_cas;sexe;age_au_diagnostic;cim10;localisation;histologie;base_diagnostic;date_diagnostic;tnm;stade;statut", ...rows].join("\r\n");
  return new Response("﻿" + csv, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="registre-cancers-${year}.csv"`, "Cache-Control": "no-store" } });
}
