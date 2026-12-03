import Link from "next/link";
import { Badge, Card, Field, Input, Notice, PageHeader, Table } from "@/components/ui";
import { Submit } from "@/components/submit";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, fullName } from "@/lib/format";
import { LAB_CATEGORY } from "@/lib/tariffs";
import { addReagentLot, setReagentStatus } from "./actions";

type L = { id: string; name: string; manufacturer: string | null; lot_number: string; expiry: string; stability_days: number | null; opened_at: string | null; quantity: number; test_ids: string[]; status: string };
const STATUS: Record<string, { label: string; tone: "ok" | "info" | "neutral" | "warn" }> = {
  en_service: { label: "en service", tone: "ok" }, en_stock: { label: "en stock", tone: "info" }, epuise: { label: "épuisé", tone: "neutral" }, retire: { label: "retiré", tone: "neutral" },
};
/** péremption effective : date du fabricant ou fin de stabilité après ouverture, la plus proche */
const effective = (l: L) => {
  const open = l.opened_at && l.stability_days ? new Date(+new Date(l.opened_at) + l.stability_days * 86_400_000).toISOString().slice(0, 10) : null;
  return open && open < l.expiry ? { date: open, why: "stabilité après ouverture" } : { date: l.expiry, why: "péremption fabricant" };
};

/**
 * Lots de réactifs (ISO 15189) : stock, mise en service, péremption effective, alertes ; chaque résultat validé
 * techniquement garde les lots en service à ce moment, d'où la traçabilité inverse en cas de rappel.
 */
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requireRole(["admin", "labo"]);
  const sp = await searchParams;
  const supabase = await createClient();
  const today = new Date().toISOString().slice(0, 10), soon = new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10);
  const [{ data: lots }, { data: tests }] = await Promise.all([
    supabase.from("lab_reagent_lots").select("id, name, manufacturer, lot_number, expiry, stability_days, opened_at, quantity, test_ids, status").order("status").order("expiry"),
    supabase.from("lab_tests").select("id, name, category").eq("active", true).order("name"),
  ]);
  const all = (lots ?? []) as L[];
  const tn = new Map((tests ?? []).map((t) => [t.id as string, t.name as string]));
  const active = all.filter((l) => l.status === "en_service" || l.status === "en_stock");
  const expiredInService = all.filter((l) => l.status === "en_service" && effective(l).date < today);
  const soonList = active.filter((l) => effective(l).date >= today && effective(l).date <= soon);
  const traced = sp.lot ? all.find((l) => l.id === sp.lot) : null;
  const { data: used } = traced ? await supabase.from("lab_result_values")
    .select("order_id, parameter, value_text, value_num, unit, tech_at, test:lab_tests(name), order:lab_orders(patient:patients(first_name, last_name, file_number))")
    .contains("reagent_lot_ids", [traced.id]).order("tech_at", { ascending: false }).limit(500) : { data: [] };
  const U = (used ?? []) as unknown as { order_id: string; parameter: string; value_text: string | null; value_num: number | null; unit: string | null; tech_at: string;
    test: { name: string } | null; order: { patient: { first_name: string; last_name: string; file_number: string } | null } | null }[];
  const cats = new Map<string, { id: string; name: string }[]>();
  for (const t of (tests ?? []) as { id: string; name: string; category: string | null }[]) { const k = LAB_CATEGORY[t.category ?? "autre"] ?? "Autres"; cats.set(k, [...(cats.get(k) ?? []), t]); }
  return (
    <>
      <PageHeader title="Lots de réactifs" subtitle={`${all.filter((l) => l.status === "en_service").length} en service · ${all.filter((l) => l.status === "en_stock").length} en stock`} />
      {sp.ok && <Notice tone="ok">{({ ajoute: "Lot enregistré en stock.", en_service: "Lot mis en service.", epuise: "Lot marqué épuisé.", retire: "Lot retiré." } as Record<string, string>)[sp.ok] ?? "Enregistré."}</Notice>}
      {sp.erreur && <Notice tone="danger"><span data-erreur>{sp.erreur}</span></Notice>}
      {expiredInService.length > 0 && <Notice tone="danger"><span data-reagent-expired>Réactif périmé en service : {expiredInService.map((l) => `${l.name} lot ${l.lot_number}`).join(", ")}. Les validations techniques des analyses concernées sont bloquées tant qu&apos;il n&apos;est pas retiré.</span></Notice>}
      {soonList.length > 0 && <Notice tone="warn">Péremption dans moins de 30 jours : {soonList.map((l) => `${l.name} lot ${l.lot_number} (${dateFr(effective(l).date)})`).join(", ")}.</Notice>}
      {traced && (
        <Card title={`Traçabilité · ${traced.name} lot ${traced.lot_number} · ${U.length} résultat(s)`}>
          <div data-traceability>
            <Table head={["Validé le", "Patient", "Analyse", "Paramètre", "Valeur"]} empty="Aucun résultat validé avec ce lot.">
              {U.map((u, i) => <tr key={i}><td>{dateFr(u.tech_at)}</td><td>{u.order?.patient ? <Link href={`/labo/${u.order_id}`}>{fullName(u.order.patient)} · {u.order.patient.file_number}</Link> : "—"}</td>
                <td>{u.test?.name}</td><td>{u.parameter}</td><td data-num>{u.value_num ?? u.value_text}{u.unit ? ` ${u.unit}` : ""}</td></tr>)}
            </Table>
          </div>
          <p className="mt-2 text-sm"><Link className="text-primary" href="/labo/reactifs">Fermer la traçabilité</Link></p>
        </Card>)}
      <Card title="Lots">
        <Table head={["Réactif", "Lot", "Analyses servies", "Péremption effective", "Quantité", "Statut", ""]} empty="Aucun lot de réactif enregistré.">
          {all.map((l) => {
            const e = effective(l); const exp = e.date < today;
            return (
              <tr key={l.id} data-reagent={`${l.name} ${l.lot_number}`}>
                <td className="font-medium">{l.name}{l.manufacturer && <span className="block text-xs text-muted">{l.manufacturer}</span>}</td>
                <td className="font-mono">{l.lot_number}</td>
                <td className="text-sm">{l.test_ids.map((t) => tn.get(t)).filter(Boolean).join(", ")}</td>
                <td>{dateFr(e.date)}{e.why !== "péremption fabricant" && <span className="block text-xs text-muted">{e.why}</span>}{exp && <> <Badge tone="danger">périmé</Badge></>}</td>
                <td data-num>{l.quantity}</td>
                <td><Badge tone={STATUS[l.status]?.tone}>{STATUS[l.status]?.label}</Badge></td>
                <td><div className="flex flex-wrap gap-1">
                  {l.status === "en_stock" && <form action={setReagentStatus.bind(null, l.id, "en_service")}><Submit variant="secondary" pendingText="…">Mettre en service</Submit></form>}
                  {l.status === "en_service" && <form action={setReagentStatus.bind(null, l.id, "epuise")}><Submit variant="ghost" pendingText="…">Épuisé</Submit></form>}
                  {(l.status === "en_service" || l.status === "en_stock") && <form action={setReagentStatus.bind(null, l.id, "retire")}><Submit variant="ghost" pendingText="…">Retirer</Submit></form>}
                  <Link className="px-2 py-1 text-sm text-primary" href={`/labo/reactifs?lot=${l.id}`}>Traçabilité</Link>
                </div></td>
              </tr>);
          })}
        </Table>
      </Card>
      <Card title="Réception d'un lot">
        <form action={addReagentLot} className="flex flex-col gap-3" data-reagent-form>
          <div className="grid gap-3 md:grid-cols-3">
            <Field label="Réactif"><Input name="name" required /></Field>
            <Field label="Fabricant"><Input name="manufacturer" /></Field>
            <Field label="Numéro de lot"><Input name="lot_number" required /></Field>
            <Field label="Péremption (fabricant)"><Input type="date" name="expiry" required min={today} /></Field>
            <Field label="Stabilité après ouverture (jours)" hint="Facultatif, selon la notice"><Input type="number" name="stability_days" min={1} max={730} /></Field>
            <Field label="Quantité (tests ou flacons)"><Input type="number" name="quantity" min={0} defaultValue={0} /></Field>
          </div>
          <fieldset><legend className="text-sm font-semibold">Analyses servies par ce réactif</legend>
            <div className="mt-1 grid gap-x-4 sm:grid-cols-2 lg:grid-cols-3">{[...cats].map(([c, list]) => (
              <div key={c} className="mb-2"><p className="text-xs font-semibold text-muted">{c}</p>
                {list.map((t) => <label key={t.id} className="flex items-center gap-2 text-sm"><input type="checkbox" name="test_id" value={t.id} data-reagent-test={t.name} />{t.name}</label>)}</div>))}</div>
          </fieldset>
          <div><Submit>Enregistrer en stock</Submit></div>
        </form>
      </Card>
    </>
  );
}
