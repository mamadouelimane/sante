import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, Card, Field, Input, Notice, PageHeader, Select, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, getStaff } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, fullName } from "@/lib/format";
import { OUTCOMES, PROGRAM, STATUS } from "@/lib/programs";
import { addProgramVisit, closeEnrollment, enroll } from "./actions";

export const metadata = { title: "Programmes de santé" };
const OK: Record<string, string> = { inscrit: "Patient inscrit au programme.", visite: "Visite de suivi enregistrée.", issue: "Issue enregistrée." };
type V = { id: string; visit_date: string; weight: number | null; sys: number | null; dia: number | null; glucose: number | null; hba1c: number | null; viral_load: number | null; cd4: number | null; sputum: string | null; adherence: string | null; treatment: string | null; next_visit: string | null; notes: string | null };
type E = { id: string; program: string; registration_number: string; enrolled_at: string; category: string | null; status: string; outcome_at: string | null; outcome_note: string | null; details: { schema?: string | null }; visits: V[] };

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  const { id } = await params;
  const sp = await searchParams;
  const staff = await getStaff();
  if (!can(staff, ["admin", "medecin", "infirmier", "direction"])) notFound();
  const supabase = await createClient();
  const [{ data: p }, { data: enr }] = await Promise.all([
    supabase.from("patients").select("id, first_name, last_name, file_number").eq("id", id).maybeSingle(),
    supabase.from("program_enrollments").select("id, program, registration_number, enrolled_at, category, status, outcome_at, outcome_note, details, visits:program_visits(id, visit_date, weight, sys, dia, glucose, hba1c, viral_load, cd4, sputum, adherence, treatment, next_visit, notes)").eq("patient_id", id).order("enrolled_at", { ascending: false }),
  ]);
  if (!p) notFound();
  const list = (enr ?? []) as unknown as E[];
  const write = can(staff, ["admin", "medecin", "infirmier"]);
  const activePrograms = new Set(list.filter((e) => e.status === "actif").map((e) => e.program));
  const measure = (v: V) => [v.weight && `${v.weight} kg`, v.sys && `TA ${v.sys}/${v.dia}`, v.glucose && `glycémie ${v.glucose} g/l`, v.hba1c && `HbA1c ${v.hba1c} %`, v.viral_load !== null && `CV ${v.viral_load} copies/ml`, v.cd4 && `CD4 ${v.cd4}`, v.sputum && `crachats ${v.sputum}`, v.adherence && `observance ${v.adherence}`].filter(Boolean).join(" · ");
  return (
    <>
      <PageHeader title="Programmes de santé" subtitle={`${fullName(p)} · ${p.file_number}`} actions={<Link className="text-sm text-primary" href={`/patients/${id}`}>Dossier patient</Link>} />
      {sp.ok && <Notice tone="ok">{OK[sp.ok]}</Notice>}
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      {list.map((e) => {
        const visits = [...e.visits].sort((a, b) => b.visit_date.localeCompare(a.visit_date));
        return (
          <Card key={e.id} className="mb-4" title={`${PROGRAM[e.program].label} · ${e.registration_number}`} actions={<span data-programme={e.program} data-statut={e.status}><Badge tone={STATUS[e.status].tone}>{STATUS[e.status].label}{e.outcome_at ? ` le ${dateFr(e.outcome_at)}` : ""}</Badge></span>}>
            <p className="mb-3 text-sm text-muted">Inscrit le {dateFr(e.enrolled_at)}{e.category ? ` · ${e.category}` : ""}{e.details?.schema ? ` · ${e.details.schema}` : ""}{e.outcome_note ? ` · ${e.outcome_note}` : ""}</p>
            <Table head={["Date", "Mesures", "Traitement", "Prochain RDV"]} empty="Aucune visite de suivi.">
              {visits.map((v) => <tr key={v.id}><Td>{dateFr(v.visit_date)}</Td><Td className="text-sm">{measure(v) || "—"}{v.notes && <div className="text-xs text-muted">{v.notes}</div>}</Td><Td className="text-sm">{v.treatment ?? "—"}</Td><Td>{v.next_visit ? dateFr(v.next_visit) : "—"}</Td></tr>)}
            </Table>
            {write && e.status === "actif" && (
              <div className="mt-4 grid gap-4 lg:grid-cols-3">
                <form action={addProgramVisit.bind(null, id, e.id)} className="grid gap-2 rounded-lg border border-line p-3 sm:grid-cols-4 lg:col-span-2" data-visite={e.program}>
                  <Field label="Date"><Input type="date" name="visit_date" defaultValue={new Date().toISOString().slice(0, 10)} /></Field>
                  <Field label="Poids (kg)"><Input name="weight" inputMode="decimal" /></Field>
                  {["hta", "diabete"].includes(e.program) && <><Field label="TA systolique"><Input name="sys" inputMode="numeric" /></Field><Field label="TA diastolique"><Input name="dia" inputMode="numeric" /></Field></>}
                  {e.program === "diabete" && <><Field label="Glycémie à jeun (g/l)"><Input name="glucose" inputMode="decimal" /></Field><Field label="HbA1c (%)"><Input name="hba1c" inputMode="decimal" /></Field></>}
                  {e.program === "vih" && <><Field label="Charge virale (copies/ml)"><Input name="viral_load" inputMode="numeric" /></Field><Field label="CD4"><Input name="cd4" inputMode="numeric" /></Field></>}
                  {e.program === "tb" && <Field label="Contrôle des crachats"><Select name="sputum" defaultValue=""><option value="">—</option><option value="negatif">Négatif</option><option value="positif">Positif</option><option value="non_fait">Non fait</option></Select></Field>}
                  <Field label="Observance"><Select name="adherence" defaultValue=""><option value="">—</option><option value="bonne">Bonne</option><option value="moyenne">Moyenne</option><option value="mauvaise">Mauvaise</option></Select></Field>
                  <Field label="Traitement" className="sm:col-span-2"><Input name="treatment" /></Field>
                  <Field label="Prochain rendez-vous"><Input type="date" name="next_visit" /></Field>
                  <div className="flex items-end"><Submit variant="secondary">Enregistrer la visite</Submit></div>
                </form>
                <form action={closeEnrollment.bind(null, id, e.id, e.program)} className="flex flex-col gap-2 rounded-lg border border-line p-3">
                  <Field label="Issue"><Select name="status" defaultValue={OUTCOMES[e.program][0]}>{OUTCOMES[e.program].map((s) => <option key={s} value={s}>{STATUS[s].label}</option>)}</Select></Field>
                  <Field label="Date"><Input type="date" name="outcome_at" defaultValue={new Date().toISOString().slice(0, 10)} /></Field>
                  <Input name="outcome_note" placeholder="Observation" />
                  <Submit variant="ghost">Enregistrer l&apos;issue</Submit>
                </form>
              </div>
            )}
          </Card>
        );
      })}
      {write && (
        <Card title="Inscrire à un programme">
          <form action={enroll.bind(null, id)} className="grid gap-3 sm:grid-cols-5">
            <Field label="Programme"><Select name="program" defaultValue="">{Object.entries(PROGRAM).filter(([k]) => !activePrograms.has(k)).map(([k, x]) => <option key={k} value={k}>{x.label}</option>)}</Select></Field>
            <Field label="Catégorie"><Input name="category" list="prog-cat" placeholder="Nouveau cas, type 2…" /></Field>
            <Field label="Schéma / traitement"><Input name="regimen" placeholder="2RHZE/4RH, TLD…" /></Field>
            <Field label="N° de registre" hint="Vide = attribué automatiquement"><Input name="registration_number" /></Field>
            <Field label="Date d'inscription"><Input type="date" name="enrolled_at" defaultValue={new Date().toISOString().slice(0, 10)} /></Field>
            <datalist id="prog-cat">{Object.values(PROGRAM).flatMap((x) => x.categories).map((c) => <option key={c} value={c} />)}</datalist>
            <div><Submit>Inscrire</Submit></div>
          </form>
        </Card>
      )}
    </>
  );
}
