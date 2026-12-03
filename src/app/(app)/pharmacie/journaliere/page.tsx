import { Badge, Card, Field, Input, Notice, PageHeader, Select, Table } from "@/components/ui";
import { Submit } from "@/components/submit";
import { PrintButton } from "@/components/print-button";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, fullName } from "@/lib/format";
import { dailyNeed, pickLots, type Lot } from "@/lib/daily-dispensing";
import { deliverDay, returnItem } from "./actions";

type Item = { id: string; dose: string | null; frequency: string | null; duration_days: number | null; quantity: number; dispensed: number; drug_id: string;
  drug: { dci: string; form: string | null; strength: string | null; unit: string | null; narcotic: boolean | null } | null;
  prescription: { id: string; number: string | null; status: string; created_at: string; admission_id: string } };
type Adm = { id: string; bed: { room: string | null; number: string | null } | null; patient: { id: string; first_name: string; last_name: string; file_number: string } | null };

const fmt = (n: number) => n.toLocaleString("fr-FR", { maximumFractionDigits: 1 });

/**
 * Dispensation journalière par service : pour chaque patient hospitalisé de l'unité, le besoin du jour de chaque ligne
 * (prises × unités par prise, plafonné au reste à délivrer), le plan de cueillette par lot (péremption la plus proche
 * d'abord) et les piluliers par heure de prise. La journée se délivre en une fois ; les retours remettent en stock.
 */
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requireRole(["admin", "pharmacie"]);
  const sp = await searchParams;
  const supabase = await createClient();
  const day = /^\d{4}-\d{2}-\d{2}$/.test(sp.jour ?? "") ? sp.jour : new Date().toISOString().slice(0, 10);
  const { data: wards } = await supabase.from("wards").select("id, name").eq("active", true).order("name");
  const ward = (wards ?? []).find((w) => w.id === sp.unite);
  const header = <PageHeader title="Dispensation journalière" subtitle="Par unité de soins : plan de cueillette, piluliers et délivrance de la journée en une fois" actions={ward ? <PrintButton label="Imprimer le plan" /> : undefined} />;
  const picker = (
    <form className="flex flex-wrap items-end gap-3 print:hidden" data-dispensing-filter>
      <Field label="Unité de soins"><Select name="unite" defaultValue={ward?.id ?? ""} required><option value="" disabled>Choisir…</option>{(wards ?? []).map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}</Select></Field>
      <Field label="Journée"><Input type="date" name="jour" defaultValue={day} /></Field>
      <button className="rounded-lg border border-line-strong px-3 py-2 text-sm font-semibold">Afficher</button>
    </form>
  );
  if (!ward) return <>{header}{picker}<Notice tone="info">Choisissez une unité pour préparer sa journée.</Notice></>;

  const [{ data: adms }, { data: done }] = await Promise.all([
    supabase.from("admissions").select("id, bed:beds(room, number), patient:patients(id, first_name, last_name, file_number)").eq("ward_id", ward.id).eq("status", "en_cours"),
    supabase.from("daily_dispensations").select("dispensed_at, lines, by:profiles(full_name)").eq("ward_id", ward.id).eq("day", day).maybeSingle(),
  ]);
  const admissions = (adms ?? []) as unknown as Adm[];
  const admIds = admissions.map((a) => a.id);
  const { data: rawItems } = admIds.length ? await supabase.from("prescription_items")
    .select("id, dose, frequency, duration_days, quantity, dispensed, drug_id, drug:drugs(dci, form, strength, unit, narcotic), prescription:prescriptions!inner(id, number, status, created_at, admission_id)")
    .in("prescription.admission_id", admIds).in("prescription.status", ["a_dispenser", "partielle", "dispensee"]) : { data: [] };
  // lignes actives ce jour-là (prescrites au plus tard ce jour, durée non écoulée)
  const items = ((rawItems ?? []) as unknown as Item[]).filter((i) => {
    const start = i.prescription.created_at.slice(0, 10);
    const end = i.duration_days ? new Date(+new Date(start) + i.duration_days * 86_400_000).toISOString().slice(0, 10) : "9999-12-31";
    return start <= day && day < end;
  });
  const drugIds = [...new Set(items.map((i) => i.drug_id))];
  const { data: lotRows } = drugIds.length ? await supabase.from("stock_lots").select("id, drug_id, lot_number, expiry, quantity").in("drug_id", drugIds).gt("quantity", 0).gt("expiry", day) : { data: [] };
  const lotsBy = new Map<string, Lot[]>();
  for (const l of (lotRows ?? []) as (Lot & { drug_id: string })[]) lotsBy.set(l.drug_id, [...(lotsBy.get(l.drug_id) ?? []), l]);

  const lines = items.map((i) => {
    const n = dailyNeed(i.frequency, i.dose);
    const left = Math.max(0, i.quantity - i.dispensed);
    return { ...i, ...n, left, give: Math.min(n.need, left) };
  });
  const byAdm = new Map<string, typeof lines>();
  for (const l of lines) byAdm.set(l.prescription.admission_id, [...(byAdm.get(l.prescription.admission_id) ?? []), l]);
  // plan de cueillette : total par médicament, lots à prélever
  const totals = new Map<string, { label: string; unit: string; qty: number }>();
  for (const l of lines) if (l.give > 0 && l.drug) {
    const t = totals.get(l.drug_id) ?? { label: `${l.drug.dci} ${l.drug.strength ?? ""} ${l.drug.form ?? ""}`.trim(), unit: l.drug.unit ?? "", qty: 0 };
    t.qty += l.give; totals.set(l.drug_id, t);
  }
  const picking = [...totals].map(([drug, t]) => ({ drug, ...t, ...pickLots(lotsBy.get(drug) ?? [], t.qty) })).sort((a, b) => a.label.localeCompare(b.label));
  const short = picking.filter((p) => p.missing > 0);
  const returnable = lines.filter((l) => l.dispensed > 0);
  const D = done as unknown as { dispensed_at: string; lines: unknown[]; by: { full_name: string } | null } | null;
  const name = (a: Adm) => a.patient ? `${fullName(a.patient)} · ${a.patient.file_number}` : "Patient";

  return (
    <>
      {header}{picker}
      <h2 className="hidden text-lg font-semibold print:block">{ward.name} · journée du {dateFr(day)}</h2>
      {sp.erreur && <Notice tone="danger"><span data-erreur>{sp.erreur}</span></Notice>}
      {sp.ok && <Notice tone="ok">Journée délivrée : {sp.ok} ligne(s), stock mis à jour.</Notice>}
      {sp.retour && <Notice tone="ok">Retour enregistré : médicament remis en stock dans son lot d&apos;origine.</Notice>}
      {D && <Notice tone="info"><span data-deja-delivree>Journée déjà délivrée le {dateFr(D.dispensed_at)}{D.by ? ` par ${D.by.full_name}` : ""} ({D.lines.length} ligne(s)). Les quantités ci-dessous tiennent compte de ce qui a été délivré.</span></Notice>}
      {!admissions.length ? <Notice tone="info">Aucun patient hospitalisé dans cette unité.</Notice> : !lines.length ? <Notice tone="info">Aucun traitement actif ce jour-là pour les patients de l&apos;unité.</Notice> : (
        <>
          <Card title={`Plan de cueillette · ${picking.length} médicament(s)`}>
            {short.length > 0 && <Notice tone="warn">Stock insuffisant pour {short.map((s) => s.label).join(", ")} : la délivrance de la journée sera refusée tant que les quantités ne sont pas ajustées.</Notice>}
            <div data-picking>
              <Table head={["Médicament", "Total", "Lots à prélever (péremption la plus proche d'abord)"]} empty="Rien à prélever.">
                {picking.map((p) => (
                  <tr key={p.drug} data-pick={p.label}>
                    <td className="font-medium">{p.label}</td><td data-num>{fmt(p.qty)} {p.unit}</td>
                    <td>{p.picks.map((x) => <span key={x.lot.id} className="mr-3 whitespace-nowrap">lot {x.lot.lot_number} · exp. {dateFr(x.lot.expiry)} · <b>{x.qty}</b></span>)}
                      {p.missing > 0 && <Badge tone="danger">manque {p.missing}</Badge>}</td>
                  </tr>))}
              </Table>
            </div>
          </Card>
          <form action={deliverDay} className="flex flex-col gap-4">
            <input type="hidden" name="ward_id" value={ward.id} /><input type="hidden" name="day" value={day} />
            {admissions.filter((a) => byAdm.has(a.id)).map((a) => (
              <Card key={a.id} title={`Pilulier · ${name(a)}${a.bed ? ` · lit ${[a.bed.room, a.bed.number].filter(Boolean).join("-")}` : ""}`}>
                <div data-pilulier={a.patient?.file_number}>
                  <Table head={["Médicament", "Posologie", "Prises du jour", "Reste à délivrer", "À délivrer"]}>
                    {byAdm.get(a.id)!.map((l) => (
                      <tr key={l.id} data-line={l.drug?.dci}>
                        <td className="font-medium">{l.drug?.dci} {l.drug?.strength}{l.drug?.narcotic && <> <Badge tone="danger">stupéfiant</Badge></>}</td>
                        <td>{[l.dose, l.frequency].filter(Boolean).join(" · ")}</td>
                        <td>{l.onDemand ? <span className="text-muted">à la demande</span> : l.slots.map((h) => <span key={h} className="mr-2 whitespace-nowrap">{String(h).padStart(2, "0")} h : {fmt(l.perSlot)}</span>)}</td>
                        <td data-num>{l.left}</td>
                        <td><label className="sr-only" htmlFor={`q-${l.id}`}>Quantité à délivrer</label>
                          <Input id={`q-${l.id}`} type="number" name={`qty_${l.id}`} min={0} max={l.left} defaultValue={l.give} className="w-20 print:hidden" disabled={!!D} />
                          <span className="hidden print:inline">{l.give}</span></td>
                      </tr>))}
                  </Table>
                </div>
              </Card>))}
            {!D && <div className="print:hidden"><Submit pendingText="Délivrance…" disabled={short.length > 0}>Délivrer la journée</Submit>
              <p className="mt-1 text-xs text-muted">Une seule opération : si une ligne est refusée (stock, analyse pharmaceutique requise…), rien n&apos;est délivré.</p></div>}
          </form>
          <section id="retours" className="print:hidden">
            <Card title="Retours du service">
              {!returnable.length ? <p className="text-sm text-muted">Aucun médicament délivré à retourner pour ces patients.</p> : (
                <form action={returnItem} className="grid gap-3 md:grid-cols-[2fr_6rem_2fr_auto] md:items-end" data-retour-form>
                  <input type="hidden" name="ward_id" value={ward.id} /><input type="hidden" name="day" value={day} />
                  <Field label="Médicament non administré"><Select name="item_id" required>{returnable.map((l) => {
                    const a = admissions.find((x) => x.id === l.prescription.admission_id);
                    return <option key={l.id} value={l.id}>{l.drug?.dci} {l.drug?.strength} — {a ? name(a) : ""} (délivré : {l.dispensed})</option>;
                  })}</Select></Field>
                  <Field label="Quantité"><Input type="number" name="qty" min={1} required /></Field>
                  <Field label="Motif"><Input name="reason" required minLength={3} placeholder="Ex. : arrêt du traitement, patient sorti" /></Field>
                  <Submit variant="secondary">Remettre en stock</Submit>
                </form>)}
            </Card>
          </section>
        </>)}
    </>
  );
}
