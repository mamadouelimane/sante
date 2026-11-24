import { headers } from "next/headers";
import { Badge, Card, Field, Input, Notice, PageHeader, Select } from "@/components/ui";
import { Submit } from "@/components/submit";
import { requireRole } from "@/lib/session";
import { createServiceClient } from "@/lib/supabase/server";
import { isSealed, secretsKeyConfigured, unseal } from "@/lib/secrets";
import { appUrl, PROVIDER_LABEL, type Provider } from "@/lib/mobile-money";
import { savePaymentAccount, testPaymentAccount } from "./actions";

export const metadata = { title: "Paiement mobile" };

const HELP: Record<Provider, string> = {
  wave: "Compte Wave Business : créez une clé API (droit « checkout ») dans business.wave.com › Développeurs, puis déclarez l'adresse du webhook ci-dessous avec l'événement checkout.session.completed. Wave vous remet alors le secret du webhook.",
  orange_money: "Contrat Orange Money Web Payment (developer.orange.com) : client_id et client_secret de l'application, merchant_key du compte marchand. L'adresse de notification est envoyée automatiquement à chaque paiement.",
};

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin"]);
  const sp = await searchParams;
  const { data } = await createServiceClient().from("payment_accounts").select("provider, mode, enabled, api_key, webhook_secret, merchant_key, updated_at").eq("clinic_id", staff.clinic_id);
  const h = await headers();
  const base = appUrl(`${h.get("x-forwarded-proto") ?? "https"}://${h.get("host")}`);
  const acc = (p: Provider) => (data ?? []).find((a) => a.provider === p);
  const set = (v: string | null | undefined) => { const x = (() => { try { return unseal(v); } catch { return v ? "????" : null; } })(); return x ? `•••• défini (${x.slice(-4)})${isSealed(v) ? ", chiffré" : ""}` : ""; };
  const envSet = (p: Provider) => (p === "wave" ? !!process.env.GRAVITY_WAVE_API_KEY : !!process.env.GRAVITY_ORANGE_MONEY_CLIENT_ID);

  return (
    <>
      <PageHeader title="Paiement mobile" subtitle="Wave et Orange Money : le paiement est confirmé automatiquement par l'opérateur et inscrit sur la facture." />
      {sp.ok && <Notice tone="ok">{sp.ok === "test" ? "Identifiants acceptés par l'opérateur." : "Réglages enregistrés."}</Notice>}
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      {!secretsKeyConfigured() && <Notice tone="warn">La clé maîtresse <span className="font-mono">GRAVITY_SECRETS_KEY</span> n&apos;est pas définie sur le serveur : les clés saisies ici seraient conservées sans chiffrement. Définissez-la (ou déposez les identifiants des opérateurs directement dans les variables d&apos;environnement) avant de passer en mode réel.</Notice>}
      <Notice tone="info">En mode <b>test</b>, aucun argent ne circule : le lien mène à une page de paiement simulé. Passez en mode <b>réel</b> une fois les identifiants de l&apos;opérateur saisis. Les clés ne sont jamais renvoyées au navigateur.</Notice>
      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        {(["wave", "orange_money"] as Provider[]).map((p) => {
          const a = acc(p);
          return (
            <Card key={p} title={PROVIDER_LABEL[p]} actions={a ? <Badge tone={a.enabled ? (a.mode === "live" ? "ok" : "warn") : "neutral"}>{a.enabled ? (a.mode === "live" ? "Réel" : "Test") : "Désactivé"}</Badge> : <Badge>Non configuré</Badge>}>
              <form action={savePaymentAccount.bind(null, p)} className="flex flex-col gap-3" data-provider={p}>
                <p className="text-sm text-muted">{HELP[p]}</p>
                {envSet(p) && <Notice tone="ok">Identifiants fournis par les variables d&apos;environnement du serveur : les champs ci-dessous sont ignorés.</Notice>}
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="Mode"><Select name="mode" defaultValue={a?.mode ?? "test"}><option value="test">Test (simulation)</option><option value="live">Réel</option></Select></Field>
                  <Field label="État"><Select name="enabled" defaultValue={a ? String(a.enabled) : "true"}><option value="true">Activé</option><option value="false">Désactivé</option></Select></Field>
                </div>
                <Field label={p === "wave" ? "Clé API Wave" : "client_id:client_secret"}><Input name="api_key" type="password" autoComplete="off" placeholder={set(a?.api_key) || "laisser vide en mode test"} /></Field>
                {p === "wave" && <Field label="Secret du webhook" hint={`Adresse à déclarer chez Wave : ${base}/api/paiements/wave/${staff.clinic_id}`}><Input name="webhook_secret" type="password" autoComplete="off" placeholder={set(a?.webhook_secret)} /></Field>}
                {p === "orange_money" && <Field label="merchant_key"><Input name="merchant_key" type="password" autoComplete="off" placeholder={set(a?.merchant_key)} /></Field>}
                <div><Submit>Enregistrer</Submit></div>
              </form>
              <form action={testPaymentAccount.bind(null, p)} className="mt-3" data-test-payment={p}>
                <Submit variant="secondary" pendingText="Vérification…">Vérifier les identifiants auprès de {PROVIDER_LABEL[p]}</Submit>
              </form>
            </Card>
          );
        })}
      </div>
    </>
  );
}
