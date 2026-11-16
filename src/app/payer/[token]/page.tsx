import { notFound } from "next/navigation";
import { createServiceClient } from "@/lib/supabase/server";
import { fcfa } from "@/lib/format";
import { PROVIDER_LABEL, type Provider } from "@/lib/mobile-money";
import { qrSvg } from "@/lib/qr";

export const dynamic = "force-dynamic";
export const metadata = { title: "Paiement", robots: { index: false } };

const STATE: Record<string, [string, string]> = {
  en_attente: ["En attente du paiement", "text-warn"],
  payee: ["Paiement reçu. Merci !", "text-ok"],
  echouee: ["Paiement non abouti", "text-danger"],
  expiree: ["Lien expiré : demandez un nouveau lien à la caisse", "text-danger"],
  annulee: ["Demande annulée", "text-danger"],
  a_rembourser: ["Paiement reçu : la caisse vous contactera", "text-warn"],
};

/** Page publique remise au patient : montant, clinique, n° de facture. Aucune donnée médicale. */
export default async function Page({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<Record<string, string>> }) {
  const { token } = await params;
  const sp = await searchParams;
  if (!/^[a-f0-9]{32}$/.test(token)) notFound();
  const db = createServiceClient();
  const { data: r } = await db.from("payment_requests")
    .select("provider, mode, amount, status, checkout_url, expires_at, clinic:clinics(name), invoice:invoices(number)")
    .eq("public_token", token).maybeSingle();
  if (!r) notFound();
  const expired = r.status === "en_attente" && new Date(r.expires_at) < new Date();
  const status = expired ? "expiree" : r.status;
  const [label, tone] = STATE[status] ?? STATE.en_attente;
  const clinic = (r.clinic as unknown as { name: string } | null)?.name ?? "";
  const number = (r.invoice as unknown as { number: number } | null)?.number ?? 0;
  const provider = PROVIDER_LABEL[r.provider as Provider];
  const live = r.mode === "live" && r.checkout_url;
  const svg = status === "en_attente" && live ? await qrSvg(r.checkout_url!) : null;

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col gap-5 p-6">
      {status === "en_attente" && <meta httpEquiv="refresh" content="6" />}
      <div>
        <div className="text-sm text-muted">{clinic}</div>
        <h1 className="text-2xl font-bold">Payer {fcfa(r.amount)}</h1>
        <div className="text-sm text-muted">Facture n° {String(number).padStart(5, "0")} · {provider}</div>
      </div>
      <div className={`rounded-xl border border-line bg-white p-4 text-lg font-semibold ${tone}`} data-pay-status={status}>{label}</div>
      {sp.retour === "erreur" && status === "en_attente" && <p className="text-sm text-danger">Le paiement n&apos;a pas abouti. Vous pouvez réessayer.</p>}
      {status === "en_attente" && live && (
        <>
          <a href={r.checkout_url!} className="rounded-xl bg-primary px-4 py-3 text-center text-lg font-semibold text-white">Ouvrir {provider}</a>
          {svg && <div className="mx-auto w-56" dangerouslySetInnerHTML={{ __html: svg }} />}
          <p className="text-center text-sm text-muted">Sur ordinateur : scannez ce code avec l&apos;application {provider}.</p>
        </>
      )}
      {status === "en_attente" && r.mode === "test" && (
        <div className="rounded-xl border-2 border-dashed border-warn bg-white p-4">
          <p className="mb-3 text-sm"><b>Mode test :</b> aucun argent ne circule. Ces boutons imitent la réponse de {provider}.</p>
          <form method="post" action={`/api/paiements/test/${token}`} className="flex gap-2">
            <button name="action" value="payer" className="flex-1 rounded-lg bg-primary px-3 py-2 font-semibold text-white">Simuler le paiement</button>
            <button name="action" value="refuser" className="rounded-lg border border-line px-3 py-2">Simuler un refus</button>
          </form>
        </div>
      )}
      <p className="mt-auto text-center text-xs text-muted">Gravity Santé · paiement sécurisé par {provider}</p>
    </main>
  );
}
