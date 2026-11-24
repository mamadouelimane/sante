import Link from "next/link";
import { Badge, Button, Card, Field, Input, Notice, PageHeader, Select, Table, Td, Textarea } from "@/components/ui";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, fcfa } from "@/lib/format";
import { PURCHASING_VIEW } from "@/lib/types";
import { DEFAULT_THRESHOLDS, NATURES, PROCEDURES, TENDER_STATUS, requiredProcedure } from "@/lib/procurement";
import { PurchasingNav } from "../nav";
import { planTender, saveThresholds } from "./actions";

export const metadata = { title: "Marchés publics" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(PURCHASING_VIEW);
  const sp = await searchParams;
  const supabase = await createClient();
  const year = Number(sp.annee) || new Date().getFullYear();
  const [{ data: rows }, { data: set }] = await Promise.all([
    supabase.from("tenders").select("id, number, subject, nature, category, estimated_amount, procedure, status, planned_launch, awarded_amount, suppliers!tenders_awarded_supplier_id_fkey(name)").eq("year", year).order("number"),
    supabase.from("procurement_settings").select("threshold_quote, threshold_drp, min_quotes").maybeSingle(),
  ]);
  const t = set ?? DEFAULT_THRESHOLDS;
  const live = (rows ?? []).filter((r) => r.status !== "annule");
  // cumul par famille et nature : repère le fractionnement
  const fam = new Map<string, { n: number; total: number }>();
  for (const r of live) {
    const k = `${r.nature}|${r.category}`; const e = fam.get(k) ?? { n: 0, total: 0 };
    e.n++; e.total += Number(r.estimated_amount); fam.set(k, e);
  }
  const RANK = ["cotation", "drp", "appel_offres"];
  const split = [...fam.entries()].filter(([k, e]) => e.n > 1 && RANK.indexOf(requiredProcedure(e.total, t))
    > Math.max(...live.filter((r) => `${r.nature}|${r.category}` === k).map((r) => RANK.indexOf(requiredProcedure(Number(r.estimated_amount), t)))));
  const manage = can(staff, ["admin", "achats", "direction"]);
  return (
    <>
      <PageHeader title="Marchés publics" subtitle={`Plan de passation ${year} : procédure, consultation, attribution et contrat`} />
      <PurchasingNav current="/achats/marches" full />
      {sp.ok && <Notice tone="ok">{sp.ok === "seuils" ? "Seuils enregistrés." : "Enregistré."}</Notice>}
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      {split.length > 0 && (
        <div data-fractionnement><Notice tone="warn">
          Risque de fractionnement : {split.map(([k, e]) => `${e.n} marchés « ${k.split("|")[1]} » (${NATURES[k.split("|")[0]]}) pour ${fcfa(e.total)}, ce qui relève dâune ${PROCEDURES[requiredProcedure(e.total, t)].toLowerCase()}`).join(" ; ")}.
        </Notice></div>)}
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <div className="grid grid-cols-3 gap-3 text-sm">
            <Card><div className="text-muted">Marchés au plan</div><div className="text-2xl font-bold">{live.length}</div></Card>
            <Card><div className="text-muted">Montant estimé</div><div className="text-2xl font-bold tabular-nums">{fcfa(live.reduce((s, r) => s + Number(r.estimated_amount), 0))}</div></Card>
            <Card><div className="text-muted">Attribué</div><div className="text-2xl font-bold tabular-nums">{fcfa(live.reduce((s, r) => s + Number(r.awarded_amount ?? 0), 0))}</div></Card>
          </div>
          <Table head={["N°", "Objet", "Procédure", "Estimé", "Lancement", "État"]} empty="Aucun marché au plan de passation pour cette année.">
            {(rows ?? []).map((r) => (
              <tr key={r.id} data-tender={r.number}>
                <Td><Link className="font-semibold text-primary" href={`/achats/marches/${r.id}`}>{r.number}</Link></Td>
                <Td><div className="font-semibold">{r.subject}</div><div className="text-xs text-muted">{NATURES[r.nature]} · {r.category}</div></Td>
                <Td className="text-sm">{PROCEDURES[r.procedure]}</Td>
                <Td className="tabular-nums">{fcfa(Number(r.estimated_amount))}</Td>
                <Td>{dateFr(r.planned_launch)}</Td>
                <Td><Badge tone={TENDER_STATUS[r.status][1]}>{TENDER_STATUS[r.status][0]}</Badge></Td>
              </tr>))}
          </Table>
        </div>
        <div className="space-y-6">
          {manage && (
            <Card title="Inscrire un marché au plan">
              <form action={planTender} className="grid gap-3">
                <Field label="Objet"><Input name="subject" required minLength={5} placeholder="Fourniture de réactifs de laboratoire" /></Field>
                <Field label="Nature"><Select name="nature">{Object.entries(NATURES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
                <Field label="Famille (pour le contrôle du fractionnement)"><Input name="category" required placeholder="réactifs" /></Field>
                <Field label="Montant estimé (FCFA, TTC)"><Input name="amount" inputMode="numeric" required /></Field>
                <Field label="Procédure"><Select name="procedure">{Object.entries(PROCEDURES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
                <Field label="Justification (entente directe ou procédure allégée)"><Textarea name="justification" rows={2} /></Field>
                <Field label="Lancement prévu"><Input name="launch" type="date" /></Field>
                <Button data-plan>Inscrire au plan</Button>
              </form>
            </Card>)}
          <Card title="Seuils de procédure">
            <p className="mb-3 text-sm text-muted">À régler par la cellule de passation selon le Code des marchés publics en vigueur. Les valeurs par défaut sont indicatives.</p>
            {can(staff, ["admin", "direction"]) ? (
              <form action={saveThresholds} className="grid gap-3">
                <Field label="Cotation en dessous de (FCFA)"><Input name="threshold_quote" inputMode="numeric" defaultValue={t.threshold_quote} /></Field>
                <Field label="DRP en dessous de (FCFA), appel dâoffres au-delà"><Input name="threshold_drp" inputMode="numeric" defaultValue={t.threshold_drp} /></Field>
                <Field label="Nombre minimal de devis en cotation"><Input name="min_quotes" inputMode="numeric" defaultValue={t.min_quotes} /></Field>
                <Button variant="secondary" data-seuils>Enregistrer les seuils</Button>
              </form>) : (
              <ul className="text-sm"><li>Cotation : moins de {fcfa(t.threshold_quote)}</li><li>DRP : moins de {fcfa(t.threshold_drp)}</li><li>Appel dâoffres au-delà</li></ul>)}
          </Card>
        </div>
      </div>
    </>
  );
}
