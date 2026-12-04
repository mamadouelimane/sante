import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, Button, Card, Field, Input, Notice, PageHeader, Select, Stat } from "@/components/ui";
import { PrintButton } from "@/components/print-button";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, fcfa } from "@/lib/format";
import { WORK_KIND, WORK_STATUS } from "@/lib/patrimoine";
import { updateWork } from "../../actions";

export const metadata = { title: "Chantier" };

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "direction", "technique", "comptable", "achats", "qualite"]);
  const { id } = await params;
  const sp = await searchParams;
  const supabase = await createClient();
  const { data: w } = await supabase.from("re_works").select("*, building:re_buildings(code, name), premise:re_premises(name, status)").eq("id", id).maybeSingle();
  if (!w) notFound();
  const open = !["receptionne", "abandonne"].includes(w.status);
  const b = w.building as { code: string; name: string } | null, p = w.premise as { name: string; status: string } | null;
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title={`${w.number} — ${w.title}`} subtitle={`${WORK_KIND[w.kind]}${b ? ` · bâtiment ${b.code}` : ""}${p ? ` · ${p.name}` : ""}${w.contractor ? ` · ${w.contractor}` : ""}`} actions={<><PrintButton /><Link className="text-sm text-primary print:hidden" href="/patrimoine/travaux">← Travaux</Link></>} />
      {sp.ok && <Notice tone="ok">Enregistré.</Notice>}
      {sp.erreur && <Notice tone="danger"><span data-erreur>{sp.erreur}</span></Notice>}
      <div className="mb-4 flex gap-2" data-etat-chantier><Badge tone={WORK_STATUS[w.status][1]}>{WORK_STATUS[w.status][0]}</Badge>{p && <Badge tone="neutral">Local : {p.status.replace("_", " ")}</Badge>}</div>
      <div className="mb-6 grid gap-4 sm:grid-cols-4" data-chantier-stats>
        <Stat label="Budget" value={fcfa(w.budget)} /><Stat label="Dépensé" value={fcfa(w.spent)} hint={w.budget ? `${Math.round((100 * w.spent) / w.budget)} % du budget` : undefined} />
        <Stat label="Avancement" value={`${w.progress} %`} /><Stat label="Fin prévue" value={w.planned_end ? dateFr(w.planned_end) : "—"} hint={w.actual_end ? `réceptionné le ${dateFr(w.actual_end)}` : undefined} />
      </div>
      {open && can(staff, ["admin", "direction", "technique"]) && (
        <Card title="Suivi du chantier">
          <form action={updateWork.bind(null, id)} className="grid gap-2 sm:grid-cols-3" data-form-suivi-chantier>
            <Field label="État"><Select name="status" defaultValue={w.status}>{Object.entries(WORK_STATUS).map(([k, [v]]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
            <Field label="Avancement (%)"><Input name="progress" type="number" min={0} max={100} defaultValue={w.progress} /></Field><Field label="Fin prévue"><Input name="planned_end" type="date" defaultValue={w.planned_end ?? ""} /></Field>
            <Field label="Budget (FCFA)"><Input name="budget" type="number" min={0} defaultValue={w.budget} /></Field><Field label="Dépensé (FCFA)"><Input name="spent" type="number" min={0} defaultValue={w.spent} /></Field><Field label="Observations"><Input name="notes" defaultValue={w.notes ?? ""} /></Field>
            <div><Button>Enregistrer</Button></div>
          </form>
        </Card>)}
    </div>
  );
}
