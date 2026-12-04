import Link from "next/link";
import { Badge, Button, Card, Field, Input, Notice, PageHeader, Select, Stat, Table, Td } from "@/components/ui";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, dateTimeFr, todayISO } from "@/lib/format";
import { SureteNav } from "./nav";
import { addGuard, addPost, addRound, addShift } from "./actions";

export const metadata = { title: "Sûreté" };
type Sh = { shift_date: string; period: string; post_id: string; guard: { full_name: string; phone: string | null } };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "direction", "technique", "accueil"]);
  const sp = await searchParams;
  const mgr = can(staff, ["admin", "direction", "technique"]);
  const supabase = await createClient();
  const today = todayISO();
  const days = Array.from({ length: 7 }, (_, i) => new Date(Date.now() + i * 864e5).toISOString().slice(0, 10));
  const [{ data: posts }, { data: guards }, { data: shifts }, { data: rounds }, { count: open }] = await Promise.all([
    supabase.from("security_posts").select("id, name, location, checkpoints").eq("active", true).order("name"),
    supabase.from("security_guards").select("id, full_name, company, phone, card_number").eq("active", true).order("full_name"),
    supabase.from("security_shifts").select("shift_date, period, post_id, guard:security_guards(full_name, phone)").gte("shift_date", today).lte("shift_date", days[6]),
    supabase.from("security_rounds").select("id, round_at, checked, anomalies, post:security_posts(name), guard:security_guards(full_name)").order("round_at", { ascending: false }).limit(15),
    supabase.from("security_incidents").select("id", { count: "exact", head: true }).eq("status", "ouvert"),
  ]);
  const ps = posts ?? [];
  const sh = (shifts ?? []) as unknown as Sh[];
  const cell = (d: string, period: string, post: string) => sh.filter((s) => s.shift_date === d && s.period === period && s.post_id === post).map((s) => s.guard.full_name).join(", ");
  const rs = (rounds ?? []) as unknown as { id: string; round_at: string; checked: string | null; anomalies: string | null; post: { name: string } | null; guard: { full_name: string } | null }[];
  const lastRound = rs[0]?.round_at;
  return (
    <>
      <PageHeader title="Sûreté des personnes et des biens" subtitle="Gardiennage, postes et planning, rondes, incidents, zones à accès restreint et badges" />
      <SureteNav current="/surete" />
      {sp.ok && <Notice tone="ok">Enregistré.</Notice>}
      {sp.erreur && <Notice tone="danger"><span data-erreur>{sp.erreur}</span></Notice>}
      <div className="mb-6 grid gap-4 sm:grid-cols-4" data-surete-stats>
        <Stat label="Agents en poste aujourd'hui" value={String(new Set(sh.filter((s) => s.shift_date === today).map((s) => s.guard.full_name)).size)} />
        <Stat label="Postes" value={String(ps.length)} />
        <Stat label="Dernière ronde" value={lastRound ? dateTimeFr(lastRound) : "—"} hint={lastRound && Date.now() - new Date(lastRound).getTime() > 4 * 3600e3 ? "plus de 4 heures" : undefined} />
        <Link href="/surete/incidents"><Stat label="Incidents ouverts" value={String(open ?? 0)} hint="voir le registre" /></Link>
      </div>
      <Card title="Planning des 7 prochains jours" className="mb-6">
        <div className="overflow-x-auto"><table className="w-full text-sm" data-planning><thead><tr><th className="p-1 text-left">Poste</th>{days.map((d) => <th key={d} className="p-1 text-left">{dateFr(d)}</th>)}</tr></thead>
          <tbody>{ps.flatMap((p) => ["jour", "nuit"].map((per) => <tr key={p.id + per} className="border-t border-line"><td className="p-1 font-semibold">{p.name} <span className="text-xs text-muted">{per}</span></td>{days.map((d) => <td key={d} className="p-1 text-xs">{cell(d, per, p.id) || <span className="text-danger">non couvert</span>}</td>)}</tr>))}</tbody></table></div>
        {mgr && <form action={addShift} className="mt-3 flex flex-wrap items-end gap-2" data-form-vacation>
          <Field label="Date"><Input name="shift_date" type="date" defaultValue={today} required /></Field><Field label="Vacation"><Select name="period"><option value="jour">Jour</option><option value="nuit">Nuit</option></Select></Field>
          <Field label="Poste"><Select name="post_id">{ps.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select></Field>
          <Field label="Agent"><Select name="guard_id">{(guards ?? []).map((g) => <option key={g.id} value={g.id}>{g.full_name}</option>)}</Select></Field><Button variant="secondary">Affecter</Button></form>}
      </Card>
      <Card title="Rondes" className="mb-6">
        <form action={addRound} className="mb-3 grid gap-2 sm:grid-cols-5" data-form-ronde>
          <Field label="Poste"><Select name="post_id">{ps.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select></Field>
          <Field label="Agent"><Select name="guard_id">{(guards ?? []).map((g) => <option key={g.id} value={g.id}>{g.full_name}</option>)}</Select></Field>
          <Field label="Points contrôlés"><Input name="checked" defaultValue={ps.find((p) => p.checkpoints)?.checkpoints ?? ""} /></Field><Field label="Anomalies"><Input name="anomalies" /></Field><div><Button>Enregistrer la ronde</Button></div>
        </form>
        <Table head={["Heure", "Poste", "Agent", "Points contrôlés", "Anomalies"]}>
          {rs.map((r) => <tr key={r.id} data-ronde><Td className="text-sm">{dateTimeFr(r.round_at)}</Td><Td className="text-sm">{r.post?.name}</Td><Td className="text-sm">{r.guard?.full_name}</Td><Td className="text-xs">{r.checked}</Td><Td>{r.anomalies ? <Badge tone="warn">{r.anomalies}</Badge> : ""}</Td></tr>)}
        </Table>
      </Card>
      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Agents de gardiennage">
          <ul className="mb-3 text-sm" data-agents>{(guards ?? []).map((g) => <li key={g.id}>{g.full_name} · {g.company} · {g.phone} {g.card_number ? `· carte ${g.card_number}` : ""}</li>)}</ul>
          {mgr && <form action={addGuard} className="grid gap-2 sm:grid-cols-2" data-form-agent><Field label="Nom"><Input name="full_name" required /></Field><Field label="Société"><Input name="company" /></Field><Field label="Téléphone"><Input name="phone" /></Field><Field label="Carte professionnelle"><Input name="card_number" /></Field><div><Button variant="secondary">Ajouter</Button></div></form>}
        </Card>
        <Card title="Postes de garde">
          <ul className="mb-3 text-sm">{ps.map((p) => <li key={p.id}><b>{p.name}</b> · {p.location}{p.checkpoints ? ` — ${p.checkpoints}` : ""}</li>)}</ul>
          {mgr && <form action={addPost} className="grid gap-2 sm:grid-cols-2" data-form-poste><Field label="Nom"><Input name="name" required /></Field><Field label="Emplacement"><Input name="location" /></Field><Field label="Points de ronde"><Input name="checkpoints" /></Field><div><Button variant="secondary">Ajouter</Button></div></form>}
        </Card>
      </div>
    </>
  );
}
