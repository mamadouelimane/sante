import Link from "next/link";
import { Badge, Card, Input, Notice, PageHeader, Stat } from "@/components/ui";
import { Submit } from "@/components/submit";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { fcfa, fullName } from "@/lib/format";
import { resolveRejection } from "./actions";

export const dynamic = "force-dynamic";
const CAT: Record<string, string> = { identification: "Identification de l'assuré", droits: "Droits fermés ou suspendus", convention: "Hors convention ou nomenclature", justificatif: "Pièce justificative manquante", tarif: "Tarif ou plafond", doublon: "Doublon", delai: "Hors délai", autre: "Autre motif" };
const OK: Record<string, string> = { renvoyee: "Facture remise dans le prochain bordereau.", patient: "Part de l'organisme reportée sur le patient." };
type R = { id: string; invoice_id: string; payer_id: string | null; amount: number; reason: string | null; category: string; rejected_at: string; outcome: string | null; resolved_at: string | null;
  invoice: { number: number; payer_status: string; patient: { first_name: string; last_name: string } | null } | null; payer: { name: string } | null };

/**
 * Rejets des organismes payeurs : file des rejets à traiter (ancienneté, motif classé), renvoi après correction ou facturation au patient,
 * motifs les plus fréquents, taux de rejet par organisme et montants récupérés sur 90 jours.
 */
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "caisse", "direction"]);
  const sp = await searchParams;
  const supabase = await createClient();
  const since = new Date(Date.now() - 90 * 86_400_000).toISOString();
  const [{ data: rej }, { data: sent }] = await Promise.all([
    supabase.from("claim_rejections").select("id, invoice_id, payer_id, amount, reason, category, rejected_at, outcome, resolved_at, invoice:invoices(number, payer_status, patient:patients(first_name, last_name)), payer:payers(name)")
      .or(`resolved_at.is.null,rejected_at.gte.${since}`).order("rejected_at"),
    supabase.from("invoices").select("payer_id").in("payer_status", ["envoyee", "payee", "rejetee"]).gte("issued_at", since).neq("status", "annulee"),
  ]);
  const all = (rej ?? []) as unknown as R[];
  const open = all.filter((r) => !r.resolved_at && r.invoice?.payer_status === "rejetee");
  const recent = all.filter((r) => r.rejected_at >= since);
  const canAct = ["admin", "caisse"].includes(staff.role);
  const days = (d: string) => Math.floor((Date.now() - +new Date(d)) / 86_400_000);
  const cats = new Map<string, { n: number; amount: number }>();
  for (const r of open) { const x = cats.get(r.category) ?? { n: 0, amount: 0 }; x.n++; x.amount += r.amount; cats.set(r.category, x); }
  const payers = new Map<string, { name: string; rej: number; sent: number }>();
  for (const r of recent) { const k = r.payer_id ?? "?"; const x = payers.get(k) ?? { name: r.payer?.name ?? "Organisme", rej: 0, sent: 0 }; x.rej++; payers.set(k, x); }
  for (const s of sent ?? []) { const x = payers.get(s.payer_id as string); if (x) x.sent++; }
  const recovered = recent.filter((r) => r.outcome === "renvoyee" && r.invoice?.payer_status === "payee").reduce((s, r) => s + r.amount, 0);
  const toPatient = recent.filter((r) => r.outcome === "patient").reduce((s, r) => s + r.amount, 0);
  return (
    <>
      <PageHeader title="Rejets des organismes payeurs" subtitle="À traiter, motifs et suivi sur 90 jours" actions={<Link className="text-sm text-primary" href="/tiers-payant">Tiers payant</Link>} />
      {sp.ok && OK[sp.ok] && <Notice tone="ok">{OK[sp.ok]}</Notice>}
      {sp.erreur && <Notice tone="danger"><span data-erreur>{sp.erreur}</span></Notice>}
      <div className="mb-4 grid gap-3 sm:grid-cols-4" data-kpi>
        <Stat label="Rejets à traiter" value={String(open.length)} hint={fcfa(open.reduce((s, r) => s + r.amount, 0))} />
        <Stat label="De plus de 30 jours" value={String(open.filter((r) => days(r.rejected_at) > 30).length)} />
        <Stat label="Récupéré après renvoi (90 j)" value={fcfa(recovered)} />
        <Stat label="Reporté sur les patients (90 j)" value={fcfa(toPatient)} />
      </div>
      <Card title="À traiter (les plus anciens d'abord)">
        {!open.length ? <p className="text-sm text-muted">Aucun rejet en attente.</p> : (
          <ul className="divide-y divide-line text-sm" data-a-traiter>{open.map((r) => (
            <li key={r.id} className="py-3" data-rejet={r.invoice_id}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span><Link className="font-semibold text-primary" href={`/factures/${r.invoice_id}`}>Facture n° {r.invoice?.number}</Link> · {r.invoice?.patient ? fullName(r.invoice.patient) : ""} · {r.payer?.name} · {fcfa(r.amount)}</span>
                <span className="flex gap-2"><Badge tone="info">{CAT[r.category]}</Badge><Badge tone={days(r.rejected_at) > 30 ? "danger" : days(r.rejected_at) > 7 ? "warn" : "neutral"}>rejeté il y a {days(r.rejected_at)} j</Badge></span>
              </div>
              {r.reason && <p className="mt-1 text-muted">Motif : {r.reason}</p>}
              {canAct && (
                <div className="mt-2 flex flex-wrap gap-3">
                  <form action={resolveRejection.bind(null, r.invoice_id, "renvoyee")} className="flex gap-2" data-renvoyer>
                    <Input name="note" placeholder="Correction apportée (facultatif)" className="w-56" /><Submit variant="secondary" className="px-2 py-1" pendingText="…">Corrigée : renvoyer</Submit>
                  </form>
                  <form action={resolveRejection.bind(null, r.invoice_id, "patient")} className="flex gap-2" data-patient>
                    <Input name="note" placeholder="Raison (obligatoire)" className="w-48" /><Submit variant="ghost" className="px-2 py-1" pendingText="…">Facturer au patient</Submit>
                  </form>
                </div>)}
            </li>))}</ul>)}
      </Card>
      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Card title="Motifs des rejets à traiter">
          <ul className="text-sm" data-motifs>{[...cats].sort((a, b) => b[1].n - a[1].n).map(([k, v]) => <li key={k}>{CAT[k]} : {v.n} ({fcfa(v.amount)})</li>)}</ul>
        </Card>
        <Card title="Taux de rejet par organisme (90 jours)">
          <ul className="text-sm" data-organismes>{[...payers.values()].sort((a, b) => b.rej - a.rej).map((p) => (
            <li key={p.name}>{p.name} : {p.rej} rejet(s){p.sent ? ` sur ${p.sent} facture(s) transmise(s) (${Math.round((100 * p.rej) / p.sent)} %)` : ""}</li>))}</ul>
        </Card>
      </div>
    </>
  );
}
