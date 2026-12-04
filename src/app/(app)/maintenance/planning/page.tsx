import Link from "next/link";
import { Badge, Button, Card, Notice, PageHeader } from "@/components/ui";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, todayISO } from "@/lib/format";
import { WO_KIND, WO_PRIORITY, WO_STATUS } from "@/lib/labels";
import { MaintenanceNav } from "../nav";
import { assignOrder } from "../planning-actions";

export const metadata = { title: "Planning des techniciens" };
const PRIO: Record<string, number> = { urgente: 0, haute: 1, normale: 2, basse: 3 };
type W = { id: string; number: string; title: string; kind: string; priority: string; status: string; due_on: string | null; reported_at: string; assigned_to: string | null; location: string | null; equipment: { name: string; location: string | null } | null };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requireRole(["admin", "technique", "direction"]);
  const sp = await searchParams;
  const supabase = await createClient();
  const [{ data: ws }, { data: techs }, { data: done }] = await Promise.all([
    supabase.from("work_orders").select("id, number, title, kind, priority, status, due_on, reported_at, assigned_to, location, equipment:equipment(name, location)").in("status", ["ouvert", "pris_en_charge", "attente_piece"]),
    supabase.from("profiles").select("id, full_name").eq("role", "technique").eq("active", true).order("full_name"),
    supabase.from("work_orders").select("assigned_to, labor_hours").gte("finished_at", new Date(Date.now() - 30 * 864e5).toISOString()),
  ]);
  const list = ((ws ?? []) as unknown as W[]).sort((a, b) => PRIO[a.priority] - PRIO[b.priority] || (a.due_on ?? "9999").localeCompare(b.due_on ?? "9999") || a.reported_at.localeCompare(b.reported_at));
  const today = todayISO();
  const ts = (techs ?? []) as { id: string; full_name: string }[];
  const card = (w: W, assign: boolean) => (
    <li key={w.id} className="rounded-lg border border-line bg-surface p-2 text-sm" data-ot={w.number}>
      <div className="flex items-center justify-between gap-2"><Link className="font-semibold text-primary" href={`/maintenance/ot/${w.id}`}>{w.number}</Link><Badge tone={WO_PRIORITY[w.priority]?.tone}>{WO_PRIORITY[w.priority]?.label}</Badge></div>
      <div>{w.title}</div>
      <div className="text-xs text-muted">{WO_KIND[w.kind]} · {w.equipment?.name ?? w.location ?? ""} · {WO_STATUS[w.status]?.label}{w.due_on ? ` · échéance ${dateFr(w.due_on)}` : ""}{w.due_on && w.due_on < today ? " · en retard" : ""}</div>
      {assign && (
        <form action={assignOrder.bind(null, w.id)} className="mt-1 flex gap-1">
          <select name="assigned_to" defaultValue={w.assigned_to ?? ""} className="rounded border border-line px-1 py-0.5 text-xs" aria-label="Technicien"><option value="">Non attribué</option>{ts.map((t) => <option key={t.id} value={t.id}>{t.full_name}</option>)}</select>
          <Button variant="ghost" className="px-2 py-0.5 text-xs">Attribuer</Button>
        </form>)}
    </li>);
  const unassigned = list.filter((w) => !w.assigned_to || !ts.some((t) => t.id === w.assigned_to));
  return (
    <>
      <PageHeader title="Planning des techniciens" subtitle="Charge de chaque technicien, ordres de travail non attribués, échéances et retards" />
      <MaintenanceNav current="/maintenance/planning" />
      {sp.ok && <Notice tone="ok">Ordre de travail attribué.</Notice>}
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      <div className="grid gap-4 lg:grid-cols-3 xl:grid-cols-4" data-planning>
        <Card title={`Non attribués (${unassigned.length})`}><ul className="space-y-2" data-colonne="non-attribues">{unassigned.map((w) => card(w, true))}</ul></Card>
        {ts.map((t) => {
          const mine = list.filter((w) => w.assigned_to === t.id);
          const h = ((done ?? []) as { assigned_to: string | null; labor_hours: number | null }[]).filter((d) => d.assigned_to === t.id).reduce((s, d) => s + Number(d.labor_hours ?? 0), 0);
          return (
            <Card key={t.id} title={`${t.full_name} (${mine.length})`}>
              <p className="mb-2 text-xs text-muted" data-charge={t.full_name}>{mine.filter((w) => w.due_on && w.due_on < today).length} en retard · {mine.filter((w) => w.priority === "urgente").length} urgent(s) · {Math.round(h)} h réalisées sur 30 jours</p>
              <ul className="space-y-2" data-colonne={t.full_name}>{mine.map((w) => card(w, true))}</ul>
            </Card>);
        })}
      </div>
    </>
  );
}
