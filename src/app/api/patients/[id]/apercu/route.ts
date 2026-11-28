// Aperçu d'un patient au survol de son nom (détail sans changer d'écran). Contenu selon le rôle, comme la colonne patient :
// identité et séjour pour tous ; allergies, constantes et résultats pour les soignants ; couverture et reste dû pour l'accueil et la caisse.
// Lu avec la session de l'agent : un dossier hors de son périmètre (ou protégé) n'est pas transmis. L'aperçu clinique est tracé.
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { age, dateTimeFr, fcfa } from "@/lib/format";

const CLIN = ["admin", "medecin", "infirmier", "pharmacie", "labo", "imagerie"];
const MONEY = ["admin", "caisse", "comptable", "accueil", "direction"];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) return NextResponse.json({ error: "Identifiant invalide" }, { status: 400 });
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Connexion requise" }, { status: 401 });
  const { data: me } = await supabase.from("profiles").select("role, extra_roles, active").eq("id", user.id).maybeSingle();
  if (!me?.active) return NextResponse.json({ error: "Compte inactif" }, { status: 403 });
  const roles = [me.role, ...((me.extra_roles as string[] | null) ?? [])];
  const clinical = roles.some((r) => CLIN.includes(r)), money = roles.some((r) => MONEY.includes(r));
  const { data: p } = await supabase.from("patients").select("id, first_name, last_name, sex, birth_date, file_number, allergies, conditions, coverage_rate, rights_until, deceased_at, payer:payers(name)").eq("id", id).maybeSingle();
  if (!p) return NextResponse.json({ error: "Dossier non accessible" }, { status: 404, headers: { "Cache-Control": "no-store" } });
  const [adm, vit, labs, due] = await Promise.all([
    supabase.from("admissions").select("ward:wards(name), bed:beds(number)").eq("patient_id", id).eq("status", "en_cours").maybeSingle(),
    clinical ? supabase.from("vitals").select("taken_at, sys, dia, hr, spo2, temp").eq("patient_id", id).order("taken_at", { ascending: false }).limit(1).maybeSingle() : Promise.resolve({ data: null }),
    clinical ? supabase.from("lab_orders").select("updated_at, items:lab_order_items(test_name)").eq("patient_id", id).eq("status", "validee").order("updated_at", { ascending: false }).limit(2) : Promise.resolve({ data: [] }),
    money ? supabase.from("invoices").select("patient_amount, paid").eq("patient_id", id).in("status", ["impayee", "partielle"]) : Promise.resolve({ data: [] }),
  ]);
  if (clinical) await supabase.rpc("log_access", { p_patient: id, p_resource: "apercu", p_resource_id: null });
  const list = (x: unknown) => (Array.isArray(x) ? x.filter(Boolean).join(", ") : String(x ?? "").trim());
  const a = adm.data as unknown as { ward: { name: string } | null; bed: { number: string } | null } | null;
  const v = vit.data as { taken_at: string; sys: number | null; dia: number | null; hr: number | null; spo2: number | null; temp: number | null } | null;
  const payer = p.payer as unknown as { name: string } | null;
  const years = age(p.birth_date);
  const balance = ((due.data ?? []) as { patient_amount: number; paid: number }[]).reduce((s, x) => s + x.patient_amount - x.paid, 0);
  return NextResponse.json({
    name: `${p.last_name.toUpperCase()} ${p.first_name}`,
    sub: `${p.sex === "F" ? "Femme" : "Homme"}${years !== null ? ` · ${years} an${years > 1 ? "s" : ""}` : ""} · ${p.file_number}`,
    deceased: !!p.deceased_at,
    stay: a ? `${a.ward?.name ?? ""} · lit ${a.bed?.number ?? "—"}` : null,
    allergies: clinical ? list(p.allergies) || "aucune connue" : null,
    conditions: clinical ? list(p.conditions) || null : null,
    vitals: clinical && v ? { at: dateTimeFr(v.taken_at), text: [v.sys && v.dia ? `TA ${v.sys}/${v.dia}` : null, v.hr ? `FC ${v.hr}` : null, v.spo2 ? `SpO₂ ${v.spo2} %` : null, v.temp ? `T ${String(v.temp).replace(".", ",")} °C` : null].filter(Boolean).join(" · ") } : null,
    labs: clinical ? ((labs.data ?? []) as unknown as { updated_at: string; items: { test_name: string }[] }[]).map((l) => `${l.items.map((i) => i.test_name).join(", ")} (${dateTimeFr(l.updated_at)})`) : null,
    coverage: money ? (payer ? `${payer.name} ${p.coverage_rate} %${p.rights_until && p.rights_until < new Date().toISOString().slice(0, 10) ? " (droits échus)" : ""}` : "Aucune") : null,
    balance: money && balance > 0 ? fcfa(balance) : null,
  }, { headers: { "Cache-Control": "private, no-store" } });
}
