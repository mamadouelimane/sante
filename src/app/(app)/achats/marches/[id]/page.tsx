import { notFound } from "next/navigation";
import { Badge, Button, Card, Field, Input, Notice, PageHeader, Select, Table, Td, Textarea } from "@/components/ui";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, fcfa } from "@/lib/format";
import { PURCHASING_VIEW } from "@/lib/types";
import { DEFAULT_THRESHOLDS, NATURES, PROCEDURES, TENDER_STATUS, requiredProcedure } from "@/lib/procurement";
import { PurchasingNav } from "../../nav";
import { addBid, awardTender, tenderStep } from "../actions";

export const metadata = { title: "Marché" };
const OK: Record<string, string> = { planifie: "Marché inscrit au plan de passation.", lance: "Consultation lancée.", offre: "Offre enregistrée.", ouverture: "Plis ouverts.", attribue: "Marché attribué.", contrat: "Contrat signé.", execute: "Marché exécuté.", infructueux: "Marché déclaré infructueux.", annule: "Marché annulé." };

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(PURCHASING_VIEW);
  const { id } = await params; const sp = await searchParams;
  const supabase = await createClient();
  const [{ data: t }, { data: bids }, { data: sups }, { data: set }] = await Promise.all([
    supabase.from("tenders").select("*, suppliers!tenders_awarded_supplier_id_fkey(name)").eq("id", id).maybeSingle(),
    supabase.from("tender_bids").select("id, amount, compliant, note, received_at, suppliers(name)").eq("tender_id", id).order("amount"),
    supabase.from("suppliers").select("id, name").order("name"),
    supabase.from("procurement_settings").select("threshold_quote, threshold_drp, min_quotes").maybeSingle(),
  ]);
  if (!t) notFound();
  const th = set ?? DEFAULT_THRESHOLDS;
  const req = requiredProcedure(Number(t.estimated_amount), th);
  const manage = can(staff, ["admin", "achats", "direction"]);
  const best = (bids ?? []).find((b) => b.compliant);
  const step = (s: string, label: string, opts?: { note?: boolean; variant?: "secondary" | "danger" }) => (
    <form action={tenderStep.bind(null, id, s)} className="grid gap-2" data-step={s}>
      {opts?.note && <Field label="Motif / observation"><Input name="note" /></Field>}
      <Button variant={opts?.variant}>{label}</Button>
    </form>);
  const timeline: [string, string | null][] = [["Inscrit au plan", t.created_at], ["Consultation lancée", t.launched_at], ["Ouverture des plis", t.bids_opened_at], ["Attribution", t.awarded_at], ["Contrat signé", t.contract_signed_at]];
  return (
    <>
      <PageHeader title={`${t.number} — ${t.subject}`} subtitle={`${NATURES[t.nature]} · ${t.category} · ${PROCEDURES[t.procedure]}`} />
      <PurchasingNav current="/achats/marches" full />
      {sp.ok && <Notice tone="ok">{OK[sp.ok] ?? "Enregistré."}</Notice>}
      {sp.alerte && <div data-alerte><Notice tone="warn">{sp.alerte}</Notice></div>}
      {sp.erreur && <div data-erreur><Notice tone="danger">{sp.erreur}</Notice></div>}
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card title="Dossier">
            <dl className="grid grid-cols-2 gap-3 text-sm">
              <div><dt className="text-muted">État</dt><dd data-status={t.status}><Badge tone={TENDER_STATUS[t.status][1]}>{TENDER_STATUS[t.status][0]}</Badge></dd></div>
              <div><dt className="text-muted">Montant estimé</dt><dd className="font-semibold tabular-nums">{fcfa(Number(t.estimated_amount))}</dd></div>
              <div><dt className="text-muted">Procédure exigée par les seuils</dt><dd>{PROCEDURES[req]}</dd></div>
              <div><dt className="text-muted">Procédure retenue</dt><dd>{PROCEDURES[t.procedure]}{t.justification && <div className="text-xs text-muted">Justification : {t.justification}</div>}</dd></div>
              {t.awarded_amount && <div data-attributaire><dt className="text-muted">Attributaire</dt><dd className="font-semibold">{(t.suppliers as { name: string } | null)?.name} — {fcfa(Number(t.awarded_amount))}</dd></div>}
              {t.award_note && <div><dt className="text-muted">Observation</dt><dd>{t.award_note}</dd></div>}
            </dl>
            <ol className="mt-4 grid grid-cols-5 gap-2 text-xs">
              {timeline.map(([l, d]) => <li key={l} className={d ? "border-t-2 border-primary pt-1" : "border-t-2 border-line pt-1 text-muted"}>{l}<div>{d ? dateFr(d) : "—"}</div></li>)}
            </ol>
          </Card>
          <Card title={`Offres reçues (${bids?.length ?? 0})`}>
            <Table head={["Soumissionnaire", "Montant", "Conformité", "Écart", ""]} empty="Aucune offre.">
              {(bids ?? []).map((b) => (
                <tr key={b.id} data-bid={(b.suppliers as unknown as { name: string }).name}>
                  <Td className="font-semibold">{(b.suppliers as unknown as { name: string }).name}{b.note && <div className="text-xs text-muted">{b.note}</div>}</Td>
                  <Td className="tabular-nums">{fcfa(Number(b.amount))}</Td>
                  <Td>{b.compliant ? <Badge tone="ok">Conforme</Badge> : <Badge tone="danger">Non conforme</Badge>}</Td>
                  <Td className="text-sm">{best && b.compliant ? (b.id === best.id ? "Moins-disante" : `+${Math.round((Number(b.amount) / Number(best.amount) - 1) * 100)} %`) : "—"}</Td>
                  <Td>{manage && t.status === "ouverture" && b.compliant && (
                    <form action={awardTender.bind(null, id, b.id)} className="flex gap-2" data-award>
                      {b.id !== best?.id && <Input name="note" placeholder="Justification" className="w-40" />}
                      <Button variant="secondary">Attribuer</Button>
                    </form>)}</Td>
                </tr>))}
            </Table>
          </Card>
        </div>
        {manage && (
          <div className="space-y-6">
            {t.status === "planifie" && <Card title="Lancer la consultation">{step("lance", "Lancer la consultation")}</Card>}
            {t.status === "lance" && (
              <Card title="Enregistrer une offre">
                <form action={addBid.bind(null, id)} className="grid gap-3" data-add-bid>
                  <Field label="Soumissionnaire"><Select name="supplier_id" required><option value="">—</option>{(sups ?? []).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select></Field>
                  <Field label="Montant de lâoffre (FCFA TTC)"><Input name="amount" inputMode="numeric" required /></Field>
                  <Field label="Conformité administrative et technique"><Select name="compliant"><option value="1">Conforme</option><option value="0">Non conforme</option></Select></Field>
                  <Field label="Observation"><Input name="note" /></Field>
                  <Button>Enregistrer lâoffre</Button>
                </form>
              </Card>)}
            {t.status === "lance" && <Card title="Ouverture des plis">{step("ouverture", "Procéder à lâouverture des plis", { note: t.procedure === "cotation" })}</Card>}
            {t.status === "attribue" && <Card title="Contrat">{step("contrat", "Contrat signé")}</Card>}
            {t.status === "contrat" && <Card title="Exécution">{step("execute", "Marquer comme exécuté")}</Card>}
            {["planifie", "lance", "ouverture"].includes(t.status) && (
              <Card title="Clore sans attribution">
                <div className="grid gap-4">{step("infructueux", "Déclarer infructueux", { note: true, variant: "secondary" })}{step("annule", "Annuler", { note: true, variant: "danger" })}</div>
              </Card>)}
          </div>)}
      </div>
    </>
  );
}
