import Link from "next/link";
import { Badge, Card, Field, Input, LinkButton, Notice, PageHeader, Select, Textarea } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr } from "@/lib/format";
import { CLAVIEN, MM_KIND } from "@/lib/theatre";
import { reviewMm } from "../safety-actions";

export const metadata = { title: "Revue de morbidité et mortalité" };
export const dynamic = "force-dynamic";
type M = { id: string; kind: string; clavien: number | null; description: string; status: string; reviewed_on: string | null; analysis: string | null; avoidable: string | null; actions: string | null; created_at: string;
  surgery: { id: string; number: number; procedure: string; surgeon: { full_name: string } | null } | null };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "medecin", "direction", "qualite"]);
  const sp = await searchParams;
  const { data } = await (await createClient()).from("mm_cases").select("id, kind, clavien, description, status, reviewed_on, analysis, avoidable, actions, created_at, surgery:surgeries(id, number, procedure, surgeon:profiles!surgeries_surgeon_id_fkey(full_name))").order("status").order("created_at", { ascending: false }).limit(100);
  const edit = can(staff, ["admin", "medecin", "direction", "qualite"]);
  return (
    <>
      <PageHeader title="Revue de morbidité et mortalité" subtitle="Complications, reprises, infections et décès inscrits automatiquement ; analyse, classification de Clavien-Dindo et actions" actions={<LinkButton variant="secondary" href="/bloc">Programme</LinkButton>} />
      {sp.ok && <Notice tone="ok">Dossier revu.</Notice>}
      {sp.erreur && <Notice tone="danger"><span data-erreur>{sp.erreur}</span></Notice>}
      <div className="flex flex-col gap-3">
        {((data ?? []) as unknown as M[]).map((m) => (
          <Card key={m.id} title={`${MM_KIND[m.kind]} · ${m.surgery ? `n° ${m.surgery.number} ${m.surgery.procedure}` : ""}`} actions={m.status === "revu" ? <Badge tone="ok">Revu le {dateFr(m.reviewed_on)}</Badge> : <Badge tone="warn">À revoir</Badge>}>
            <p className="text-sm" data-mm={m.status}>{m.description}{m.surgery && <> · <Link className="text-primary" href={`/bloc/${m.surgery.id}`}>{m.surgery.surgeon?.full_name}</Link></>}</p>
            {m.status === "revu" ? <p className="mt-1 text-sm">{m.clavien ? `Clavien ${CLAVIEN[m.clavien]} · ` : ""}{m.analysis} · <b>Actions :</b> {m.actions}</p> : edit && (
              <form action={reviewMm.bind(null, m.id)} className="mt-2 grid gap-2 sm:grid-cols-3" data-mm-form>
                <Field label="Clavien-Dindo"><Select name="clavien" defaultValue={m.clavien ? String(m.clavien) : ""}>{[<option key="" value="">—</option>, ...Object.entries(CLAVIEN).map(([k, v]) => <option key={k} value={k}>{v}</option>)]}</Select></Field>
                <Field label="Évitable ?"><Select name="avoidable" defaultValue=""><option value="">—</option><option value="evitable">Évitable</option><option value="peut_etre">Peut-être</option><option value="non">Non évitable</option></Select></Field>
                <Field label="Date de la revue"><Input type="date" name="reviewed_on" defaultValue={new Date().toISOString().slice(0, 10)} /></Field>
                <Field label="Analyse" className="sm:col-span-3"><Textarea name="analysis" rows={2} /></Field>
                <Field label="Actions (responsable, échéance)" className="sm:col-span-3"><Input name="actions" /></Field>
                <div><Submit variant="secondary">Enregistrer la revue</Submit></div>
              </form>)}
          </Card>))}
        {(data ?? []).length === 0 && <p className="text-sm text-muted">Aucun dossier.</p>}
      </div>
    </>
  );
}
