import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, Card, Field, Input, Notice, PageHeader, Select, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, fcfa } from "@/lib/format";
import { ACCOUNTING_VIEW } from "@/lib/types";
import { AccountingNav } from "../../nav";
import { disposeAsset, integrateAsset } from "../../immobilisations-actions";

export const metadata = { title: "Immobilisation" };
export const dynamic = "force-dynamic";

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(ACCOUNTING_VIEW);
  const { id } = await params; const sp = await searchParams;
  const supabase = await createClient();
  const [{ data: a }, { data: lines }] = await Promise.all([
    supabase.from("fixed_assets").select("*, dep:departments(name), equipment(id, inventory_number, status)").eq("id", id).maybeSingle(),
    supabase.from("depreciation_lines").select("month, amount, subsidy_release, entry_id").eq("asset_id", id).order("month"),
  ]);
  if (!a) notFound();
  const base = a.cost - a.residual;
  const yearly = base / (a.lifetime_months / 12);
  // plan d'amortissement par exercice (linéaire, prorata temporis la première et la dernière année)
  const start = new Date(a.in_service_on), plan: { year: number; dot: number; cum: number; vnc: number }[] = [];
  let cum = 0;
  for (let y = start.getUTCFullYear(); cum < base && plan.length < 60; y++) {
    const from = y === start.getUTCFullYear() ? start : new Date(Date.UTC(y, 0, 1));
    const days = (Date.UTC(y, 11, 31) - from.getTime()) / 864e5 + 1;
    const yearLen = (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0 ? 366 : 365;
    const dot = Math.min(base - cum, Math.round((yearly * days) / yearLen));
    cum += dot; plan.push({ year: y, dot, cum, vnc: a.cost - cum });
  }
  const booked = a.opening_depreciation + (lines ?? []).reduce((s, l) => s + Number(l.amount), 0);
  const write = ["admin", "comptable"].includes(staff.role);
  const eq = a.equipment as { id: string; inventory_number: string; status: string } | null;
  return (
    <>
      <PageHeader title={`${a.number} · ${a.label}`} subtitle={`${a.account} · ${fcfa(a.cost)} · ${Math.round(a.lifetime_months / 12)} ans · en service le ${dateFr(a.in_service_on)}${(a.dep as { name: string } | null)?.name ? ` · ${(a.dep as { name: string }).name}` : ""}`}
        actions={<><Link className="text-sm text-primary" href="/comptabilite/immobilisations">← Immobilisations</Link>{eq && <Link className="text-sm text-primary" href={`/patrimoine/matieres?equipement=${eq.id}`}>Registre matière</Link>}</>} />
      <AccountingNav current="/comptabilite/immobilisations" />
      {sp.ok && <Notice tone="ok">{sp.ok}</Notice>}
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      <div className="mb-4 flex flex-wrap gap-2" data-statut-immo>
        {a.status !== "en_service" ? <Badge>{a.status === "cede" ? `Cédé le ${dateFr(a.disposed_on)}` : `Mis au rebut le ${dateFr(a.disposed_on)}`}</Badge> : a.integration_entry ? <Badge tone="ok">Au bilan</Badge> : <Badge tone="warn">Hors bilan</Badge>}
        {eq && <Link href={`/maintenance/equipements/${eq.id}`}><Badge tone="info">Équipement {eq.inventory_number}</Badge></Link>}
        {a.subsidy > 0 && <Badge tone="info">Subvention {fcfa(a.subsidy)}</Badge>}
      </div>
      {write && !a.integration_entry && a.status === "en_service" && (
        <Notice tone="warn">Ce bien n&apos;est pas encore au bilan. <form action={integrateAsset.bind(null, id)} className="inline"><Submit variant="secondary" className="py-1">Intégrer au bilan</Submit></form>{a.opening_depreciation > 0 ? ` (avec ${fcfa(a.opening_depreciation)} d'amortissements antérieurs au ${dateFr(a.opening_date)})` : ""}</Notice>
      )}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Plan d'amortissement">
          <Table head={["Exercice", "Dotation", "Cumul", "Valeur nette"]}>
            {plan.map((p) => <tr key={p.year} data-annee={p.year}><Td>{p.year}</Td><Td className="tabular-nums">{fcfa(p.dot)}</Td><Td className="tabular-nums">{fcfa(p.cum)}</Td><Td className="tabular-nums">{fcfa(p.vnc)}</Td></tr>)}
          </Table>
        </Card>
        <Card title="Dotations comptabilisées">
          <p className="mb-2 text-sm">Total : <b data-cumul>{fcfa(booked)}</b>{a.opening_depreciation > 0 ? ` (dont ${fcfa(a.opening_depreciation)} antérieurs)` : ""} · valeur nette {fcfa(a.cost - booked)}</p>
          <Table head={["Mois", "Dotation", "Écriture"]} empty="Aucune dotation.">
            {(lines ?? []).map((l) => <tr key={l.month}><Td>{l.month.slice(0, 7)}</Td><Td className="tabular-nums">{fcfa(l.amount)}</Td><Td><Link className="text-primary" href={`/comptabilite/ecritures/${l.entry_id}`}>Voir</Link></Td></tr>)}
          </Table>
          {write && a.status === "en_service" && a.integration_entry && (
            <form action={disposeAsset.bind(null, id)} className="mt-6 grid gap-2 border-t border-line pt-4" data-sortie>
              <p className="text-sm font-semibold">Sortie de l&apos;actif</p>
              <div className="grid grid-cols-2 gap-2">
                <Field label="Nature"><Select name="kind" defaultValue="rebut"><option value="rebut">Mise au rebut</option><option value="cede">Cession</option></Select></Field>
                <Field label="Date"><Input name="date" type="date" defaultValue={new Date().toISOString().slice(0, 10)} required /></Field>
                <Field label="Prix de cession"><Input name="price" type="number" min={0} defaultValue={0} /></Field>
                <Field label="Encaissé sur"><Select name="treasury" defaultValue=""><option value="">À recevoir (414)</option><option value="521">Banque</option><option value="571">Caisse</option></Select></Field>
              </div>
              <Submit variant="secondary">Comptabiliser la sortie</Submit>
            </form>
          )}
        </Card>
      </div>
    </>
  );
}
