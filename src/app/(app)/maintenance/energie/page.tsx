import { Badge, Button, Card, Field, Input, Notice, PageHeader, Select, Stat, Table, Td } from "@/components/ui";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, dateTimeFr, fcfa, todayISO } from "@/lib/format";
import { MaintenanceNav } from "../nav";
import { addMeter, addReading, endOutage, startOutage } from "../energie-actions";

export const metadata = { title: "Énergie et fluides" };
const KIND: Record<string, string> = { electricite: "Électricité", eau: "Eau", carburant: "Carburant", oxygene: "Oxygène médical", gaz: "Gaz", autre: "Autre" };
const OK: Record<string, string> = { compteur: "Compteur ajouté.", releve: "Relevé enregistré.", coupure: "Début de coupure enregistré.", retour: "Retour du courant enregistré." };
type M = { id: string; name: string; kind: string; unit: string; mode: string; unit_cost: number | null; location: string | null };
type O = { id: string; started_at: string; ended_at: string | null; scope: string; generator_started: boolean | null; generator_delay_s: number | null; cause: string | null; notes: string | null };
const fmt = (v: number) => Math.round(v).toLocaleString("fr-FR");
const mins = (o: O) => ((o.ended_at ? Date.parse(o.ended_at) : Date.now()) - Date.parse(o.started_at)) / 60000;

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "technique", "direction", "comptable"]);
  const sp = await searchParams;
  const supabase = await createClient();
  const now = new Date();
  const from = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 11, 1)).toISOString().slice(0, 10);
  const [{ data: meters }, { data: monthly }, { data: last }, { data: outs }] = await Promise.all([
    supabase.from("utility_meters").select("id, name, kind, unit, mode, unit_cost, location").eq("active", true).order("kind").order("name"),
    supabase.rpc("meter_monthly", { p_from: from, p_to: todayISO() }),
    supabase.from("meter_readings").select("meter_id, read_on, value").order("read_on", { ascending: false }).limit(500),
    supabase.from("power_outages").select("*").gte("started_at", new Date(Date.now() - 180 * 864e5).toISOString()).order("started_at", { ascending: false }),
  ]);
  const ms = (meters ?? []) as M[];
  const mm = (monthly ?? []) as { meter_id: string; month: string; consumption: number }[];
  const months = Array.from({ length: 12 }, (_, i) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 11 + i, 1)).toISOString().slice(0, 10));
  const os = (outs ?? []) as O[];
  const o30 = os.filter((o) => Date.parse(o.started_at) > Date.now() - 30 * 864e5);
  const general = os.filter((o) => o.scope === "general" && o.generator_started !== null);
  const delays = os.filter((o) => o.generator_delay_s !== null).map((o) => o.generator_delay_s!);
  const ongoing = os.find((o) => !o.ended_at);
  const edit = can(staff, ["admin", "technique"]);
  const yearCost = ms.reduce((s, m) => s + mm.filter((x) => x.meter_id === m.id).reduce((t, x) => t + Number(x.consumption), 0) * Number(m.unit_cost ?? 0), 0);
  return (
    <>
      <PageHeader title="Énergie et fluides" subtitle="Relevés des compteurs, consommations et coûts sur 12 mois ; journal des coupures de courant et du groupe électrogène" />
      <MaintenanceNav current="/maintenance/energie" />
      {sp.ok && <Notice tone="ok">{OK[sp.ok]}</Notice>}
      {sp.erreur && <Notice tone="danger"><span data-erreur>{sp.erreur}</span></Notice>}
      {ongoing && <Notice tone="warn"><span data-coupure-en-cours>Coupure de courant en cours depuis {dateTimeFr(ongoing.started_at)} ({Math.round(mins(ongoing))} min) — groupe électrogène {ongoing.generator_started ? "démarré" : ongoing.generator_started === false ? "NON démarré" : "à vérifier"}.</span></Notice>}
      <div className="mb-6 grid gap-4 sm:grid-cols-4" data-energie-stats>
        <Stat label="Coût des fluides (12 mois)" value={fcfa(Math.round(yearCost))} hint="selon les coûts unitaires saisis" />
        <Stat label="Coupures (30 jours)" value={String(o30.length)} hint={`${Math.round(o30.reduce((s, o) => s + mins(o), 0))} min au total`} />
        <Stat label="Groupe démarré (coupures générales)" value={general.length ? `${Math.round((100 * general.filter((o) => o.generator_started).length) / general.length)} %` : "—"} hint="6 derniers mois" />
        <Stat label="Délai moyen de démarrage" value={delays.length ? `${Math.round(delays.reduce((s, d) => s + d, 0) / delays.length)} s` : "—"} />
      </div>
      <h2 className="mb-2 text-base font-semibold">Consommations mensuelles</h2>
      <div className="mb-6 overflow-x-auto rounded-[var(--radius-card)] border border-line bg-surface">
        <table className="w-full text-sm" data-consommations>
          <thead><tr className="border-b border-line text-left text-xs text-muted"><th className="px-3 py-2">Compteur</th>{months.map((m) => <th key={m} className="px-2 py-2 text-right">{new Date(m + "T12:00:00Z").toLocaleDateString("fr-FR", { month: "short", timeZone: "UTC" })}</th>)}<th className="px-3 py-2 text-right">12 mois</th><th className="px-3 py-2 text-right">Coût</th></tr></thead>
          <tbody>
            {ms.map((m) => {
              const vals = months.map((mo) => Number(mm.find((x) => x.meter_id === m.id && x.month === mo)?.consumption ?? 0));
              const tot = vals.reduce((s, v) => s + v, 0), max = Math.max(...vals, 1);
              return (
                <tr key={m.id} className="border-t border-line" data-compteur={m.name}>
                  <td className="px-3 py-2"><div className="font-semibold">{m.name}</div><div className="text-xs text-muted">{KIND[m.kind]} · {m.unit}{m.unit_cost !== null ? ` · ${fcfa(Number(m.unit_cost))} / ${m.unit}` : " · coût non renseigné"}</div></td>
                  {vals.map((v, i) => <td key={i} className="px-2 py-2 text-right tabular-nums"><div className="ml-auto mb-1 h-6 w-3 rounded-sm bg-primary-soft"><div className="w-3 rounded-sm bg-primary" style={{ height: `${Math.round((24 * v) / max)}px`, marginTop: `${24 - Math.round((24 * v) / max)}px` }} /></div>{v ? fmt(v) : ""}</td>)}
                  <td className="px-3 py-2 text-right font-semibold tabular-nums">{fmt(tot)}</td><td className="px-3 py-2 text-right tabular-nums">{m.unit_cost !== null ? fcfa(Math.round(tot * Number(m.unit_cost))) : "—"}</td>
                </tr>);
            })}
          </tbody>
        </table>
      </div>
      {edit && (
        <Card title="Saisir un relevé" className="mb-6">
          <div className="grid gap-3 lg:grid-cols-2">
            {ms.map((m) => {
              const l = (last ?? []).find((r) => r.meter_id === m.id);
              return (
                <form key={m.id} id={`m-${m.id}`} action={addReading.bind(null, m.id)} className="flex flex-wrap items-end gap-2 rounded-lg border border-line p-3" data-form-releve={m.name}>
                  <div className="w-full text-sm font-semibold">{m.name} <span className="font-normal text-muted">— dernier {m.mode === "index" ? "index" : "relevé"} : {l ? `${fmt(Number(l.value))} ${m.unit} le ${dateFr(l.read_on)}` : "aucun"}</span></div>
                  <Field label="Date"><Input type="date" name="read_on" defaultValue={todayISO()} max={todayISO()} /></Field>
                  <Field label={m.mode === "index" ? `Index (${m.unit})` : `Quantité (${m.unit})`}><Input name="value" inputMode="decimal" required className="w-32" /></Field>
                  <Field label="Remarque"><Input name="note" className="w-40" /></Field>
                  <Button variant="secondary">Enregistrer</Button>
                </form>);
            })}
          </div>
        </Card>)}
      <h2 className="mb-2 text-base font-semibold">Coupures de courant (6 mois)</h2>
      {edit && (ongoing ? (
        <form action={endOutage.bind(null, ongoing.id)} className="mb-3 flex flex-wrap items-end gap-2" data-form-fin-coupure>
          <Field label="Observations"><Input name="notes" className="w-80" /></Field><Button>Le courant est revenu</Button>
        </form>) : (
        <form action={startOutage} className="mb-3 flex flex-wrap items-end gap-2" data-form-coupure>
          <Field label="Étendue"><Select name="scope" defaultValue="general"><option value="general">Coupure générale</option><option value="partielle">Coupure partielle</option></Select></Field>
          <Field label="Groupe électrogène"><Select name="generator_started" defaultValue="oui"><option value="oui">A démarré</option><option value="non">N&apos;a pas démarré</option><option value="">Sans objet</option></Select></Field>
          <Field label="Délai de démarrage (s)"><Input name="generator_delay_s" inputMode="numeric" className="w-24" /></Field>
          <Field label="Cause"><Input name="cause" placeholder="Coupure du réseau" /></Field>
          <Button variant="secondary">Signaler une coupure</Button>
        </form>))}
      <Table head={["Début", "Durée", "Étendue", "Groupe électrogène", "Cause", "Observations"]} empty="Aucune coupure enregistrée.">
        {os.map((o) => (
          <tr key={o.id} data-coupure={o.id}><Td>{dateTimeFr(o.started_at)}</Td><Td>{o.ended_at ? `${Math.round(mins(o))} min` : <Badge tone="warn">en cours</Badge>}</Td><Td>{o.scope === "general" ? "Générale" : "Partielle"}</Td>
            <Td>{o.generator_started === null ? "—" : o.generator_started ? `Démarré${o.generator_delay_s !== null ? ` en ${o.generator_delay_s} s` : ""}` : <Badge tone="danger">Non démarré</Badge>}</Td><Td className="text-sm">{o.cause}</Td><Td className="text-sm">{o.notes}</Td></tr>))}
      </Table>
      {edit && (
        <Card title="Nouveau compteur" className="mt-6">
          <form action={addMeter} className="grid gap-3 sm:grid-cols-4" data-form-compteur>
            <Field label="Nom"><Input name="name" required placeholder="Sous-compteur du bloc" /></Field>
            <Field label="Type"><Select name="kind" defaultValue="electricite">{Object.entries(KIND).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
            <Field label="Unité"><Input name="unit" required placeholder="kWh" /></Field>
            <Field label="Relevé"><Select name="mode" defaultValue="index"><option value="index">Index cumulé</option><option value="quantite">Quantité consommée</option></Select></Field>
            <Field label="Coût unitaire (FCFA)" hint="Selon votre facture ou votre contrat"><Input name="unit_cost" inputMode="decimal" /></Field>
            <Field label="Emplacement"><Input name="location" /></Field>
            <div className="flex items-end"><Button variant="secondary">Ajouter</Button></div>
          </form>
        </Card>)}
    </>
  );
}
