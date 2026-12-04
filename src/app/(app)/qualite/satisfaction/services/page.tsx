import Link from "next/link";
import { Card, PageHeader, Stat, Table, Td } from "@/components/ui";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr } from "@/lib/format";
import { DIMS, SETTING } from "@/lib/certification";
import { QualityNav } from "../../nav";

export const metadata = { title: "Satisfaction par service" };
type R = { department_id: string | null; setting: string; channel: string; global: number; recommend: boolean | null; comment: string | null; created_at: string; department: { name: string } | null } & Record<string, number | null>;
const avg = (xs: (number | null)[]) => { const v = xs.filter((x): x is number => typeof x === "number"); return v.length ? (v.reduce((a, b) => a + b, 0) / v.length).toFixed(1).replace(".", ",") : "—"; };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requireRole(["admin", "qualite", "direction"]);
  const sp = await searchParams;
  const days = Math.min(365, Math.max(7, Number(sp.jours) || 90));
  const supabase = await createClient();
  const { data } = await supabase.from("patient_feedback").select("department_id, setting, channel, global, welcome, waiting, information, pain, cleanliness, meals, recommend, comment, created_at, department:departments(name)").gte("created_at", new Date(Date.now() - days * 864e5).toISOString()).order("created_at", { ascending: false }).limit(5000);
  const rs = (data ?? []) as unknown as R[];
  const groups = new Map<string, R[]>();
  for (const r of rs) { const k = r.department?.name ?? "Sans service"; groups.set(k, [...(groups.get(k) ?? []), r]); }
  const rec = rs.filter((r) => r.recommend !== null);
  return (
    <>
      <PageHeader title="Satisfaction par service et par dimension" subtitle={`Questionnaires papier, borne et entretien · ${days} derniers jours`} actions={<Link className="text-sm text-primary" href="/qualite/satisfaction/saisie">Saisir un questionnaire</Link>} />
      <QualityNav current="/qualite/satisfaction" full />
      <div className="mb-4 flex gap-3 text-sm"><Link className="text-primary" href="/qualite/satisfaction">Questionnaires SMS après consultation</Link><span>·</span><b>Papier et borne</b></div>
      <div className="mb-6 grid gap-4 sm:grid-cols-4" data-avis-stats>
        <Stat label="Questionnaires" value={String(rs.length)} hint={`${rs.filter((r) => r.channel === "borne").length} sur borne`} />
        <Stat label="Note globale (sur 5)" value={avg(rs.map((r) => r.global))} />
        <Stat label="Recommanderaient" value={rec.length ? `${Math.round((100 * rec.filter((r) => r.recommend).length) / rec.length)} %` : "—"} />
        <Stat label="Insatisfaits (note ≤ 2)" value={String(rs.filter((r) => r.global <= 2).length)} />
      </div>
      <Card title="Par dimension" className="mb-6"><div className="grid gap-2 sm:grid-cols-6" data-dimensions>{DIMS.map(([k, v]) => <div key={k} className="rounded-lg border border-line p-2 text-sm"><div className="text-xs text-muted">{v}</div><b>{avg(rs.map((r) => r[k] as number | null))}</b></div>)}</div></Card>
      <Card title="Par service" className="mb-6">
        <Table head={["Service", "Réponses", "Globale", ...DIMS.map(([, v]) => v)]}>
          {[...groups.entries()].sort((a, b) => b[1].length - a[1].length).map(([k, g]) => <tr key={k} data-service-avis={k}><Td>{k}</Td><Td className="tabular-nums">{g.length}</Td><Td className="tabular-nums font-semibold">{avg(g.map((r) => r.global))}</Td>{DIMS.map(([d]) => <Td key={d} className="tabular-nums">{avg(g.map((r) => r[d] as number | null))}</Td>)}</tr>)}
        </Table>
      </Card>
      <Card title="Par parcours" className="mb-6"><div className="grid gap-2 sm:grid-cols-5">{Object.entries(SETTING).map(([k, v]) => { const g = rs.filter((r) => r.setting === k); return <div key={k} className="rounded-lg border border-line p-2 text-sm"><div className="text-xs text-muted">{v}</div><b>{avg(g.map((r) => r.global))}</b> <span className="text-xs text-muted">({g.length})</span></div>; })}</div></Card>
      <Card title="Commentaires"><ul className="space-y-1 text-sm">{rs.filter((r) => r.comment).slice(0, 40).map((r, i) => <li key={i}>{dateFr(r.created_at)} · {r.department?.name ?? "—"} · {r.global}/5 — {r.comment}</li>)}</ul></Card>
    </>
  );
}
