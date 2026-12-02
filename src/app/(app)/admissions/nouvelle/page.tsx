import Link from "next/link";
import { Badge, Button, Card, Field, Input, Notice, PageHeader, Select } from "@/components/ui";
import { Submit } from "@/components/submit";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, fullName } from "@/lib/format";
import { ADM_SOURCE } from "@/lib/labels";
import { rightsState } from "@/lib/refs";
import { WARD_ROLES } from "@/lib/types";
import { admitPatient } from "../actions";
import { RETOUR_DOSSIER } from "@/lib/retour";

export const metadata = { title: "Nouvelle admission" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requireRole(WARD_ROLES);
  const sp = await searchParams;
  const supabase = await createClient();
  const q = (sp.q ?? "").trim();

  const patient = sp.patient
    ? (await supabase.from("patients").select("id, first_name, last_name, file_number, birth_date, allergies, payer_id, coverage_rate, rights_until, payer:payers(name)").eq("id", sp.patient).maybeSingle()).data
    : null;
  let matches: { id: string; first_name: string; last_name: string; file_number: string; phone: string | null }[] = [];
  if (!patient && q) {
    const safe = q.replace(/[%,()]/g, " ");
    const { data } = await supabase.from("patients").select("id, first_name, last_name, file_number, phone")
      .or(`last_name.ilike.%${safe}%,first_name.ilike.%${safe}%,phone.ilike.%${safe}%,file_number.ilike.%${safe}%,nin.ilike.%${safe}%`).limit(10);
    matches = data ?? [];
  }
  const [{ data: beds }, { data: doctors }, { data: current }] = await Promise.all([
    supabase.from("beds").select("id, number, room, category:room_categories(name), ward:wards(id, name, daily_rate)").eq("status", "libre").order("number"),
    supabase.from("profiles").select("id, full_name").eq("role", "medecin").eq("active", true).order("full_name"),
    patient ? supabase.from("admissions").select("id").eq("patient_id", patient.id).eq("status", "en_cours").maybeSingle() : Promise.resolve({ data: null }),
  ]);
  type B = { id: string; number: string; room: string | null; ward: { id: string; name: string; daily_rate: number } | null };
  const byWard = new Map<string, { name: string; rate: number; beds: B[] }>();
  for (const b of (beds ?? []) as unknown as B[]) {
    if (!b.ward) continue;
    const g = byWard.get(b.ward.id) ?? { name: b.ward.name, rate: b.ward.daily_rate, beds: [] };
    g.beds.push(b);
    byWard.set(b.ward.id, g);
  }
  const rights = patient ? rightsState(patient) : null;

  return (
    <>
      <PageHeader title="Nouvelle admission" subtitle="Admettre un patient dans une unité et lui attribuer un lit libre" />
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}

      {!patient ? (
        <Card title="1. Trouver le patient">
          <form className="flex gap-2">
            <Input name="q" defaultValue={q} placeholder="Nom, téléphone, n° de dossier ou NIN" autoFocus />
            <Button variant="secondary" type="submit">Chercher</Button>
          </form>
          {q && (
            <ul className="mt-3 divide-y divide-line rounded-lg border border-line">
              {matches.length === 0 && <li className="px-3 py-3 text-sm text-muted">Aucun patient. <Link className="font-semibold text-primary" href="/patients/nouveau">Créer le dossier</Link></li>}
              {matches.map((m) => (
                <li key={m.id} className="flex items-center justify-between px-3 py-2 text-sm">
                  <span><b>{fullName(m)}</b> <span className="text-muted">· {m.file_number}{m.phone ? ` · ${m.phone}` : ""}</span></span>
                  <Link className="font-semibold text-primary" href={`/admissions/nouvelle?patient=${m.id}`}>Choisir</Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
      ) : current ? (
        <Notice tone="warn">Ce patient est déjà hospitalisé. <Link className="font-semibold underline" href={`/admissions/${current.id}`}>Ouvrir le séjour en cours</Link></Notice>
      ) : (
        <Card>
          <div className="mb-5 flex flex-wrap items-center gap-2 border-b border-line pb-4">
            <span className="text-lg font-bold">{fullName(patient)}</span>
            <span className="text-sm text-muted">{patient.file_number}{patient.birth_date ? ` · né(e) le ${dateFr(patient.birth_date)}` : ""}</span>
            {rights === "ouverts" && <Badge tone="ok">Pris en charge {patient.coverage_rate} % · {(patient.payer as unknown as { name: string } | null)?.name}</Badge>}
            {rights === "expires" && <Badge tone="danger">Droits expirés le {dateFr(patient.rights_until)}</Badge>}
            {rights === "aucun" && <Badge>Sans prise en charge</Badge>}
            {(patient.allergies ?? []).length > 0 && <Badge tone="danger">Allergie : {patient.allergies.join(", ")}</Badge>}
            <Link className="ml-auto text-sm text-primary" href="/admissions/nouvelle">Changer de patient</Link>
          </div>
          {byWard.size === 0 ? (
            <Notice tone="warn">Aucun lit libre pour l&apos;instant. Libérez un lit en nettoyage dans le <Link className="underline" href="/lits">tableau des lits</Link>.</Notice>
          ) : (
            <form action={admitPatient} className="grid gap-4 sm:grid-cols-2">
              <input type="hidden" name="patient_id" value={patient.id} />
                {sp.retour === RETOUR_DOSSIER && <input type="hidden" name="retour" value={RETOUR_DOSSIER} />}
              {sp.er && <input type="hidden" name="er_id" value={sp.er} />}
              <Field label="Lit *" hint="Seuls les lits libres sont proposés" className="sm:col-span-2">
                <Select name="bed_id" required defaultValue="">
                  <option value="" disabled>— Choisir un lit —</option>
                  {[...byWard.entries()].map(([id, g]) => (
                    <optgroup key={id} label={`${g.name} · ${g.beds.length} libre(s) · ${new Intl.NumberFormat("fr-FR").format(g.rate)} FCFA/jour`}>
                      {g.beds.map((b) => <option key={b.id} value={b.id}>{g.name} — lit {b.number}{b.room ? ` (${b.room})` : ""}{(b as unknown as { category: { name: string } | null }).category ? ` — ${(b as unknown as { category: { name: string } }).category.name}` : ""}</option>)}
                    </optgroup>
                  ))}
                </Select>
              </Field>
              <Field label="Provenance">
                <Select name="source" defaultValue={sp.er ? "urgences" : "consultation"}>
                  {Object.entries(ADM_SOURCE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </Select>
              </Field>
              <Field label="Médecin responsable">
                <Select name="doctor_id" defaultValue="">
                  <option value="">—</option>
                  {(doctors ?? []).map((d) => <option key={d.id} value={d.id}>{d.full_name}</option>)}
                </Select>
              </Field>
              <Field label="Motif d'hospitalisation"><Input name="reason" defaultValue={sp.motif ?? ""} /></Field>
              <Field label="Diagnostic d'entrée"><Input name="diagnosis" /></Field>
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" name="companion" value="1" className="h-4 w-4" /> Lit accompagnant
              </label>
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" name="rights_checked" value="1" className="h-4 w-4" defaultChecked={rights === "ouverts"} />
                Droits de prise en charge vérifiés (carte, attestation ou base de l&apos;organisme)
              </label>
              <div className="sm:col-span-2"><Submit>Admettre le patient</Submit></div>
            </form>
          )}
        </Card>
      )}
    </>
  );
}
