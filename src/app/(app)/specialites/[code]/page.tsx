import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, Card, Field, Input, LinkButton, Notice, PageHeader, Select, Stat, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateTimeFr, fullName } from "@/lib/format";
import { LEVEL, SPECIALTIES } from "@/lib/specialty-forms";
import { saveSpecialtyExam } from "../actions";

export const metadata = { title: "Spécialité" };
export const dynamic = "force-dynamic";
const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)} %` : "—");

export default async function Page({ params, searchParams }: { params: Promise<{ code: string }>; searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "medecin", "infirmier", "direction", "qualite"]);
  const { code } = await params; const sp = await searchParams;
  const def = SPECIALTIES[code];
  if (!def) notFound();
  const form = def.forms.find((f) => f.key === sp.form) ?? def.forms[0];
  const supabase = await createClient();
  const from = new Date(Date.now() - 90 * 864e5).toISOString().slice(0, 10), to = new Date().toISOString().slice(0, 10);
  const [{ data: exams }, { data: ind }, { data: patient }] = await Promise.all([
    supabase.from("specialty_exams").select("id, form, level, alerts, created_at, patient:patients(first_name, last_name, file_number)").eq("specialty", code).order("created_at", { ascending: false }).limit(50),
    supabase.rpc("specialty_indicators", { p_specialty: code, p_from: from, p_to: to }),
    sp.patient ? supabase.from("patients").select("id, first_name, last_name, file_number").eq("id", sp.patient).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  const I = (ind ?? {}) as Record<string, { exams: number; patients: number; urgent: number; attention: number; target: number; target_met: number }>;
  const care = can(staff, ["admin", "medecin", "infirmier"]);
  return (
    <>
      <PageHeader title={def.label} subtitle={def.summary} actions={<LinkButton variant="secondary" href="/specialites">Toutes les spécialités</LinkButton>} />
      {sp.erreur && <Notice tone="danger"><span data-erreur>{sp.erreur}</span></Notice>}
      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4" data-specialty-indicators>
        {def.forms.map((f) => { const x = I[f.key]; return <Stat key={f.key} label={f.label} value={x ? x.exams : 0} hint={x ? `${x.patients} patient(s) · objectif atteint ${pct(x.target_met, x.target)} · ${x.urgent} urgent(s)` : "aucun examen sur 90 jours"} />; })}
      </div>
      {care && (
        <Card title="Nouvel examen" className="mb-6">
          <nav className="mb-4 flex flex-wrap gap-2">{def.forms.map((f) => <Link key={f.key} href={`/specialites/${code}?form=${f.key}${sp.patient ? `&patient=${sp.patient}` : ""}${sp.visite ? `&visite=${sp.visite}` : ""}`} className={`rounded-full px-3 py-1 text-sm font-semibold ${f.key === form.key ? "bg-primary text-white" : "border border-line"}`}>{f.label}</Link>)}</nav>
          <form action={saveSpecialtyExam.bind(null, code, form.key)} className="grid gap-3 sm:grid-cols-3" data-exam-form={form.key}>
            {patient ? <><input type="hidden" name="patient_id" value={patient.id} /><p className="text-sm sm:col-span-3">Patient : <b>{fullName(patient)}</b> ({patient.file_number})</p></>
              : <Field label="N° de dossier"><Input name="file" required /></Field>}
            {sp.visite && <input type="hidden" name="visit_id" value={sp.visite} />}
            {form.fields.map((f) => f.type === "bool"
              ? <label key={f.k} className="flex items-center gap-2 text-sm"><input type="checkbox" name={f.k} className="h-4 w-4" />{f.label}</label>
              : f.type === "select"
                ? <Field key={f.k} label={f.label}><Select name={f.k} defaultValue=""><option value="">—</option>{f.options!.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select></Field>
                : <Field key={f.k} label={`${f.label}${f.unit ? ` (${f.unit})` : ""}`}><Input name={f.k} inputMode={f.type === "num" ? "decimal" : undefined} /></Field>)}
            <p className="text-xs text-muted sm:col-span-3">Référentiel : {form.ref}. Les scores et alertes sont calculés à l&apos;enregistrement.</p>
            <div className="sm:col-span-3"><Submit>Enregistrer et calculer</Submit></div>
          </form>
        </Card>
      )}
      <Table head={["Date", "Patient", "Examen", "Niveau", "Alertes"]} empty="Aucun examen.">
        {(exams ?? []).map((e) => (
          <tr key={e.id} data-exam={e.form}>
            <Td><Link className="text-primary" href={`/specialites/${code}/${e.id}`}>{dateTimeFr(e.created_at)}</Link></Td>
            <Td>{fullName(e.patient as unknown as { first_name: string; last_name: string })}</Td>
            <Td>{def.forms.find((f) => f.key === e.form)?.label ?? e.form}</Td>
            <Td><Badge tone={LEVEL[e.level].tone}>{LEVEL[e.level].label}</Badge></Td>
            <Td className="text-xs">{(e.alerts ?? []).slice(0, 2).join(" · ")}</Td>
          </tr>
        ))}
      </Table>
    </>
  );
}
