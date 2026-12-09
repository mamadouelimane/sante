import Link from "next/link";
import { Badge, Button, Card, Field, Input, Notice, PageHeader, Select, Stat, Table, Td } from "@/components/ui";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateTimeFr, fcfa, todayISO } from "@/lib/format";
import { collectLinen, moveLinen, recordCycle, saveLaundrySettings, addLinenItem } from "./actions";

export const metadata = { title: "Blanchisserie et lingerie" };
const CAT: Record<string, string> = { normal: "Linge hôtelier", souille: "Linge souillé", infectieux: "Linge infectieux" };
const ICAT: Record<string, string> = { literie: "Literie", tenue_patient: "Tenue de patient", tenue_personnel: "Tenue du personnel", bloc: "Bloc opératoire", autre: "Autre" };
const OK: Record<string, string> = { collecte: "Collecte enregistrée.", livraison: "Livraison enregistrée.", rebut: "Rebut enregistré.", achat: "Entrée de linge neuf enregistrée.", cycle: "Cycle de lavage enregistré.", parametres: "Exigences enregistrées.", article: "Article ajouté." };
const fmt = (v: number) => (Math.round(v * 10) / 10).toLocaleString("fr-FR");

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "technique", "achats", "direction", "qualite", "infirmier"]);
  const sp = await searchParams;
  const supabase = await createClient();
  const since = new Date(Date.now() - 30 * 864e5);
  const [{ data: items }, { data: deps }, { data: mv }, { data: cycles }, { data: s }, { data: pd }, { data: alloc }] = await Promise.all([
    supabase.from("linen_items").select("id, name, category, unit_weight_g, unit_cost").eq("active", true).order("category").order("name"),
    supabase.from("departments").select("id, code, name").eq("active", true).order("sort").order("name"),
    supabase.from("linen_movements").select("id, kind, department_id, item_id, quantity, bags, weight_kg, category, reason, at, department:departments(name), item:linen_items(name)").gte("at", since.toISOString()).order("at", { ascending: false }).limit(3000),
    supabase.from("wash_cycles").select("id, machine, program, category, load_kg, temperature_c, duration_min, compliant, started_at").gte("started_at", since.toISOString()).order("started_at", { ascending: false }),
    supabase.from("laundry_settings").select("*").maybeSingle(),
    supabase.rpc("patient_days", { p_from: since.toISOString().slice(0, 10), p_to: todayISO() }),
    supabase.from("linen_allocations").select("department_id, item_id, par_level, department:departments(name), item:linen_items(name)"),
  ]);
  type Mv = { id: string; kind: string; department_id: string | null; item_id: string | null; quantity: number | null; bags: number | null; weight_kg: number | null; category: string | null; reason: string | null; at: string; department: { name: string } | null; item: { name: string } | null };
  const ms = (mv ?? []) as unknown as Mv[];
  const coll = ms.filter((m) => m.kind === "collecte");
  const kg = coll.reduce((t, m) => t + Number(m.weight_kg), 0);
  const days = Number(pd ?? 0);
  const cs = (cycles ?? []) as { id: string; machine: string; program: string | null; category: string; load_kg: number; temperature_c: number; duration_min: number; compliant: boolean | null; started_at: string }[];
  const lost = ms.filter((m) => m.kind === "rebut").reduce((t, m) => t + Number(m.quantity), 0);
  const delivered = ms.filter((m) => m.kind === "livraison").reduce((t, m) => t + Number(m.quantity), 0);
  const byDept = new Map<string, { name: string; kg: number; inf: number }>();
  for (const m of coll) { const x = byDept.get(m.department_id!) ?? { name: m.department?.name ?? "—", kg: 0, inf: 0 }; x.kg += Number(m.weight_kg); if (m.category === "infectieux") x.inf += Number(m.weight_kg); byDept.set(m.department_id!, x); }
  const pro = can(staff, ["admin", "technique", "achats"]);
  const deptSel = <Select name="department_id" required defaultValue=""><option value="">Choisir…</option>{(deps ?? []).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</Select>;
  const itemSel = <Select name="item_id" required defaultValue=""><option value="">Choisir…</option>{(items ?? []).map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}</Select>;
  return (
    <>
      <PageHeader title="Blanchisserie et lingerie" subtitle="Collecte du linge sale par service, livraisons de linge propre, cycles de lavage tracés, dotations, pertes et coûts — 30 derniers jours" actions={can(staff, ["admin","technique","qualite","direction","achats"]) && <Link className="text-sm text-primary" href="/restauration/securite?vue=linge">Suivi des écarts</Link>} />
      {sp.ok && <Notice tone="ok">{OK[sp.ok]}</Notice>}
      {sp.erreur && <Notice tone="danger"><span data-erreur>{sp.erreur}</span></Notice>}
      <div className="mb-6 grid gap-4 sm:grid-cols-3 xl:grid-cols-6" data-linge-stats>
        <Stat label="Linge sale collecté" value={`${fmt(kg)} kg`} hint={`${fmt(kg / 30)} kg par jour`} />
        <Stat label="Par journée d'hospitalisation" value={days ? `${fmt(kg / days)} kg` : "—"} hint={`${fmt(days)} journées`} />
        <Stat label="Dont linge infectieux" value={`${fmt(coll.filter((m) => m.category === "infectieux").reduce((t, m) => t + Number(m.weight_kg), 0))} kg`} />
        <Stat label="Cycles non conformes" value={s && (s.min_temp_c !== null || s.min_duration_min !== null) ? `${cs.filter((c) => c.compliant === false).length} / ${cs.length}` : "exigences à saisir"} />
        <Stat label="Pertes et rebuts" value={`${lost} pièce(s)`} hint={delivered ? `${fmt((100 * lost) / delivered)} % des pièces livrées` : undefined} />
        <Stat label="Coût du traitement" value={s?.cost_per_kg ? fcfa(Math.round(kg * s.cost_per_kg)) : "coût au kg à saisir"} />
      </div>
      <div className="grid gap-6 xl:grid-cols-2">
        <Card title="Collecte du linge sale">
          <form action={collectLinen} className="grid gap-2 sm:grid-cols-4" data-form-collecte>
            <Field label="Service">{deptSel}</Field>
            <Field label="Catégorie"><Select name="category" defaultValue="normal">{Object.entries(CAT).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
            <Field label="Poids (kg)"><Input name="weight_kg" inputMode="decimal" required /></Field>
            <Field label="Sacs"><Input name="bags" inputMode="numeric" /></Field>
            <div><Button>Enregistrer</Button></div>
          </form>
        </Card>
        {pro && (
          <Card title="Livraison, rebut ou entrée de linge neuf">
            <form action={moveLinen} className="grid gap-2 sm:grid-cols-4" data-form-mouvement>
              <Field label="Mouvement"><Select name="kind" defaultValue="livraison"><option value="livraison">Livraison à un service</option><option value="rebut">Rebut (perte, usure)</option><option value="achat">Linge neuf</option></Select></Field>
              <Field label="Article">{itemSel}</Field>
              <Field label="Quantité"><Input name="quantity" inputMode="numeric" required /></Field>
              <Field label="Service (livraison)"><Select name="department_id" defaultValue=""><option value="">—</option>{(deps ?? []).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</Select></Field>
              <Field label="Motif (rebut)" className="sm:col-span-3"><Input name="reason" /></Field>
              <div className="flex items-end"><Button variant="secondary">Enregistrer</Button></div>
            </form>
          </Card>)}
        {pro && (
          <Card title="Cycle de lavage">
            <form action={recordCycle} className="grid gap-2 sm:grid-cols-3" data-form-cycle>
              <Field label="Machine"><Input name="machine" required placeholder="Laveuse-essoreuse 1" /></Field>
              <Field label="Programme"><Input name="program" /></Field>
              <Field label="Linge"><Select name="category" defaultValue="normal">{Object.entries(CAT).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
              <Field label="Charge (kg)"><Input name="load_kg" inputMode="decimal" required /></Field>
              <Field label="Température atteinte (°C)"><Input name="temperature_c" inputMode="decimal" required /></Field>
              <Field label="Durée du plateau (min)"><Input name="duration_min" inputMode="numeric" required /></Field>
              <div><Button variant="secondary">Enregistrer</Button></div>
            </form>
          </Card>)}
        <Card title="Linge collecté par service (30 jours)">
          <Table head={["Service", "Poids", "Dont infectieux"]}>{[...byDept.values()].sort((a, b) => b.kg - a.kg).map((d) => <tr key={d.name} data-linge-service={d.name}><Td>{d.name}</Td><Td>{fmt(d.kg)} kg</Td><Td>{fmt(d.inf)} kg</Td></tr>)}</Table>
        </Card>
      </div>
      <h2 className="mb-2 mt-6 text-base font-semibold">Cycles de lavage</h2>
      <Table head={["Début", "Machine", "Programme", "Linge", "Charge", "Température", "Durée", "Conformité"]} empty="Aucun cycle enregistré.">
        {cs.slice(0, 40).map((c) => <tr key={c.id} data-cycle={c.compliant === false ? "non-conforme" : "ok"}><Td>{dateTimeFr(c.started_at)}</Td><Td>{c.machine}</Td><Td>{c.program}</Td><Td>{CAT[c.category]}</Td><Td>{fmt(Number(c.load_kg))} kg</Td><Td>{fmt(Number(c.temperature_c))} °C</Td><Td>{c.duration_min} min</Td>
          <Td>{c.compliant === null ? <Badge>Exigence non saisie</Badge> : c.compliant ? <Badge tone="ok">Conforme</Badge> : <Badge tone="danger">Non conforme</Badge>}</Td></tr>)}
      </Table>
      <h2 className="mb-2 mt-6 text-base font-semibold">Dotations des services</h2>
      <Table head={["Service", "Article", "Dotation", "Livré (30 j)"]} empty="Aucune dotation définie.">
        {((alloc ?? []) as unknown as { department_id: string; item_id: string; par_level: number; department: { name: string }; item: { name: string } }[]).slice(0, 60).map((a) => <tr key={a.department_id + a.item_id}><Td>{a.department.name}</Td><Td>{a.item.name}</Td><Td>{a.par_level}</Td><Td>{ms.filter((m) => m.kind === "livraison" && m.department_id === a.department_id && m.item_id === a.item_id).reduce((t, m) => t + Number(m.quantity), 0)}</Td></tr>)}
      </Table>
      {can(staff, ["admin", "technique"]) && (
        <Card title="Exigences de l'établissement" className="mt-6">
          <form action={saveLaundrySettings} className="grid gap-2 sm:grid-cols-6" data-form-exigences>
            <Field label="Linge hôtelier : °C min"><Input name="min_temp_c" inputMode="decimal" defaultValue={s?.min_temp_c ?? ""} /></Field>
            <Field label="durée min (min)"><Input name="min_duration_min" inputMode="numeric" defaultValue={s?.min_duration_min ?? ""} /></Field>
            <Field label="Linge infectieux : °C min"><Input name="infectious_min_temp_c" inputMode="decimal" defaultValue={s?.infectious_min_temp_c ?? ""} /></Field>
            <Field label="durée min (min)"><Input name="infectious_min_duration_min" inputMode="numeric" defaultValue={s?.infectious_min_duration_min ?? ""} /></Field>
            <Field label="Coût au kg (FCFA)"><Input name="cost_per_kg" inputMode="numeric" defaultValue={s?.cost_per_kg ?? ""} /></Field>
            <div className="flex items-end"><Button variant="secondary">Enregistrer</Button></div>
          </form>
          <p className="mt-2 text-xs text-muted">Valeurs fixées par l&apos;établissement selon son protocole de désinfection et les recommandations du fabricant des machines ; un cycle en dessous est signalé non conforme.</p>
        </Card>)}
      {can(staff, ["admin", "technique", "achats"]) && (
        <Card title="Nouvel article de linge" className="mt-6">
          <form action={addLinenItem} className="grid gap-2 sm:grid-cols-5" data-form-article>
            <Field label="Article"><Input name="name" required /></Field>
            <Field label="Catégorie"><Select name="category" defaultValue="literie">{Object.entries(ICAT).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
            <Field label="Poids unitaire (g)"><Input name="unit_weight_g" inputMode="numeric" /></Field>
            <Field label="Coût unitaire (FCFA)"><Input name="unit_cost" inputMode="numeric" /></Field>
            <div className="flex items-end"><Button variant="secondary">Ajouter</Button></div>
          </form>
        </Card>)}
    </>
  );
}
