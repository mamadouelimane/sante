"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient as createPlain } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { SUPABASE_ANON_KEY, SUPABASE_URL } from "@/lib/env";
import { str } from "@/lib/format";
import { parseIcd } from "@/lib/icd";

const enc = encodeURIComponent;
const PLACES = ["hospitalisation", "urgences", "bloc", "arrive_decede", "domicile", "autre"];
const MANNERS = ["naturelle", "accident", "suicide", "homicide", "indeterminee", "enquete"];

function fields(f: FormData) {
  const row: Record<string, unknown> = {
    place: PLACES.includes(String(f.get("place"))) ? String(f.get("place")) : "hospitalisation",
    manner: MANNERS.includes(String(f.get("manner"))) ? String(f.get("manner")) : "naturelle",
    autopsy: ["non", "demandee", "realisee"].includes(String(f.get("autopsy"))) ? String(f.get("autopsy")) : "non",
    pregnancy: str(f.get("pregnancy")), contributing: str(f.get("contributing")), medicolegal_obstacle: f.get("obstacle") === "1",
  };
  const died = str(f.get("died_at"));
  if (died) row.died_at = new Date(died).toISOString();
  for (const l of ["a", "b", "c", "d"]) {
    row[`cause_${l}`] = str(f.get(`cause_${l}`));
    row[`cause_${l}_icd`] = parseIcd(f.get(`icd_${l}`));
    row[`interval_${l}`] = str(f.get(`interval_${l}`));
  }
  return row;
}
const friendly = (m: string) => (m.includes("foreign key") && m.includes("icd") ? "Code CIM-10 inconnu : choisissez-le dans la liste." : m.includes("one_per_patient") ? "Un certificat de décès existe déjà pour ce patient." : m);

export async function createDeath(f: FormData) {
  await requireRole(["admin", "medecin"]);
  const supabase = await createClient();
  const patient_id = str(f.get("patient_id"));
  const back = (m: string): never => redirect(`/deces/nouveau?patient=${patient_id}&erreur=${enc(m)}`);
  if (!str(f.get("died_at"))) back("Date et heure du décès obligatoires.");
  const { data, error } = await supabase.from("death_certificates").insert({ patient_id, admission_id: str(f.get("admission_id")), er_visit_id: str(f.get("er_visit_id")), ...fields(f) }).select("id").single();
  if (error) back(friendly(error.message));
  redirect(`/deces/${data!.id}?ok=cree`);
}

export async function saveDeath(id: string, f: FormData) {
  await requireRole(["admin", "medecin"]);
  const supabase = await createClient();
  const { error } = await supabase.from("death_certificates").update(fields(f)).eq("id", id).eq("status", "brouillon");
  if (error) redirect(`/deces/${id}?erreur=${enc(friendly(error.message))}`);
  redirect(`/deces/${id}?ok=enregistre`);
}

/** Certification : mot de passe du médecin revérifié, puis signature en base (le décès est reporté sur le dossier et le séjour). */
export async function certifyDeath(id: string, f: FormData) {
  const staff = await requireRole(["admin", "medecin"]);
  const supabase = await createClient();
  const { error: e0 } = await supabase.from("death_certificates").update(fields(f)).eq("id", id).eq("status", "brouillon");
  if (e0) redirect(`/deces/${id}?erreur=${enc(friendly(e0.message))}`);
  const password = String(f.get("password") ?? "");
  if (!password) redirect(`/deces/${id}?erreur=${enc("Saisissez votre mot de passe pour signer le certificat.")}`);
  const check = createPlain(SUPABASE_URL, SUPABASE_ANON_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: auth, error: authErr } = await check.auth.signInWithPassword({ email: staff.email ?? "", password });
  if (authErr || auth.user?.id !== staff.id) redirect(`/deces/${id}?erreur=${enc("Mot de passe incorrect : le certificat n'est pas signé.")}`);
  await check.auth.signOut({ scope: "local" }).catch(() => {});
  const { error } = await supabase.rpc("certify_death", { p_id: id });
  if (error) redirect(`/deces/${id}?erreur=${enc(error.message)}`);
  revalidatePath("/deces");
  redirect(`/deces/${id}?ok=certifie`);
}

export async function receiveBody(f: FormData) {
  await requireRole(["admin", "medecin", "infirmier", "accueil", "technique"]);
  const supabase = await createClient();
  const deathId = str(f.get("death_id"));
  let patientId: string | null = null;
  if (deathId) {
    const { data } = await supabase.from("death_certificates").select("patient_id").eq("id", deathId).single();
    patientId = data?.patient_id ?? null;
  }
  const { error } = await supabase.from("mortuary_stays").insert({ death_id: deathId, patient_id: patientId, external_name: str(f.get("external_name")), drawer: str(f.get("drawer")) ?? "", notes: str(f.get("notes")) });
  if (error) redirect(`/morgue?erreur=${enc(error.message.includes("one_per_drawer") ? "Ce casier est déjà occupé." : error.message.includes("check") ? "Indiquez le défunt (certificat ou identité) et le casier." : error.message)}`);
  revalidatePath("/morgue");
  redirect("/morgue?ok=recu");
}

export async function releaseBody(id: string, f: FormData) {
  await requireRole(["admin", "medecin", "infirmier", "accueil", "technique"]);
  const supabase = await createClient();
  const { error } = await supabase.from("mortuary_stays").update({ released_at: new Date().toISOString(), released_to: str(f.get("released_to")), relationship: str(f.get("relationship")),
    id_document: str(f.get("id_document")), destination: str(f.get("destination")), notes: str(f.get("notes")), documents: f.getAll("documents").map(String) }).eq("id", id).is("released_at", null);
  if (error) redirect(`/morgue?erreur=${enc(error.message.includes("check") ? "Nom de la personne qui reçoit le corps et pièce d'identité obligatoires." : error.message)}`);
  revalidatePath("/morgue");
  redirect("/morgue?ok=leve");
}

export async function addDrawer(f: FormData) {
  const staff = await requireRole(["admin", "direction"]);
  const { error } = await (await createClient()).from("mortuary_drawers").insert({ clinic_id: staff.clinic_id, code: (str(f.get("code")) ?? "").toUpperCase() });
  if (error) redirect(`/morgue?erreur=${enc(error.message.includes("unique") ? "Ce casier existe déjà." : error.message)}`);
  revalidatePath("/morgue");
  redirect("/morgue?ok=casier");
}

export async function saveMortuaryFees(f: FormData) {
  const staff = await requireRole(["admin", "direction"]);
  const n = (k: string) => { const v = str(f.get(k)); return v ? Number(v) : null; };
  const { error } = await (await createClient()).from("mortuary_settings").upsert({ clinic_id: staff.clinic_id, daily_fee: n("daily_fee"), free_days: n("free_days"), updated_at: new Date().toISOString() });
  if (error) redirect(`/morgue?erreur=${enc("Tarif invalide.")}`);
  revalidatePath("/morgue");
  redirect("/morgue?ok=tarif");
}
