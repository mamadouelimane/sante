import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, Card, Field, Input, Notice, PageHeader, Select, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, fullName } from "@/lib/format";
import { GLAUCOMA_KIND } from "@/lib/echo-blood-eye";
import { addGlaucomaPlan, closeGlaucomaPlan } from "../ophtalmo-actions";

export const metadata = { title: "Suivi des glaucomes" };
export const dynamic = "force-dynamic";
const OK: Record<string, string> = { plan: "Plan de suivi créé.", clos: "Suivi clos." };
type Exam = { patient_id: string; created_at: string; data: Record<string, unknown> };

/** Patients glaucomateux : pression cible par œil, dernier tonus mesuré, visites en retard. */
export default async function Page({ params, searchParams }: { params: Promise<{ code: string }>; searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "medecin", "infirmier"]);
  if ((await params).code !== "OPH") notFound();
  const sp = await searchParams;
  const supabase = await createClient();
  const { data: plans } = await supabase.from("glaucoma_plans").select("*, patient:patients(id, first_name, last_name, file_number, phone)").eq("active", true).order("created_at", { ascending: false });
  const ids = (plans ?? []).map((p) => p.patient_id);
  const { data: exams } = ids.length ? await supabase.from("specialty_exams").select("patient_id, created_at, data").eq("form", "oph_examen").in("patient_id", ids).order("created_at", { ascending: false }) : { data: [] };
  const byPatient = (pid: string) => ((exams ?? []) as Exam[]).filter((e) => e.patient_id === pid && (e.data.pio_od != null || e.data.pio_og != null));
  const n = (v: unknown) => (v == null || v === "" ? null : Number(v));
  const rows = (plans ?? []).map((p) => {
    const ex = byPatient(p.patient_id); const last = ex[0];
    const od = last ? n(last.data.pio_od) : null, og = last ? n(last.data.pio_og) : null;
    const above = (od != null && p.target_od != null && od > p.target_od) || (og != null && p.target_og != null && og > p.target_og);
    const due = last ? new Date(+new Date(last.created_at) + p.follow_months * 30.4 * 864e5) : null;
    const late = !due || due < new Date();
    return { p, ex, od, og, above, due, late };
  }).sort((a, b) => Number(b.above) - Number(a.above) || Number(b.late) - Number(a.late));
  const mm = (v: number | null) => (v == null ? "—" : `${String(v).replace(".", ",")}`);
  return (
    <>
      <PageHeader title="Suivi des glaucomes" subtitle="Pression cible fixée par l'ophtalmologiste, tonus de chaque visite, patients à revoir"
        actions={<Link className="text-sm text-primary" href="/services-cliniques/OPH">← Ophtalmologie</Link>} />
      {sp.ok && OK[sp.ok] && <Notice tone="ok">{OK[sp.ok]}</Notice>}
      {sp.erreur && <Notice tone="danger"><span data-erreur>{sp.erreur}</span></Notice>}
      <div className="mb-4 flex flex-wrap gap-2 text-sm"><Badge tone="danger">{rows.filter((r) => r.above).length} au-dessus de la cible</Badge><Badge tone="warn">{rows.filter((r) => r.late).length} visite(s) en retard</Badge><Badge>{rows.length} patient(s) suivi(s)</Badge></div>
      <Table head={["Patient", "Type et traitement", "Cible OD / OG", "Dernier tonus OD / OG", "Évolution", "Prochaine visite", ""]} empty="Aucun patient suivi.">
        {rows.map(({ p, ex, od, og, above, due, late }) => { const pt = p.patient as { id: string; first_name: string; last_name: string; file_number: string; phone: string | null }; return (
          <tr key={p.id} data-glaucome={above ? "au_dessus" : late ? "retard" : "ok"}>
            <Td><Link className="font-semibold text-primary" href={`/patients/${pt.id}`}>{fullName(pt)}</Link> <span className="text-xs text-muted">{pt.file_number}{pt.phone ? ` · ${pt.phone}` : ""}</span></Td>
            <Td>{GLAUCOMA_KIND[p.kind]}<span className="block text-xs text-muted">{p.treatment ?? "—"}</span></Td>
            <Td>{mm(p.target_od)} / {mm(p.target_og)} mmHg</Td>
            <Td>{ex.length ? <>{above ? <Badge tone="danger">{mm(od)} / {mm(og)}</Badge> : `${mm(od)} / ${mm(og)}`} <span className="block text-xs text-muted">{dateFr(ex[0].created_at)}</span></> : <span className="text-muted">Aucune mesure</span>}</Td>
            <Td><span className="text-xs">{ex.slice(0, 5).reverse().map((e) => `${mm(n(e.data.pio_od))}/${mm(n(e.data.pio_og))}`).join(" → ") || "—"}</span></Td>
            <Td>{due ? (late ? <Badge tone="warn">En retard ({dateFr(due.toISOString())})</Badge> : dateFr(due.toISOString())) : <Badge tone="warn">À programmer</Badge>}</Td>
            <Td>{can(staff, ["admin", "medecin"]) && <form action={closeGlaucomaPlan.bind(null, p.id)}><Submit variant="ghost" pendingText="…">Clore</Submit></form>}</Td>
          </tr>
        ); })}
      </Table>
      <p className="mt-2 text-xs text-muted">Les tonus viennent des examens d&apos;ophtalmologie saisis dans le dossier (formulaire « Examen ophtalmologique »).</p>
      {can(staff, ["admin", "medecin"]) && (
        <Card title="Mettre un patient sous suivi" className="mt-6">
          <form action={addGlaucomaPlan} className="grid gap-3 sm:grid-cols-3" data-glaucome-form>
            <Field label="N° de dossier *"><Input name="file_number" required placeholder="P26-00123" /></Field>
            <Field label="Type"><Select name="kind">{Object.entries(GLAUCOMA_KIND).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
            <Field label="Visite tous les (mois)"><Input name="follow_months" type="number" min={1} max={24} defaultValue={6} /></Field>
            <Field label="Pression cible OD (mmHg)"><Input name="target_od" inputMode="decimal" /></Field>
            <Field label="Pression cible OG (mmHg)"><Input name="target_og" inputMode="decimal" /></Field>
            <Field label="Traitement"><Input name="treatment" placeholder="Collyre, laser, chirurgie" /></Field>
            <div><Submit>Créer le plan</Submit></div>
          </form>
        </Card>
      )}
    </>
  );
}
