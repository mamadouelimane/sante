import Link from "next/link";
import { Badge, Card, Field, Input } from "@/components/ui";
import { Submit } from "@/components/submit";
import { createClient } from "@/lib/supabase/server";
import { dateTimeFr, fcfa } from "@/lib/format";
import { PROVIDER_LABEL, type Provider } from "@/lib/mobile-money";
import { qrSvg } from "@/lib/qr";
import { cancelMobilePayment, checkMobilePayment, requestMobilePayment } from "../mobile-actions";

export const MOBILE_STATUS: Record<string, { label: string; tone: "warn" | "ok" | "danger" | "neutral" }> = {
  en_attente: { label: "En attente", tone: "warn" },
  payee: { label: "Payée", tone: "ok" },
  echouee: { label: "Échouée", tone: "danger" },
  expiree: { label: "Expirée", tone: "neutral" },
  annulee: { label: "Annulée", tone: "neutral" },
  a_rembourser: { label: "À rembourser", tone: "danger" },
};

export async function MobilePaymentCard({ invoiceId, remaining, open, phone, patientFirstName, clinicName }:
  { invoiceId: string; remaining: number; open: boolean; phone: string | null; patientFirstName: string; clinicName: string }) {
  const supabase = await createClient();
  // les demandes dépassées passent en « expirée »
  await supabase.from("payment_requests").update({ status: "expiree" }).eq("invoice_id", invoiceId).eq("status", "en_attente").lt("expires_at", new Date().toISOString());
  const [{ data: providers }, { data: reqs }] = await Promise.all([
    supabase.rpc("payment_providers"),
    supabase.from("payment_requests").select("id, provider, mode, amount, status, checkout_url, public_token, transaction_id, error, created_at, expires_at")
      .eq("invoice_id", invoiceId).order("created_at", { ascending: false }).limit(10),
  ]);
  const enabled = ((providers ?? []) as { provider: Provider; mode: string; enabled: boolean }[]).filter((p) => p.enabled);
  type R = { id: string; provider: Provider; mode: string; amount: number; status: string; checkout_url: string | null; public_token: string; transaction_id: string | null; error: string | null; created_at: string; expires_at: string };
  const list = (reqs ?? []) as R[];
  const pending = list.find((r) => r.status === "en_attente" && r.checkout_url);
  const svg = pending ? await qrSvg(pending.checkout_url!) : null;
  const tel = (phone ?? "").replace(/\D/g, "");
  const wa = pending && tel ? `https://wa.me/${tel.length === 9 ? "221" + tel : tel}?text=${encodeURIComponent(
    `Bonjour ${patientFirstName}, ${clinicName} : pour régler ${fcfa(pending.amount)} par ${PROVIDER_LABEL[pending.provider]}, ouvrez ce lien : ${pending.checkout_url}`)}` : null;

  if (!enabled.length && !list.length) {
    return (
      <Card title="Paiement mobile">
        <p className="text-sm text-muted">Wave et Orange Money ne sont pas encore configurés. <Link className="text-primary" href="/parametres/paiements">Configurer</Link></p>
      </Card>
    );
  }
  return (
    <Card title="Paiement mobile">
      <div className="flex flex-col gap-4 text-sm" data-mobile-card>
        {pending && (
          <div className="rounded-lg border border-warn bg-warn-soft p-3">
            <div className="mb-2 flex items-center justify-between">
              <b>{PROVIDER_LABEL[pending.provider]} · {fcfa(pending.amount)}</b>
              {pending.mode === "test" && <Badge tone="warn">Test</Badge>}
            </div>
            {svg && <div className="mx-auto mb-2 w-44" dangerouslySetInnerHTML={{ __html: svg }} />}
            <p className="mb-2 text-xs text-muted">Le patient scanne ce code ou ouvre le lien. La facture se met à jour seule dès que l&apos;opérateur confirme (expire à {dateTimeFr(pending.expires_at).slice(-5)}).</p>
            <div className="flex flex-wrap gap-2">
              <a className="text-primary underline" href={pending.checkout_url!} target="_blank" rel="noreferrer" data-pay-link>Ouvrir le lien</a>
              {wa && <a className="text-primary underline" href={wa} target="_blank" rel="noreferrer">Envoyer par WhatsApp</a>}
            </div>
            <div className="mt-3 flex gap-2">
              <form action={checkMobilePayment.bind(null, invoiceId, pending.id)}><Submit variant="secondary" pendingText="Vérification…">Vérifier</Submit></form>
              <form action={cancelMobilePayment.bind(null, invoiceId, pending.id)}><Submit variant="ghost">Annuler</Submit></form>
            </div>
          </div>
        )}
        {open && enabled.length > 0 && !pending && (
          <form action={requestMobilePayment.bind(null, invoiceId)} className="flex flex-col gap-3">
            <Field label="Montant à demander"><Input name="amount" type="number" min={1} max={remaining} defaultValue={remaining} required /></Field>
            <div className="flex flex-wrap gap-2">
              {enabled.map((p) => (
                <Submit key={p.provider} name="provider" value={p.provider} variant="secondary">{PROVIDER_LABEL[p.provider]}{p.mode === "test" ? " (test)" : ""}</Submit>
              ))}
            </div>
          </form>
        )}
        {list.length > 0 && (
          <ul className="flex flex-col gap-1 border-t border-line pt-3">
            {list.map((r) => (
              <li key={r.id} className="flex items-center justify-between gap-2">
                <span>{PROVIDER_LABEL[r.provider]} · {fcfa(r.amount)} <span className="text-xs text-muted">{dateTimeFr(r.created_at)}{r.transaction_id ? ` · ${r.transaction_id}` : ""}{r.error ? ` · ${r.error}` : ""}</span></span>
                <Badge tone={MOBILE_STATUS[r.status]?.tone}>{MOBILE_STATUS[r.status]?.label}</Badge>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Card>
  );
}
