import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, Button, Card, Field, Input, LinkButton, Notice, PageHeader, Select, Stat, Table, Td, Textarea } from "@/components/ui";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, dateTimeFr, fcfa, todayISO } from "@/lib/format";
import { PURCHASING, PURCHASING_VIEW } from "@/lib/types";
import { ITEM_KIND, PO_STATUS, type Matching } from "@/lib/purchasing";
import { QUALIFICATION_DECISIONS, SUPPLIER_FAMILIES, UNAMBIGUOUS_PURCHASE_FAMILIES } from "@/lib/supplier-qualification";
import { PurchasingNav } from "../../nav";
import { ApprovalTrail } from "@/components/approval-trail";
import { approveOrder, cancelOrder, invoiceOrder, receiveOrder, recordReceiptException, removeOrderLine, reportMatchingIssue, resolveMatchingIssue, resolveReceiptQuarantine, sendOrder, submitOrder, updateOrderLine } from "../../actions";

export const metadata = { title: "Bon de commande" };
const OK: Record<string, string> = {
  pna: "Bon de commande PNA créé à partir du catalogue national : vérifiez les quantités, puis faites-le approuver.",
  creee: "Bon de commande créé.", ligne: "Ligne mise à jour.", approuve: "Commande approuvée (sous le seuil de visa).", a_approuver: "Commande soumise au visa de la direction.",
  vise: "Commande visée par la direction.", renvoyee: "Commande renvoyée en brouillon.", envoyee: "Commande envoyée au fournisseur.", annulee: "Commande annulée.",
  ecart_signale: "Écart enregistré. Le rapprochement est suspendu.", ecart_resolu: "Résolution enregistrée. Une facture corrigée peut être rapprochée.",
  quarantaine_cloturee: "Décision de quarantaine enregistrée.",
  controle_reception: "Écart de réception enregistré.",
  recue: "Réception enregistrée : le stock est à jour.", facturee: "Facture rapprochée et enregistrée en comptabilité.",
};
type It = { id: string; kind: string; label: string; quantity: number; unit_price: number; received_qty: number; account: string; drug_id: string | null; spare_part_id: string | null };

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(PURCHASING_VIEW);
  const { id } = await params;
  const sp = await searchParams;
  const supabase = await createClient();
  const { data: o } = await supabase.from("purchase_orders")
    .select("*, supplier:suppliers(name, ninea, phone), department:departments(code, name), request:purchase_requests(id, number), approver:profiles!purchase_orders_approved_by_fkey(full_name), purchase_order_items(id, kind, label, quantity, unit_price, received_qty, account, drug_id, spare_part_id)")
    .eq("id", id).maybeSingle();
  if (!o) notFound();
  const [{ data: m }, { data: receipts }, { data: invoices }, { data: set }, { data: issues, error: issuesError }, { data: receiptExceptions, error: receiptExceptionsError }] = await Promise.all([
    supabase.rpc("order_matching", { p_order: id }),
    supabase.from("goods_receipts").select("id, number, delivery_note, received_at, receiver:profiles!goods_receipts_received_by_fkey(full_name), goods_receipt_items(quantity, lot_number, expiry, item:purchase_order_items(label))").eq("order_id", id).order("received_at"),
    supabase.from("expenses").select("id, number, reference, amount, account, status").eq("purchase_order_id", id),
    supabase.from("purchase_settings").select("approval_threshold").maybeSingle(),
    supabase.from("purchase_matching_issues").select("id, supplier_reference, claimed_amount, reason, opened_at, resolved_at, resolution")
      .eq("order_id", id).order("opened_at", { ascending: false }),
    supabase.from("purchase_receipt_exceptions").select("id,item_id,quantity,disposition,lot_reference,reason,recorded_at,resolution,resolution_note,resolved_at")
      .eq("order_id", id).order("recorded_at", { ascending: false }),
  ]);
  const items = ((o.purchase_order_items ?? []) as It[]).sort((a, b) => a.label.localeCompare(b.label));
  const families = [...new Set(items.flatMap((item) => {
    const family = UNAMBIGUOUS_PURCHASE_FAMILIES[item.kind];
    return family ? [family] : [];
  }))];
  const hasUnclassifiedLines = items.some((item) => !UNAMBIGUOUS_PURCHASE_FAMILIES[item.kind]);
  const qualification = families.length ? await supabase.from("current_supplier_qualifications")
    .select("family,decision,valid_until,expired").eq("clinic_id", staff.clinic_id)
    .eq("supplier_id", o.supplier_id).in("family", families) : null;
  const byFamily = new Map((qualification?.data ?? []).map((entry) => [entry.family, entry]));
  const blockedByQualification = (qualification?.data ?? []).some((entry) => entry.expired || ["suspendu", "refuse"].includes(entry.decision));

  const M = (m ?? { commande: 0, recu: 0, facture: 0 }) as Matching;
  const sup = (o.supplier ?? { name: "Fournisseur", ninea: null, phone: null }) as { name: string; ninea: string | null; phone: string | null };
  const dep = o.department as { code: string | null; name: string } | null;
  const req = o.request as { id: string; number: string } | null;
  const editable = can(staff, PURCHASING) && ["brouillon", "a_approuver"].includes(o.status);
  const receivable = can(staff, ["admin", "achats", "pharmacie", "technique"]) && ["envoye", "partiel"].includes(o.status);
  const openIssue = issues?.find((issue) => !issue.resolved_at);
  const canInvoice = can(staff, ["admin", "comptable", "achats"]);
  const toInvoice = Number(M.recu) - Number(M.facture);
  const [{ count: inCircuit }, { count: circuitDone }] = await Promise.all([
    supabase.from("approvals").select("id", { count: "exact", head: true }).eq("object_type", "bon_commande").eq("object_id", id).eq("status", "en_attente"),
    supabase.from("approvals").select("id", { count: "exact", head: true }).eq("object_type", "bon_commande").eq("object_id", id).in("status", ["approuve", "rejete"]),
  ]);
  return (
    <>
      <PageHeader title={`Bon de commande ${o.number}`} subtitle={`${sup.name} · ${dateFr(o.order_date)}${dep ? ` · ${dep.name}` : ""}`}
        actions={<><LinkButton variant="secondary" href={`/achats/commandes/${id}/imprimer`}>Imprimer / PDF</LinkButton>{sup.name.startsWith("PNA") && <LinkButton variant="secondary" prefetch={false} href={`/achats/commandes/${id}/pna`}>Fichier de commande PNA (CSV)</LinkButton>}</>} />
      <PurchasingNav current="/achats/commandes" full showIssues={can(staff, ["admin", "achats", "comptable", "direction"])} />
      {sp.ok && <Notice tone="ok">{OK[sp.ok] ?? "Enregistré."}</Notice>}
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      {items.length > 0 && (
        <Card title="Qualification du fournisseur" className="mb-4">
          {qualification?.error ? <Notice tone="danger">Les qualifications sont indisponibles.</Notice> : (
            <ul className="space-y-1 text-sm">
              {families.map((family) => {
                const entry = byFamily.get(family);
                const label = entry ? (QUALIFICATION_DECISIONS[entry.decision] ?? entry.decision) : "Aucune décision enregistrée";
                return <li key={family}><strong>{SUPPLIER_FAMILIES[family]}.</strong>{" "}
                  <Badge tone={entry?.decision === "qualifie" && !entry.expired ? "ok" : "warn"}>
                    {label}{entry?.expired ? " — expiré" : ""}
                  </Badge>
                  {entry?.valid_until && <span className="ml-2 text-muted">Jusqu’au {dateFr(entry.valid_until)}</span>}
                </li>;
              })}
            </ul>
          )}
          {blockedByQualification && o.status === "approuve" && (
            <p className="mt-2 text-sm font-semibold text-danger">L’envoi est bloqué jusqu’à la mise à jour de la qualification concernée.</p>
          )}
          {hasUnclassifiedLines && <p className="mt-2 text-sm text-muted">Vérifiez la famille des consommables, pièces et autres lignes dans le dossier fournisseur.</p>}
          <Link className="mt-2 inline-block text-sm font-semibold text-primary" href={`/achats/fournisseurs/${o.supplier_id}`}>Ouvrir le dossier fournisseur</Link>
        </Card>
      )}
      <div className="mb-6 grid gap-4 sm:grid-cols-4" data-matching>
        <Stat label="État" value={<Badge tone={PO_STATUS[o.status]?.tone}>{PO_STATUS[o.status]?.label}</Badge>} hint={o.approved_at ? `visa : ${(o.approver as { full_name: string } | null)?.full_name ?? ""} le ${dateFr(o.approved_at)}` : undefined} />
        <Stat label="Commandé" value={fcfa(M.commande)} hint={o.status === "brouillon" && set && Number(o.total) > Number(set.approval_threshold) ? `au-delà de ${fcfa(set.approval_threshold)} : visa de la direction` : undefined} />
        <Stat label="Reçu" value={fcfa(M.recu)} />
        <Stat label="Facturé" value={fcfa(M.facture)} hint={toInvoice > 0 ? `${fcfa(toInvoice)} reçus non facturés` : undefined} />
      </div>
      <div className="mb-4 flex flex-wrap gap-3">
        {o.status === "brouillon" && can(staff, PURCHASING) && <form action={submitOrder.bind(null, id)}><Button data-submit-order>Soumettre la commande</Button></form>}
        {o.status === "a_approuver" && !inCircuit && can(staff, ["admin", "direction"]) && <>
          <form action={approveOrder.bind(null, id, true)}><Button data-visa>Viser la commande</Button></form>
          <form action={approveOrder.bind(null, id, false)}><Button variant="secondary">Renvoyer en brouillon</Button></form></>}
        {o.status === "approuve" && can(staff, PURCHASING) && <form action={sendOrder.bind(null, id)}><Button data-send-order>Marquer comme envoyée au fournisseur</Button></form>}
        {["brouillon", "a_approuver", "approuve", "envoye"].includes(o.status) && (receipts ?? []).length === 0 && can(staff, ["admin", "achats", "direction"]) &&
          <form action={cancelOrder.bind(null, id)}><Button variant="ghost">Annuler la commande</Button></form>}
        {req && <span className="self-center text-sm text-muted">Issue de la demande <Link className="text-primary" href={`/achats/demandes/${req.id}`}>{req.number}</Link></span>}
      </div>
      {(inCircuit ?? 0) + (circuitDone ?? 0) > 0 && <Card title="Circuit de validation" className="mb-4"><ApprovalTrail type="bon_commande" id={id} /></Card>}
      <Table head={["Nature", "Article", "Compte", "Quantité", "Prix unitaire", "Montant", "Reçu", ""]}>
        {items.map((i) => (
          <tr key={i.id} data-line={i.label}>
            <Td className="text-sm">{ITEM_KIND[i.kind]}{i.drug_id || i.spare_part_id ? <div className="text-xs text-ok">catalogue</div> : null}</Td>
            <Td>{i.label}</Td><Td className="font-mono text-sm">{i.account}</Td>
            {editable ? (
              <Td colSpan={3}>
                <form action={updateOrderLine.bind(null, id, i.id)} className="flex items-center gap-2">
                  <Input name="quantity" defaultValue={i.quantity} className="w-20" aria-label="Quantité" />
                  <Input name="unit_price" defaultValue={i.unit_price} className="w-28" aria-label="Prix unitaire" />
                  <span className="tabular-nums text-sm">{fcfa(i.quantity * Number(i.unit_price))}</span>
                  <Button variant="secondary">OK</Button>
                </form>
              </Td>) : <><Td>{i.quantity}</Td><Td className="tabular-nums">{fcfa(i.unit_price)}</Td><Td className="tabular-nums">{fcfa(i.quantity * Number(i.unit_price))}</Td></>}
            <Td className={i.received_qty >= i.quantity ? "font-semibold text-ok" : ""}>{i.received_qty} / {i.quantity}</Td>
            <Td>{editable && items.length > 1 && <form action={removeOrderLine.bind(null, id, i.id)}><Button variant="ghost">Retirer</Button></form>}</Td>
          </tr>))}
        <tr className="font-bold"><Td colSpan={5}>Total</Td><Td className="tabular-nums">{fcfa(o.total)}</Td><Td colSpan={2} /></tr>
      </Table>
      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        {receivable && (
          <div className="lg:col-span-2" id="reception"><Card title="Réceptionner une livraison">
            <form action={receiveOrder.bind(null, id, crypto.randomUUID())} className="space-y-3">
              <Field label="N° du bon de livraison du fournisseur"><Input name="delivery_note" className="max-w-xs" /></Field>
              {items.filter((i) => i.received_qty < i.quantity).map((i) => (
                <div key={i.id} className="grid items-end gap-2 sm:grid-cols-[2fr_1fr_1fr_1fr]">
                  <input type="hidden" name="item" value={i.id} />
                  <div className="text-sm"><b>{i.label}</b><div className="text-xs text-muted">reste à recevoir : {i.quantity - i.received_qty}</div></div>
                  <Field label="Quantité reçue"><Input name={`rq_${i.id}`} type="number" min={0} max={i.quantity - i.received_qty} step={1} inputMode="numeric" defaultValue={0} /></Field>
                  {i.kind === "medicament" && i.drug_id ? <>
                    <Field label="N° de lot"><Input name={`lot_${i.id}`} /></Field>
                    <Field label="Péremption"><Input type="date" name={`exp_${i.id}`} /></Field>
                  </> : <div className="text-xs text-muted sm:col-span-2">{i.kind === "piece" && i.spare_part_id ? "Entre dans le stock de pièces détachées." : "Hors stock suivi."}</div>}
                </div>))}
              <Button data-receive>Enregistrer la réception</Button>
            </form>
          </Card></div>)}
        <div>
          <h2 className="mb-3 text-lg font-bold">Réceptions</h2>
          <Table head={["N°", "Date", "Livraison", "Articles"]} empty="Aucune réception.">
            {((receipts ?? []) as unknown as { id: string; number: string; delivery_note: string | null; received_at: string; receiver: { full_name: string } | null; goods_receipt_items: { quantity: number; lot_number: string | null; expiry: string | null; item: { label: string } }[] }[]).map((r) => (
              <tr key={r.id}><Td className="font-semibold">{r.number}</Td><Td>{dateTimeFr(r.received_at)}<div className="text-xs text-muted">{r.receiver?.full_name}</div></Td><Td>{r.delivery_note ?? "—"}</Td>
                <Td className="text-sm">{r.goods_receipt_items.map((g, k) => <div key={k}>{g.quantity} × {g.item.label}{g.lot_number ? ` (lot ${g.lot_number}, exp. ${dateFr(g.expiry)})` : ""}</div>)}</Td></tr>))}
          </Table>
        </div>
        <div id="controle-reception">
          <h2 className="mb-3 text-lg font-bold">Contrôle à réception</h2>
          {receiptExceptionsError ? <Notice tone="danger">Le registre des écarts de livraison est indisponible.</Notice> : (
            <Table head={["Article", "Quantité", "Décision", "Lot", "Motif"]} empty="Aucun refus ou placement en quarantaine enregistré.">
              {(receiptExceptions ?? []).map((entry) => (
                <tr key={entry.id}>
                  <Td>{items.find((item) => item.id === entry.item_id)?.label ?? "Article"}<div className="text-xs text-muted">{dateTimeFr(entry.recorded_at)}</div></Td>
                  <Td>{entry.quantity}</Td><Td>{entry.disposition === "refuse" ? "Refusé" : "Quarantaine"}</Td>
                  <Td>{entry.lot_reference ?? "—"}</Td>
                  <Td>
                    {entry.reason}
                    {entry.resolved_at ? (
                      <div className="mt-1 text-sm">
                        <strong>{entry.resolution === "libere" ? "Libération autorisée" : "Retour fournisseur"}</strong>
                        <p>{entry.resolution_note}</p>
                        <p className="text-xs text-muted">{dateTimeFr(entry.resolved_at)}</p>
                      </div>
                    ) : entry.disposition === "quarantaine" && can(staff, ["admin", "pharmacie", "technique"]) && (
                      <details className="mt-2">
                        <summary className="cursor-pointer font-semibold">Statuer sur la quarantaine</summary>
                        <form action={resolveReceiptQuarantine.bind(null, id, entry.id)} className="mt-2 space-y-2">
                          <Field label="Décision"><Select name="resolution"><option value="libere">Autoriser la libération</option><option value="retourne">Retour fournisseur</option></Select></Field>
                          <Field label="Résultat du contrôle et justificatif"><Textarea name="note" required minLength={5} maxLength={500} /></Field>
                          <p className="text-xs text-muted">En cas de libération, enregistrez les quantités acceptées dans la réception.</p>
                          <Button>Clôturer la quarantaine</Button>
                        </form>
                      </details>
                    )}
                  </Td>
                </tr>
              ))}
            </Table>
          )}
          {receivable && items.length > 0 && !receiptExceptionsError && (
            <details className="mt-3">
              <summary className="cursor-pointer text-sm font-semibold">Enregistrer un refus ou une quarantaine</summary>
              <p className="my-2 text-sm text-muted">Le signalement conserve la décision. Saisissez uniquement les quantités acceptées dans le formulaire de réception.</p>
              <form action={recordReceiptException.bind(null, id, crypto.randomUUID())} className="grid gap-3 sm:grid-cols-2">
                <Field label="Article"><Select name="item" required>{items.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}</Select></Field>
                <Field label="Quantité écartée"><Input name="quantity" type="number" min={1} step={1} required /></Field>
                <Field label="Décision"><Select name="disposition"><option value="refuse">Refus</option><option value="quarantaine">Quarantaine</option></Select></Field>
                <Field label="Référence de lot"><Input name="lot" maxLength={120} /></Field>
                <Field label="Motif" className="sm:col-span-2"><Textarea name="reason" required minLength={5} maxLength={500} /></Field>
                <div><Button>Enregistrer le contrôle</Button></div>
              </form>
            </details>
          )}
        </div>
        <div id="facture">
          <h2 className="mb-3 text-lg font-bold">Facture du fournisseur</h2>
          {(invoices ?? []).length > 0 && (
            <Table head={["Dépense", "Facture", "Compte", "Montant"]}>
              {(invoices ?? []).map((x) => <tr key={x.id}><Td>{x.number}</Td><Td>{x.reference}</Td><Td className="font-mono">{x.account}</Td><Td className="tabular-nums">{fcfa(x.amount)}</Td></tr>)}
            </Table>)}
          {issuesError && <Notice tone="danger">Le registre des écarts est indisponible.</Notice>}
          {(issues ?? []).length > 0 && (
            <Table head={["Facture signalée", "Montant", "Motif et résolution"]}>
              {(issues ?? []).map((issue) => (
                <tr key={issue.id}>
                  <Td>{issue.supplier_reference}<div className="text-xs text-muted">{dateTimeFr(issue.opened_at)}</div></Td>
                  <Td>{fcfa(issue.claimed_amount)}</Td>
                  <Td>{issue.reason}<div className="text-xs text-muted">{issue.resolution ?? "En attente de résolution"}</div></Td>
                </tr>
              ))}
            </Table>
          )}
          {openIssue && (
            <Card title="Rapprochement suspendu" className="mt-3">
              <p className="text-sm">La comptabilité doit documenter le traitement de l’écart avant le rapprochement.</p>
              {can(staff, ["admin", "comptable"]) && (
                <form action={resolveMatchingIssue.bind(null, id, openIssue.id)} className="mt-3 space-y-3">
                  <Field label="Résolution"><Textarea name="resolution" required minLength={5} maxLength={500} /></Field>
                  <Button>Clôturer l’écart</Button>
                </form>
              )}
            </Card>
          )}
          {!issuesError && !openIssue && canInvoice && ["envoye", "partiel", "recu"].includes(o.status) && (
            <details className="mt-3">
              <summary className="cursor-pointer text-sm font-semibold">Signaler un écart de rapprochement</summary>
              <form action={reportMatchingIssue.bind(null, id)} className="mt-3 grid gap-3 sm:grid-cols-2">
                <Field label="Référence fournisseur"><Input name="reference" maxLength={120} required /></Field>
                <Field label="Montant réclamé (FCFA)"><Input name="amount" type="number" min={1} step={1} required /></Field>
                <Field label="Motif" className="sm:col-span-2"><Textarea name="reason" minLength={5} maxLength={500} required /></Field>
                <div><Button>Signaler</Button></div>
              </form>
            </details>
          )}
          {toInvoice > 0 && canInvoice && !openIssue && !issuesError ? (
            <Card className="mt-3" title="Rapprocher une facture">
              <p className="mb-3 text-sm text-muted">La facture ne peut pas dépasser la valeur reçue et non encore facturée ({fcfa(toInvoice)}), à la tolérance près. Elle est enregistrée en dépense, imputée par nature et au service de la commande.</p>
              <form action={invoiceOrder.bind(null, id)} className="grid gap-3 sm:grid-cols-2">
                <Field label="N° de la facture"><Input name="reference" required /></Field>
                <Field label="Montant TTC (FCFA)"><Input name="amount" inputMode="numeric" defaultValue={toInvoice} required /></Field>
                <Field label="Date de la facture"><Input type="date" name="invoice_date" defaultValue={todayISO()} /></Field>
                <Field label="Échéance"><Input type="date" name="due_date" /></Field>
                <Button data-invoice>Enregistrer la facture</Button>
              </form>
            </Card>) : !openIssue && !issuesError && (invoices ?? []).length === 0 && <p className="text-sm text-muted">La facture se rapproche après réception.</p>}
        </div>
      </div>
    </>
  );
}
