import Link from "next/link";
import { Badge, Button, Card, Field, Input, Notice, PageHeader, Select, Stat, Table, Td } from "@/components/ui";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { recordSha, saveWasteSettings } from "../dechets-actions";

export const metadata = { title: "Hygiène des mains" };
const fmt = (v: number) => (Math.round(v * 10) / 10).toLocaleString("fr-FR");

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "technique", "qualite", "direction", "infirmier", "pharmacie"]);
  const sp = await searchParams;
  const supabase = await createClient();
  const now = new Date();
  const from = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 5, 1)).toISOString().slice(0, 10);
  const lastFull = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 0)).toISOString().slice(0, 10);
  const [{ data: deps }, { data: sha }, { data: pd }, { data: s }] = await Promise.all([
    supabase.from("departments").select("id, name").eq("active", true).order("sort").order("name"),
    supabase.from("sha_consumption").select("department_id, month, liters").gte("month", from),
    supabase.rpc("department_patient_days", { p_from: from, p_to: lastFull }),
    supabase.from("waste_settings").select("*").maybeSingle(),
  ]);
  const days = new Map(((pd ?? []) as { department_id: string; days: number }[]).map((x) => [x.department_id, Number(x.days)]));
  const target = s?.sha_target_l_per_1000 !== null && s?.sha_target_l_per_1000 !== undefined ? Number(s.sha_target_l_per_1000) : null;
  const rows = (deps ?? []).map((d) => {
    const l = ((sha ?? []) as { department_id: string; month: string; liters: number }[]).filter((x) => x.department_id === d.id && x.month <= lastFull).reduce((t, x) => t + Number(x.liters), 0);
    const j = days.get(d.id) ?? 0;
    return { ...d, l, j, idx: j > 0 ? (1000 * l) / j : null };
  }).filter((r) => r.l > 0 || r.j > 0).sort((a, b) => (a.idx ?? 1e9) - (b.idx ?? 1e9));
  const totL = rows.reduce((t, r) => t + r.l, 0), totJ = rows.reduce((t, r) => t + r.j, 0);
  return (
    <>
      <PageHeader title="Hygiène des mains" subtitle="Consommation de solution hydroalcoolique par service, rapportée à l'activité : litres pour 1 000 journées d'hospitalisation (6 derniers mois complets)"
        actions={<><Link className="text-sm text-primary" href="/qualite/audits">Audits d&apos;observance</Link><Link className="text-sm text-primary" href="/hygiene">← Hygiène</Link></>} />
      {sp.ok && <Notice tone="ok">{sp.ok === "sha" ? "Consommation enregistrée." : "Objectif enregistré."}</Notice>}
      {sp.erreur && <Notice tone="danger"><span data-erreur>{sp.erreur}</span></Notice>}
      <div className="mb-6 grid gap-4 sm:grid-cols-3" data-mains-stats>
        <Stat label="Établissement" value={totJ ? `${fmt((1000 * totL) / totJ)} L / 1 000 j` : "—"} hint={`${fmt(totL)} L pour ${fmt(totJ)} journées`} />
        <Stat label="Objectif" value={target !== null ? `${fmt(target)} L / 1 000 j` : "à saisir"} />
        <Stat label="Services sous l'objectif" value={target !== null ? String(rows.filter((r) => r.idx !== null && r.idx < target).length) : "—"} />
      </div>
      <Table head={["Service", "Litres", "Journées d'hospitalisation", "Litres / 1 000 journées", ""]} empty="Aucune consommation saisie.">
        {rows.map((r) => <tr key={r.id} data-mains-service={r.name}><Td>{r.name}</Td><Td>{fmt(r.l)}</Td><Td>{fmt(r.j)}</Td><Td className="font-semibold">{r.idx !== null ? fmt(r.idx) : "—"}</Td>
          <Td>{target !== null && r.idx !== null ? (r.idx >= target ? <Badge tone="ok">Objectif atteint</Badge> : <Badge tone="warn">Sous l&apos;objectif</Badge>) : null}</Td></tr>)}
      </Table>
      <p className="mt-2 text-xs text-muted">Un service sans hospitalisation (consultations, plateau technique) n&apos;a pas d&apos;indicateur rapporté aux journées.</p>
      {can(staff, ["admin", "qualite", "pharmacie", "technique"]) && (
        <Card title="Saisir une consommation mensuelle" className="mt-6">
          <form action={recordSha} className="flex flex-wrap items-end gap-2" data-form-sha>
            <Field label="Service"><Select name="department_id" required defaultValue=""><option value="">Choisir…</option>{(deps ?? []).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</Select></Field>
            <Field label="Mois"><Input name="month" type="month" defaultValue={lastFull.slice(0, 7)} /></Field>
            <Field label="Litres distribués"><Input name="liters" inputMode="decimal" required className="w-28" /></Field>
            <Button>Enregistrer</Button>
          </form>
        </Card>)}
      {can(staff, ["admin", "qualite"]) && (
        <Card title="Objectif de l'établissement" className="mt-6">
          <form action={saveWasteSettings} className="flex items-end gap-2" data-form-objectif>
            <input type="hidden" name="back" value="/hygiene/mains" /><input type="hidden" name="max_storage_hours" value={s?.max_storage_hours ?? ""} />
            <Field label="Litres pour 1 000 journées d'hospitalisation"><Input name="sha_target_l_per_1000" inputMode="decimal" defaultValue={s?.sha_target_l_per_1000 ?? ""} className="w-28" /></Field>
            <Button variant="secondary">Enregistrer</Button>
          </form>
        </Card>)}
    </>
  );
}
