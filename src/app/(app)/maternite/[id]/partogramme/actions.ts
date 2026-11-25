"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str } from "@/lib/format";

const ROLES = ["admin", "medecin", "infirmier"] as const;
const enc = encodeURIComponent;
const go = (id: string, q: string): never => redirect(`/maternite/${id}/partogramme?${q}`);
const int = (v: FormDataEntryValue | null) => { const s = String(v ?? "").trim(); return s ? Math.round(Number(s.replace(",", "."))) : null; };
const dec = (v: FormDataEntryValue | null) => { const s = String(v ?? "").trim(); return s ? Number(s.replace(",", ".")) : null; };
/** Champ datetime-local (heure de Dakar, UTC+0) → ISO. */
const when = (v: FormDataEntryValue | null) => { const s = String(v ?? "").trim(); return s ? new Date(`${s}:00Z`).toISOString() : null; };
const msg = (m: string) => (m.includes("check") ? "Valeur hors limites : vérifiez la saisie." : m);

export async function openLabour(id: string, f: FormData) {
  await requireRole([...ROLES]);
  const supabase = await createClient();
  const { error } = await supabase.rpc("open_labour", { p_pregnancy: id, p_started: when(f.get("started_at")) ?? new Date().toISOString(), p_membranes: when(f.get("membranes_at")), p_tool: str(f.get("tool")) ?? "lcg", p_companion: str(f.get("companion")) });
  if (error) go(id, `erreur=${enc(msg(error.message))}`);
  revalidatePath(`/maternite/${id}`);
  go(id, "ok=ouvert");
}

export async function addObs(id: string, record: string, f: FormData) {
  await requireRole([...ROLES]);
  const supabase = await createClient();
  const { error } = await supabase.rpc("add_labour_obs", {
    p_record: record, p_at: when(f.get("observed_at")), p_fhr: int(f.get("fhr")), p_liquor: str(f.get("liquor")), p_moulding: int(f.get("moulding")),
    p_cervix: dec(f.get("cervix")), p_descent: int(f.get("descent")), p_contr: int(f.get("contr")), p_contr_secs: int(f.get("contr_secs")), p_oxy: int(f.get("oxy")),
    p_pulse: int(f.get("pulse")), p_sys: int(f.get("sys")), p_dia: int(f.get("dia")), p_temp: dec(f.get("temp")), p_prot: str(f.get("prot")), p_acet: str(f.get("acet")),
    p_drugs: str(f.get("drugs")), p_note: str(f.get("note")),
  });
  if (error) go(id, `erreur=${enc(error.message.includes("labour_obs_check") ? "Saisissez au moins une mesure." : msg(error.message))}`);
  revalidatePath(`/maternite/${id}/partogramme`);
  go(id, "ok=mesure");
}

export async function closeLabour(id: string, record: string, f: FormData) {
  await requireRole([...ROLES]);
  const supabase = await createClient();
  const st = str(f.get("status")) ?? "";
  const { error } = await supabase.rpc("close_labour", { p_record: record, p_status: st, p_note: str(f.get("note")) });
  if (error) go(id, `erreur=${enc(error.message)}`);
  revalidatePath(`/maternite/${id}`);
  if (st === "accouchee" || st === "cesarienne") redirect(`/maternite/${id}?ok=partogramme_clos`);
  go(id, "ok=clos");
}
