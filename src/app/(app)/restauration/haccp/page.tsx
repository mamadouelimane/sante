import Link from "next/link";
import { Badge, Button, Card, Field, Input, Notice, PageHeader, Select, Stat, Table, Td } from "@/components/ui";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, dateTimeFr, todayISO } from "@/lib/format";
import { MEALS } from "@/lib/logistics";
import { addPoint, addReading, addReception, addSample, discardSample, saveKitchenSettings } from "../haccp-actions";

export const metadata = { title: "Cuisine : plan HACCP" };
const KIND: Record<string, string> = { chambre_froide: "Chambre froide", congelateur: "Congélateur", cuisson: "Cuisson", maintien_chaud: "Maintien au chaud", refroidissement: "Refroidissement", reception: "Réception", autre: "Autre" };
const OK: Record<string, string> = { releve: "Relevé enregistré.", point: "Point de contrôle ajouté.", reception: "Réception enregistrée.", temoin: "Plat témoin enregistré.", elimine: "Plat témoin éliminé.", parametres: "Paramètres enregistrés." };
const lim = (p: { min_c: number | null; max_c: number | null }) => [p.min_c !== null ? `≥ ${p.min_c} °C` : null, p.max_c !== null ? `≤ ${p.max_c} °C` : null].filter(Boolean).join(" et ");

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "technique", "achats", "direction", "qualite", "infirmier", "medecin"]);
  const sp = await searchParams;
  const supabase = await createClient();
  const since = new Date(Date.now() - 30 * 864e5).toISOString();
  const [{ data: pts }, { data: rds }, { data: recs }, { data: smp }, { data: ks }] = await Promise.all([
    supabase.from("haccp_points").select("id, name, kind, min_c, max_c").eq("active", true).order("kind").order("name"),
    supabase.from("haccp_readings").select("id, point_id, at, value_c, compliant, corrective_action").gte("at", since).order("at", { ascending: false }),
    supabase.from("food_receptions").select("*").gte("received_at", since).order("received_at", { ascending: false }),
    supabase.from("food_samples").select("id, meal_date, meal, dish, keep_until, discarded_at").is("discarded_at", null).order("meal_date", { ascending: false }),
    supabase.from("kitchen_settings").select("*").maybeSingle(),
  ]);
  const ps = (pts ?? []) as { id: string; name: string; kind: string; min_c: number | null; max_c: number | null }[];
  const rs = (rds ?? []) as { id: string; point_id: string; at: string; value_c: number; compliant: boolean; corrective_action: string | null }[];
  const today = todayISO();
  const w = can(staff, ["admin", "technique", "achats"]);
  const [suppliers, orders] = w ? await Promise.all([
    supabase.from("suppliers").select("id, name").eq("clinic_id", staff.clinic_id).order("name"),
    supabase.from("purchase_orders").select("id, number, supplier_id").eq("clinic_id", staff.clinic_id)
      .in("status", ["approuve", "envoye", "partiel", "recu"]).order("order_date", { ascending: false }).limit(100),
  ]) : [{ data: [], error: null }, { data: [], error: null }];
  const supplierReview = new Map<string, { name: string; total: number; refused: number; unmatched: number }>();
  for (const receipt of recs ?? []) {
    const key = receipt.supplier_id ?? receipt.supplier;
    const row = supplierReview.get(key) ?? { name: receipt.supplier, total: 0, refused: 0, unmatched: 0 };
    row.total++;
    if (!receipt.accepted) row.refused++;
    if (!receipt.order_id) row.unmatched++;
    supplierReview.set(key, row);
  }
  const samples = (smp ?? []) as { id: string; meal_date: string; meal: string; dish: string; keep_until: string }[];
  return (
    <>
      <PageHeader title="Cuisine : plan HACCP" subtitle="Températures aux points critiques, réception des marchandises, plats témoins — 30 derniers jours"
        actions={<><Link className="text-sm font-semibold text-primary" href="/restauration/menus">Menus</Link><Link className="text-sm font-semibold text-primary" href="/restauration/cuisine">Commande de la cuisine</Link><Link className="text-sm text-primary" href="/restauration">← Restauration</Link></>} />
      {sp.ok && <Notice tone="ok">{OK[sp.ok]}</Notice>}
      {sp.erreur && <Notice tone="danger"><span data-erreur>{sp.erreur}</span></Notice>}
      <div className="mb-6 grid gap-4 sm:grid-cols-4" data-haccp-stats>
        <Stat label="Relevés hors limites (30 j)" value={`${rs.filter((r) => !r.compliant).length} / ${rs.length}`} />
        <Stat label="Points relevés aujourd'hui" value={`${ps.filter((p) => rs.some((r) => r.point_id === p.id && r.at.slice(0, 10) === today)).length} / ${ps.length}`} />
        <Stat label="Livraisons refusées (30 j)" value={String((recs ?? []).filter((r) => !r.accepted).length)} />
        <Stat label="Plats témoins conservés" value={String(samples.length)} hint={samples.some((x) => x.keep_until < today) ? `${samples.filter((x) => x.keep_until < today).length} à éliminer` : undefined} />
      </div>
      <h2 className="mb-2 text-base font-semibold">Points de contrôle des températures</h2>
      <div className="mb-6 grid gap-3 lg:grid-cols-2">
        {ps.map((p) => {
          const mine = rs.filter((r) => r.point_id === p.id), last = mine[0];
          return (
            <div key={p.id} className="rounded-[var(--radius-card)] border border-line bg-surface p-3 text-sm" data-point-haccp={p.name}>
              <div className="flex justify-between"><b>{p.name}</b><span className="text-xs text-muted">{KIND[p.kind]} · {lim(p)}</span></div>
              <div className="mt-1 text-xs">Dernier relevé : {last ? <>{dateTimeFr(last.at)} — <Badge tone={last.compliant ? "ok" : "danger"}>{last.value_c} °C</Badge></> : "aucun"} · hors limites sur 30 j : {mine.filter((r) => !r.compliant).length}</div>
              {mine.filter((r) => !r.compliant).slice(0, 2).map((r) => <div key={r.id} className="mt-1 text-xs text-danger">{dateFr(r.at)} : {r.value_c} °C — {r.corrective_action}</div>)}
              {w && <form action={addReading.bind(null, p.id)} className="mt-2 flex flex-wrap gap-2"><Input name="value_c" inputMode="decimal" placeholder="°C" className="w-20" required aria-label="Température" /><Input name="corrective_action" placeholder="Action corrective (si hors limites)" className="w-72" /><Button variant="secondary">Relever</Button></form>}
            </div>);
        })}
      </div>
      <div className="grid gap-6 xl:grid-cols-2">
        <Card title="Réception des marchandises">
          {(suppliers.error || orders.error) && <Notice tone="danger">Référentiel achats indisponible.</Notice>}
          {w && (
            <form action={addReception} className="mb-3 grid gap-2 sm:grid-cols-3" data-form-reception-marchandise>
              <Field label="Fournisseur référencé"><Select name="supplier_id" required><option value="">Choisir un fournisseur</option>
                {(suppliers.data ?? []).map((supplier) => <option key={supplier.id} value={supplier.id}>{supplier.name}</option>)}
              </Select></Field>
              <Field label="Commande d’achat"><Select name="order_id"><option value="">Sans commande</option>
                {(orders.data ?? []).map((order) => <option key={order.id} value={order.id}>{order.number ?? order.id} · {suppliers.data?.find((supplier) => supplier.id === order.supplier_id)?.name}</option>)}
              </Select></Field>
              <Field label="Référence du bon de livraison"><Input name="delivery_reference" required /></Field>
              <Field label="Quantité reçue"><Input name="quantity" type="number" min="0.001" step="0.001" required /></Field>
              <Field label="Unité"><Select name="unit"><option value="kg">kg</option><option value="l">L</option><option value="unite">Unité</option><option value="colis">Colis</option></Select></Field>
              <Field label="Motif si réception sans commande"><Input name="exception_reason" /></Field><Field label="Produit"><Input name="product" required /></Field><Field label="Lot"><Input name="lot" /></Field>
              <Field label="À consommer jusqu'au"><Input name="use_by" type="date" /></Field><Field label="Température (°C)"><Input name="temperature_c" inputMode="decimal" /></Field>
              <Field label="Décision"><Select name="accepted" defaultValue="oui"><option value="oui">Acceptée</option><option value="non">Refusée</option></Select></Field>
              <Field label="Motif du refus" className="sm:col-span-2"><Input name="refusal_reason" /></Field><div className="flex items-end"><Button variant="secondary">Enregistrer</Button></div>
            </form>)}
          <Table head={["Date", "Fournisseur", "Produit", "Lot / DLC", "T°", "Décision"]} empty="Aucune réception.">
            {((recs ?? []) as { id: string; received_at: string; supplier: string; supplier_id: string | null; order_id: string | null; delivery_reference: string | null; quantity: number | null; unit: string | null; exception_reason: string | null; product: string; lot: string | null; use_by: string | null; temperature_c: number | null; accepted: boolean; refusal_reason: string | null }[]).map((r) => (
              <tr key={r.id} data-reception-marchandise={r.product}><Td>{dateFr(r.received_at)}</Td><Td className="text-sm">{r.supplier}</Td><Td>{r.product}{r.quantity !== null && <div className="text-xs">{r.quantity} {r.unit}</div>}
                {r.delivery_reference && <div className="text-xs">Bon {r.delivery_reference}</div>}
                {r.order_id ? <div className="text-xs">Commande {orders.data?.find((order) => order.id === r.order_id)?.number ?? r.order_id}</div> :
                  r.supplier_id && <div className="text-xs text-warning">Sans commande · {r.exception_reason}</div>}</Td><Td className="text-sm">{r.lot}{r.use_by ? ` · ${dateFr(r.use_by)}` : ""}</Td><Td>{r.temperature_c !== null ? `${r.temperature_c} °C` : ""}</Td>
                <Td>{r.accepted ? <Badge tone="ok">Acceptée</Badge> : <><Badge tone="danger">Refusée</Badge> <span className="text-xs">{r.refusal_reason}</span></>}</Td></tr>))}
          </Table>
        </Card>
        <Card title="Suivi des fournisseurs · 30 jours">
          <Table head={["Fournisseur", "Lignes reçues", "Refusées", "Sans commande liée"]} empty="Aucune réception.">
            {[...supplierReview.entries()].sort(([, a], [, b]) => b.unmatched - a.unmatched || b.refused - a.refused).map(([key, row]) => (
              <tr key={key}><Td>{row.name}</Td><Td>{row.total}</Td><Td>{row.refused}</Td><Td>{row.unmatched}</Td></tr>
            ))}
          </Table>
        </Card>
        <Card title="Plats témoins">
          {w && (
            <form action={addSample} className="mb-3 flex flex-wrap items-end gap-2" data-form-temoin>
              <Field label="Repas"><Select name="meal" defaultValue="dejeuner">{Object.entries(MEALS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
              <Field label="Plat"><Input name="dish" required /></Field><Button variant="secondary">Prélever</Button>
            </form>)}
          <Table head={["Repas", "Plat", "À conserver jusqu'au", ""]} empty="Aucun plat témoin conservé.">
            {samples.map((x) => <tr key={x.id} data-temoin={x.dish}><Td>{dateFr(x.meal_date)} · {MEALS[x.meal]}</Td><Td>{x.dish}</Td><Td>{x.keep_until < today ? <Badge tone="warn">{dateFr(x.keep_until)} (dépassé)</Badge> : dateFr(x.keep_until)}</Td>
              <Td>{w && <form action={discardSample.bind(null, x.id)}><button className="text-xs text-primary underline">Éliminer</button></form>}</Td></tr>)}
          </Table>
        </Card>
      </div>
      {w && (
        <Card title="Paramètres de la cuisine" className="mt-6">
          <form action={saveKitchenSettings} className="mb-4 flex flex-wrap items-end gap-2" data-form-parametres-cuisine>
            <Field label="Conservation des plats témoins (jours)"><Input name="sample_retention_days" inputMode="numeric" defaultValue={ks?.sample_retention_days ?? ""} className="w-24" /></Field>
            <Field label="Cycle des menus (semaines)"><Input name="menu_cycle_weeks" inputMode="numeric" defaultValue={ks?.menu_cycle_weeks ?? 4} className="w-24" /></Field>
            <Button variant="secondary">Enregistrer</Button>
          </form>
          <form action={addPoint} className="grid gap-2 sm:grid-cols-5" data-form-point>
            <Field label="Nouveau point de contrôle"><Input name="name" required /></Field>
            <Field label="Type"><Select name="kind" defaultValue="chambre_froide">{Object.entries(KIND).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
            <Field label="Minimum (°C)"><Input name="min_c" inputMode="decimal" /></Field><Field label="Maximum (°C)"><Input name="max_c" inputMode="decimal" /></Field>
            <div className="flex items-end"><Button variant="secondary">Ajouter</Button></div>
          </form>
          <p className="mt-2 text-xs text-muted">Limites et durées fixées par l&apos;établissement selon son plan de maîtrise sanitaire et la réglementation applicable.</p>
        </Card>)}
    </>
  );
}
