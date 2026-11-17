import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, Button, Card, Field, Input, Notice, PageHeader, Select, Table, Td, Textarea } from "@/components/ui";
import { can, getStaff } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, dateTimeFr, fullName } from "@/lib/format";
import { QUALITY, QUALITY_VIEW } from "@/lib/types";
import { ACTION_STATUS, CATEGORY, CAUSES, INC_STATUS, SEVERITY, SITE } from "@/lib/quality";
import { QualityNav } from "../../nav";
import { addAction, analyseIncident, closeIncident, updateAction } from "../../actions";

export const metadata = { title: "Événement indésirable" };
const OK: Record<string, string> = { declare: "Déclaration transmise à la cellule qualité. Merci.", analyse: "Analyse enregistrée.", action: "Action ajoutée au plan.",
  action_maj: "Action mise à jour.", clos: "Événement clos.", classe: "Événement classé sans suite." };
type A = { id: string; title: string; due_date: string | null; status: string; evaluation: string | null; owner_id: string | null; owner: { full_name: string } | null };

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  const staff = await getStaff();
  const { id } = await params;
  const sp = await searchParams;
  const supabase = await createClient();
  const { data: e } = await supabase.from("incidents")
    .select("*, department:departments(code, name), patient:patients(id, first_name, last_name, file_number), reporter:profiles!incidents_reported_by_fkey(full_name), analyst:profiles!incidents_analysed_by_fkey(full_name)")
    .eq("id", id).maybeSingle();
  if (!e) notFound();
  const q = can(staff, QUALITY);
  const [{ data: actions }, { data: people }] = await Promise.all([
    supabase.from("corrective_actions").select("id, title, due_date, status, evaluation, owner_id, owner:profiles!corrective_actions_owner_id_fkey(full_name)").eq("incident_id", id).order("created_at"),
    q ? supabase.from("profiles").select("id, full_name").eq("active", true).order("full_name") : Promise.resolve({ data: [] as { id: string; full_name: string }[] }),
  ]);
  const acts = (actions ?? []) as unknown as A[];
  const pat = e.patient as { id: string; first_name: string; last_name: string; file_number: string } | null;
  const dep = e.department as { code: string | null; name: string } | null;
  const back = `/qualite/evenements/${id}`;
  const open = !["clos", "classe"].includes(e.status);
  return (
    <>
      <PageHeader title={`Événement ${e.number}`} subtitle={`${CATEGORY[e.category]} · ${dateTimeFr(e.occurred_at)}${dep ? ` · ${dep.name}` : ""}`} />
      <QualityNav current="/qualite/evenements" full={can(staff, QUALITY_VIEW)} />
      {sp.ok && <Notice tone="ok">{OK[sp.ok] ?? "Enregistré."}</Notice>}
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      <Card className="mb-6">
        <div className="grid gap-3 text-sm sm:grid-cols-2" data-incident-detail>
          <div><span className="text-muted">Gravité :</span> <Badge tone={SEVERITY[e.severity].tone}>{SEVERITY[e.severity].label}</Badge></div>
          <div><span className="text-muted">État :</span> <Badge tone={INC_STATUS[e.status].tone}>{INC_STATUS[e.status].label}</Badge></div>
          <div><span className="text-muted">Déclarant :</span> {e.anonymous ? <i>déclaration anonyme</i> : (e.reporter as { full_name: string } | null)?.full_name ?? "—"}</div>
          <div><span className="text-muted">Patient :</span> {pat ? <Link className="text-primary" href={`/patients/${pat.id}`}>{fullName(pat)} ({pat.file_number})</Link> : "—"}</div>
          {e.location && <div><span className="text-muted">Lieu :</span> {e.location}</div>}
          {e.category === "infection" && <div><span className="text-muted">Infection :</span> {e.infection_site ? SITE[e.infection_site] : "site non précisé"}{e.germ ? ` · ${e.germ}` : ""}{e.multiresistant ? " · BMR" : ""}</div>}
          <div className="sm:col-span-2"><span className="text-muted">Description :</span><p className="whitespace-pre-wrap">{e.description}</p></div>
          {e.immediate_actions && <div className="sm:col-span-2"><span className="text-muted">Mesures immédiates :</span><p className="whitespace-pre-wrap">{e.immediate_actions}</p></div>}
          {e.analysis && <div className="sm:col-span-2"><span className="text-muted">Analyse ({(e.analyst as { full_name: string } | null)?.full_name}, {dateFr(e.analysed_at)}) :</span>
            <p className="whitespace-pre-wrap">{e.analysis}</p>
            {(e.root_causes as string[]).length > 0 && <p className="mt-1 text-xs">Facteurs : {(e.root_causes as string[]).map((c) => CAUSES[c]?.split(" (")[0]).join(", ")} · évitable : {e.avoidable ?? "—"}</p>}</div>}
          {e.closed_at && <div className="sm:col-span-2"><span className="text-muted">Clôture le {dateFr(e.closed_at)} :</span> {e.closing_note ?? ""}</div>}
        </div>
      </Card>
      <h2 className="mb-3 text-lg font-bold">Plan d&apos;actions</h2>
      <Table head={["Action", "Responsable", "Échéance", "État", ""]} empty="Aucune action pour le moment.">
        {acts.map((a) => (
          <tr key={a.id} data-action={a.title}>
            <Td>{a.title}{a.evaluation && <div className="text-xs text-muted">Évaluation : {a.evaluation}</div>}</Td>
            <Td className="text-sm">{a.owner?.full_name ?? "—"}</Td>
            <Td className={a.due_date && a.due_date < new Date().toISOString().slice(0, 10) && ["a_faire", "en_cours"].includes(a.status) ? "font-semibold text-danger" : ""}>{a.due_date ? dateFr(a.due_date) : "—"}</Td>
            <Td><Badge tone={ACTION_STATUS[a.status].tone}>{ACTION_STATUS[a.status].label}</Badge></Td>
            <Td>{(q || a.owner_id === staff.id) && open && (
              <form action={updateAction.bind(null, a.id, back)} className="flex gap-1">
                <select name="status" defaultValue={a.status} className="rounded border border-line px-2 py-1 text-sm">{Object.entries(ACTION_STATUS).map(([k, s]) => <option key={k} value={k}>{s.label}</option>)}</select>
                <input name="evaluation" defaultValue={a.evaluation ?? ""} placeholder="Évaluation" className="w-32 rounded border border-line px-2 py-1 text-sm" />
                <Button variant="secondary">OK</Button>
              </form>)}</Td>
          </tr>))}
      </Table>
      {q && open && (
        <div className="mt-6 grid gap-6 lg:grid-cols-2">
          <Card title="Analyse des causes">
            <form action={analyseIncident.bind(null, id)} className="grid gap-3">
              <Field label="Étape"><Select name="status" defaultValue={e.status === "declare" ? "en_analyse" : e.status}>
                <option value="en_analyse">En analyse</option><option value="actions">Plan d&apos;actions</option></Select></Field>
              <fieldset><legend className="mb-1 text-sm font-medium">Facteurs contributifs (grille ALARM)</legend>
                {Object.entries(CAUSES).map(([k, l]) => <label key={k} className="flex items-center gap-2 text-sm"><input type="checkbox" name="root_causes" value={k} defaultChecked={(e.root_causes as string[]).includes(k)} /> {l}</label>)}</fieldset>
              <Field label="Événement évitable ?"><Select name="avoidable" defaultValue={e.avoidable ?? ""}><option value="">—</option><option value="oui">Oui</option><option value="non">Non</option><option value="indetermine">Indéterminé</option></Select></Field>
              <Field label="Analyse"><Textarea name="analysis" rows={4} defaultValue={e.analysis ?? ""} placeholder="Chronologie, causes immédiates et profondes" /></Field>
              <Button data-analyse>Enregistrer l&apos;analyse</Button>
            </form>
          </Card>
          <div className="space-y-6">
            <Card title="Ajouter une action corrective">
              <form action={addAction.bind(null, id)} className="grid gap-3">
                <Field label="Action"><Input name="title" required placeholder="Ex. Former l'équipe de nuit à la double vérification" /></Field>
                <Field label="Responsable"><Select name="owner_id" defaultValue=""><option value="">—</option>{(people ?? []).map((p) => <option key={p.id} value={p.id}>{p.full_name}</option>)}</Select></Field>
                <Field label="Échéance"><Input type="date" name="due_date" /></Field>
                <Button data-add-action>Ajouter</Button>
              </form>
            </Card>
            <Card title="Clôture">
              <form className="grid gap-3">
                <Field label="Conclusion"><Input name="closing_note" /></Field>
                <div className="flex gap-2">
                  <Button formAction={closeIncident.bind(null, id, "clos")} data-close>Clore l&apos;événement</Button>
                  <Button variant="ghost" formAction={closeIncident.bind(null, id, "classe")}>Classer sans suite</Button>
                </div>
              </form>
            </Card>
          </div>
        </div>)}
    </>
  );
}
