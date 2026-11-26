import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, Card, Field, Input, LinkButton, Notice, PageHeader, Select, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { applyDeposit, createCreditNote } from "@/app/(app)/patients/[id]/avances/actions";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, dateTimeFr, fcfa, fullName, todayISO } from "@/lib/format";
import { INVOICE_STATUS, PAYER_STATUS, PAY_METHOD, PAY_METHOD_ALL, DEPOSIT_KIND } from "@/lib/labels";
import { BILLING } from "@/lib/types";
import { addPayment, applyFreeCare, cancelInvoice, cancelPaymentPlan, createPaymentPlan, resubmit, toggleCoverage } from "../actions";
import { PLAN_STATE, type PlanRow } from "@/lib/complaints";
import { MobilePaymentCard } from "./mobile-card";
import { attachVoucher } from "@/app/(app)/tiers-payant/actions";
import { AutoRefresh } from "@/components/auto-refresh";

const OK: Record<string, string> = { creee: "Facture créée.", paiement: "Paiement enregistré.", annulee: "Facture annulée.", couverture: "Prise en charge mise à jour.", gratuite: "Gratuité appliquée : la part du patient est nulle.", renvoyee: "Facture remise dans les envois à l'organisme.", lien: "Lien de paiement créé : le patient peut payer.", attente: "Pas encore de confirmation de l'opérateur.", lien_annule: "Demande de paiement annulée.", bon: "Bon de prise en charge mis à jour, part de l'organisme recalculée.", echeancier: "Échéancier créé : le patient sera prévenu avant chaque échéance.", echeancier_annule: "Échéancier annulé." };
const ERR: Record<string, string> = { montant: "Indiquez un montant valide.", motif: "Indiquez le motif de l'annulation." };

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(BILLING);
  const { id } = await params;
  const sp = await searchParams;
  const supabase = await createClient();
  const { data: inv } = await supabase.from("invoices")
    .select("*, payer:payers(name, voucher_required, annual_ceiling), voucher:care_vouchers!invoices_voucher_id_fkey(id, number, valid_until, max_amount), tariff:tariff_categories(name, coefficient), scheme:free_care_schemes(name), patient:patients(id, first_name, last_name, file_number, phone), items:invoice_items(id, label, quantity, unit_price, base_price, kind), payments(id, amount, method, reference, paid_at, receiver:profiles(full_name))")
    .eq("id", id).maybeSingle();
  if (!inv) notFound();
  const patient = inv.patient as { id: string; first_name: string; last_name: string; file_number: string; phone: string | null };
  const { count: pendingMobile } = await supabase.from("payment_requests").select("id", { count: "exact", head: true }).eq("invoice_id", id).eq("status", "en_attente").gt("expires_at", new Date().toISOString());
  const items = inv.items as { id: string; label: string; quantity: number; unit_price: number; base_price: number | null }[];
  const tariff = inv.tariff as { name: string; coefficient: number } | null;
  const scheme = inv.scheme as { name: string } | null;
  const canFreeCare = ["admin", "caisse"].includes(staff.role) && inv.status !== "annulee" && inv.paid === 0 && !inv.batch_id && !scheme && ["na", "a_envoyer"].includes(inv.payer_status);
  const schemes = canFreeCare ? (await supabase.from("free_care_schemes").select("id, name, proof_label").eq("active", true).not("payer_id", "is", null).order("name")).data ?? [] : [];
  const payments = inv.payments as { id: string; amount: number; method: string; reference: string | null; paid_at: string; receiver: { full_name: string } | null }[];
  const remaining = inv.patient_amount - inv.paid;
  const payer = inv.payer as { name: string; voucher_required: boolean; annual_ceiling: number | null } | null;
  const voucher = inv.voucher as { id: string; number: string; valid_until: string; max_amount: number | null } | null;
  const canVoucher = !!inv.payer_id && !scheme && inv.status !== "annulee" && !inv.batch_id && ["admin", "caisse", "accueil", "comptable"].includes(staff.role);
  const [{ data: vouchers }, { data: conso }] = await Promise.all([
    canVoucher ? supabase.from("care_vouchers").select("id, number, valid_until, max_amount").eq("patient_id", patient.id).eq("payer_id", inv.payer_id!).eq("status", "valide").order("valid_until") : Promise.resolve({ data: [] as { id: string; number: string; valid_until: string; max_amount: number | null }[] }),
    inv.payer_id && payer?.annual_ceiling && !scheme ? supabase.rpc("payer_consumption", { p_patient: patient.id, p_payer: inv.payer_id, p_year: new Date(inv.issued_at).getFullYear() }) : Promise.resolve({ data: null }),
  ]);
  const ceiling = (conso as { used: number; ceiling: number; remaining: number }[] | null)?.[0];
  const open = inv.status !== "annulee" && remaining > 0;
  const canBill = ["admin", "caisse"].includes(staff.role);
  const [{ data: deps }, { data: credits }] = await Promise.all([
    open && canBill ? supabase.from("patient_deposits").select("id, number, kind, amount, applied, refunded").eq("patient_id", patient.id).eq("status", "disponible") : Promise.resolve({ data: [] }),
    supabase.from("credit_notes").select("id, number, amount, reason, settled, credited, created_at").eq("invoice_id", id).order("created_at"),
  ]);
  const { data: plan } = await supabase.from("payment_plans").select("id, amount, status, note, created_at").eq("invoice_id", id).in("status", ["actif", "solde"]).order("created_at", { ascending: false }).limit(1).maybeSingle();
  const { data: sched } = plan ? await supabase.rpc("payment_plan_schedule", { p_plan: plan.id }) : { data: [] };
  const schedule = (sched ?? []) as PlanRow[];
  const canPlan = ["admin", "caisse", "comptable"].includes(staff.role);
  const creditTotal = (credits ?? []).reduce((s, c) => s + c.amount, 0);

  return (
    <>
      <PageHeader title={`Facture n° ${String(inv.number).padStart(5, "0")}`}
        subtitle={`${fullName(patient)} · ${patient.file_number} · ${dateTimeFr(inv.issued_at)}`}
        actions={<>
          <Badge tone={INVOICE_STATUS[inv.status]?.tone}>{INVOICE_STATUS[inv.status]?.label}</Badge>
          <LinkButton variant="secondary" href={`/factures/${id}/imprimer`}>Imprimer A4</LinkButton>
          <LinkButton variant="secondary" href={`/factures/${id}/imprimer?format=ticket`}>Ticket</LinkButton>
        </>} />
      {sp.ok && <Notice tone="ok">{OK[sp.ok]}</Notice>}
      {sp.erreur && <Notice tone="danger">{ERR[sp.erreur] ?? sp.erreur}</Notice>}
      {inv.status === "annulee" && <Notice tone="warn">Annulée : {inv.cancel_reason}</Notice>}

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="flex flex-col gap-6 lg:col-span-2">
          <Table head={["Désignation", "Qté", "Prix unitaire", "Montant"]}>
            {items.map((l) => (
              <tr key={l.id}><Td>{l.label}</Td><Td>{l.quantity}</Td><Td className="tabular-nums">{fcfa(l.unit_price)}{l.base_price != null && l.base_price !== l.unit_price && <span className="ml-2 text-xs text-muted line-through">{fcfa(l.base_price)}</span>}</Td><Td className="tabular-nums text-right">{fcfa(l.quantity * l.unit_price)}</Td></tr>
            ))}
          </Table>
          <Card title="Paiements">
            <Table head={["Date", "Mode", "Référence", "Reçu par", "Montant"]} empty="Aucun paiement.">
              {payments.map((p) => (
                <tr key={p.id}><Td>{dateTimeFr(p.paid_at)}</Td><Td>{PAY_METHOD_ALL[p.method]}</Td><Td className="text-muted">{p.reference ?? "—"}</Td><Td>{p.receiver?.full_name ?? "—"}</Td><Td className="tabular-nums text-right">{fcfa(p.amount)}</Td></tr>
              ))}
            </Table>
          </Card>
        </div>
        <div className="flex flex-col gap-6">
          <Card>
            <dl className="flex flex-col gap-2 text-sm">
              {tariff && tariff.coefficient !== 100 && <div className="flex justify-between text-muted"><dt>Catégorie tarifaire</dt><dd>{tariff.name} ({tariff.coefficient} %)</dd></div>}
              <div className="flex justify-between"><dt>Sous-total</dt><dd className="tabular-nums">{fcfa(inv.subtotal)}</dd></div>
              {inv.discount > 0 && <div className="flex justify-between"><dt>Remise</dt><dd className="tabular-nums">− {fcfa(inv.discount)}</dd></div>}
              <div className="flex justify-between border-t border-line pt-2 text-base font-bold"><dt>Total</dt><dd className="tabular-nums">{fcfa(inv.total)}</dd></div>
              {inv.payer_id && <div className="flex justify-between text-info"><dt>Part {payer?.name} ({inv.coverage_rate} %)</dt><dd className="tabular-nums">− {fcfa(inv.payer_amount)}</dd></div>}
              {inv.payer_id && <div className="flex justify-between font-semibold"><dt>Part patient</dt><dd className="tabular-nums">{fcfa(inv.patient_amount)}</dd></div>}
              <div className="flex justify-between"><dt>Payé</dt><dd className="tabular-nums">{fcfa(inv.paid)}</dd></div>
              <div className="flex justify-between font-semibold text-danger"><dt>Reste à payer par le patient</dt><dd className="tabular-nums">{fcfa(inv.status === "annulee" ? 0 : remaining)}</dd></div>
            </dl>
          </Card>
          {open && (
            <Card title="Encaisser">
              <form action={addPayment.bind(null, id)} className="flex flex-col gap-3">
                <Field label="Montant"><Input name="amount" type="number" min={1} max={remaining} defaultValue={remaining} required /></Field>
                <Field label="Mode"><Select name="method">{Object.entries(PAY_METHOD).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
                <Field label="Référence"><Input name="reference" placeholder="n° de transaction Wave, OM…" /></Field>
                <Submit>Enregistrer le paiement</Submit>
              </form>
            </Card>
          )}
          {(plan || (open && canPlan && remaining >= 200)) && (
            <Card title="Échéancier de paiement">
              {plan ? (
                <>
                  <ul className="flex flex-col gap-1 text-sm" data-plan={plan.status}>
                    {schedule.map((r) => (
                      <li key={r.id} className="flex items-center justify-between gap-2" data-echeance={r.state}>
                        <span>{r.seq}. {dateFr(r.due_date)}</span><span className="tabular-nums">{fcfa(r.amount)}</span>
                        <Badge tone={PLAN_STATE[r.state]?.tone}>{PLAN_STATE[r.state]?.label}{r.state !== "payee" && r.covered > 0 ? ` (${fcfa(r.covered)} reçus)` : ""}</Badge>
                      </li>))}
                  </ul>
                  {plan.note && <p className="mt-2 text-xs text-muted">{plan.note}</p>}
                  {plan.status === "actif" && canPlan && <form action={cancelPaymentPlan.bind(null, id, plan.id)} className="mt-3"><Submit variant="ghost" className="px-2 py-1 text-xs">Annuler l’échéancier</Submit></form>}
                </>
              ) : (
                <form action={createPaymentPlan.bind(null, id)} className="flex flex-col gap-3" data-new-plan>
                  <p className="text-sm text-muted">Répartir les {fcfa(remaining)} restants ; un rappel part 2 jours avant chaque échéance et 3 jours après en cas de retard.</p>
                  <div className="grid grid-cols-2 gap-2">
                    <Field label="Échéances"><Input name="count" type="number" min={2} max={24} defaultValue={3} required /></Field>
                    <Field label="Tous les (jours)"><Input name="every" type="number" min={7} max={92} defaultValue={30} required /></Field>
                  </div>
                  <Field label="Première échéance"><Input name="first" type="date" min={todayISO()} defaultValue={todayISO()} required /></Field>
                  <Field label="Note"><Input name="note" placeholder="Accord pris avec le fils du patient" /></Field>
                  <Submit variant="secondary">Créer l’échéancier</Submit>
                </form>)}
            </Card>)}
          {open && canBill && (deps ?? []).length > 0 && (
            <Card title="Imputer une avance du patient">
              <div className="flex flex-col gap-2" data-imputation>
                {(deps ?? []).map((d) => (
                  <form key={d.id} action={applyDeposit.bind(null, d.id, `/factures/${id}`)} className="flex items-center justify-between gap-2 text-sm">
                    <input type="hidden" name="invoice_id" value={id} />
                    <span>{DEPOSIT_KIND[d.kind]} n° {d.number} — disponible {fcfa(d.amount - d.applied - d.refunded)}</span>
                    <Submit className="px-3 py-1">Imputer</Submit>
                  </form>
                ))}
              </div>
            </Card>
          )}
          {inv.status !== "annulee" && (canBill || (credits ?? []).length > 0) && (
            <Card title="Avoirs">
              {(credits ?? []).length > 0 && (
                <ul className="mb-3 flex flex-col gap-1 text-sm" data-avoirs>
                  {(credits ?? []).map((c) => <li key={c.id}>Avoir n° {c.number} du {dateFr(c.created_at)} : <b>{fcfa(c.amount)}</b> — {c.reason}{c.credited ? <span className="text-muted"> ({fcfa(c.credited)} versé(s) en crédit au patient)</span> : null}</li>)}
                </ul>
              )}
              {canBill && inv.patient_amount - creditTotal > 0 && (
                <form action={createCreditNote.bind(null, id)} className="flex flex-col gap-2">
                  <Field label={`Montant (au plus ${fcfa(inv.patient_amount - creditTotal)})`}><Input name="amount" type="number" min={1} max={inv.patient_amount - creditTotal} required /></Field>
                  <Field label="Motif"><Input name="reason" required minLength={5} placeholder="Acte non réalisé, erreur de tarif, geste commercial…" /></Field>
                  <Submit variant="secondary">Établir l&apos;avoir</Submit>
                  <p className="text-xs text-muted">L&apos;avoir solde d&apos;abord le reste à payer ; si la facture est déjà réglée, il devient un crédit du patient, remboursable ou imputable.</p>
                </form>
              )}
            </Card>
          )}
          {(open || payments.length > 0) && <MobilePaymentCard invoiceId={id} remaining={remaining} open={open} phone={patient.phone} patientFirstName={patient.first_name} clinicName={staff.clinic.name} />}
          {(pendingMobile ?? 0) > 0 && <AutoRefresh seconds={5} />}
          {(inv.payer_id || inv.no_coverage) && inv.status !== "annulee" && (
            <Card title="Tiers payant">
              <div className="flex flex-col gap-3 text-sm">
                <div className="flex flex-wrap gap-2"><Badge tone={PAYER_STATUS[inv.payer_status]?.tone}>{PAYER_STATUS[inv.payer_status]?.label}</Badge>{scheme && <Badge tone="info">Gratuité : {scheme.name}</Badge>}</div>
                {scheme && <p className="text-muted" data-proof>Justificatif : {inv.free_care_proof ?? "—"}</p>}
                {inv.rejection_reason && <p className="text-danger">Motif du rejet : {inv.rejection_reason}</p>}
                {inv.ceiling_capped > 0 && <p className="text-warn" data-ecretement>Plafond atteint : {fcfa(inv.ceiling_capped)} non pris en charge par l&apos;organisme, reportés sur la part du patient.</p>}
                {ceiling && <p className="text-muted" data-plafond>Plafond annuel {new Date(inv.issued_at).getFullYear()} : {fcfa(Number(ceiling.used))} consommés sur {fcfa(ceiling.ceiling)} (reste {fcfa(Number(ceiling.remaining))}).</p>}
                {inv.payer_id && !scheme && (payer?.voucher_required || voucher) && (
                  <div data-bon-facture>
                    {voucher ? <p>Bon de prise en charge <b className="font-mono">{voucher.number}</b>{voucher.max_amount ? ` (plafond ${fcfa(voucher.max_amount)})` : ""}, valable jusqu&apos;au {dateFr(voucher.valid_until)}.</p>
                      : <p className="text-danger">Bon de prise en charge exigé par l&apos;organisme : facture bloquée au contrôle avant envoi.</p>}
                    {canVoucher && (
                      <form action={attachVoucher.bind(null, id)} className="mt-2 flex flex-wrap items-end gap-2">
                        <Select name="voucher_id" defaultValue={voucher?.id ?? ""}>
                          <option value="">{voucher ? "Détacher le bon" : "Choisir un bon valide"}</option>
                          {voucher && <option value={voucher.id}>{voucher.number} (actuel)</option>}
                          {(vouchers ?? []).map((v) => <option key={v.id} value={v.id}>{v.number} · jusqu&apos;au {dateFr(v.valid_until)}{v.max_amount ? ` · ${fcfa(v.max_amount)}` : ""}</option>)}
                        </Select>
                        <Submit variant="secondary">{voucher ? "Modifier" : "Rattacher"}</Submit>
                        <Link className="text-sm text-primary" href={`/tiers-payant/bons?dossier=${patient.file_number}`}>Nouveau bon</Link>
                      </form>
                    )}
                  </div>
                )}
                {inv.batch_id && <Link className="text-primary" href={`/tiers-payant/${inv.batch_id}`}>Voir le bordereau</Link>}
                {["admin", "caisse"].includes(staff.role) && ["na", "a_envoyer"].includes(inv.payer_status) && inv.paid === 0 && (
                  <form action={toggleCoverage.bind(null, id)}><Submit variant="secondary">{inv.payer_id ? "Retirer la prise en charge" : "Appliquer la prise en charge"}</Submit></form>
                )}
                {["admin", "caisse"].includes(staff.role) && inv.payer_status === "rejetee" && (
                  <form action={resubmit.bind(null, id)}><Submit variant="secondary">Corrigée : renvoyer à l&apos;organisme</Submit></form>
                )}
              </div>
            </Card>
          )}
          {canFreeCare && schemes.length > 0 && (
            <Card title="Appliquer une gratuité">
              <form action={applyFreeCare.bind(null, id)} className="flex flex-col gap-3">
                <Field label="Dispositif"><Select name="scheme" required defaultValue="">
                  <option value="" disabled>Choisir…</option>
                  {schemes.map((x) => <option key={x.id} value={x.id}>{x.name} — {x.proof_label}</option>)}
                </Select></Field>
                <Field label="Justificatif" hint="Référence du document présenté (n° du compte rendu, de la prescription, de la pièce d'identité…)."><Input name="proof" required minLength={4} /></Field>
                <Submit variant="secondary">Appliquer la gratuité</Submit>
              </form>
            </Card>
          )}
          {staff.role === "admin" && inv.status !== "annulee" && (
            <Card title="Annuler la facture">
              <form action={cancelInvoice.bind(null, id)} className="flex flex-col gap-3">
                <Field label="Motif" hint="La facture reste dans l'historique (numérotation sans trou)."><Input name="reason" required /></Field>
                <Submit variant="danger">Annuler la facture</Submit>
              </form>
            </Card>
          )}
          <Link className="text-sm text-primary" href={`/patients/${patient.id}`}>← Dossier du patient</Link>
        </div>
      </div>
    </>
  );
}
