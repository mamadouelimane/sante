import Link from "next/link";
import { redirect } from "next/navigation";
import { createServiceClient } from "@/lib/supabase/server";
import { portalSession } from "@/lib/portal";
import { PortalNav } from "@/components/portal-nav";
import { dateTimeFr } from "@/lib/format";
import { MSG_CATEGORY, MSG_MAX } from "@/lib/patient-messages";
import { Submit } from "@/components/submit";
import { portalAnswerOffer, portalNewThread } from "./actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Mes messages — portail patient", robots: { index: false } };
const inp = "w-full rounded-lg border border-line bg-surface px-3 py-2.5";

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const s = await portalSession();
  if (!s) redirect("/portail?erreur=session");
  const sp = await searchParams;
  const db = createServiceClient();
  const [{ data: threads }, { data: offers, error: offerError }, { data: clinic }] = await Promise.all([
    db.from("message_threads").select("id, subject, category, status, patient_unread, last_message_at").eq("patient_id", s.patient_id).order("last_message_at", { ascending: false }).limit(50),
    db.rpc("portal_appointment_offers", { p_token: s.token_hash }),
    db.from("clinics").select("name, phone").eq("id", s.clinic_id).single(),
  ]);
  return (
    <main className="mx-auto flex max-w-3xl flex-col gap-5 px-4 py-6" data-messages>
      <Link href="/portail/espace" className="text-sm text-primary">← Mon dossier</Link>
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-xl font-bold">Mes messages</h1>
        {!sp.nouveau && <Link href="/portail/messages?nouveau=1" className="rounded-lg bg-primary px-4 py-2 font-semibold text-white">Écrire à l&apos;équipe</Link>}
      </div>
      <p className="rounded-xl border border-warn/40 bg-warn-soft p-3 text-sm">
        Pour une urgence, n&apos;écrivez pas : présentez-vous aux urgences{clinic?.phone ? ` ou appelez le ${clinic.phone}` : ""}. L&apos;équipe répond en général sous 2 jours ouvrés.
      </p>
      <section id="propositions" className="space-y-3 rounded-xl border border-line bg-surface p-4">
        <h2 className="font-bold">Propositions de rendez-vous</h2>
        {offerError && <p role="alert">Les propositions sont temporairement indisponibles.</p>}
        {sp.proposition && <p role="status">{sp.proposition === "accept" ? "Le nouveau rendez-vous est confirmé." :
          sp.proposition === "decline" ? "Refus enregistré. Votre rendez-vous initial est conservé." :
          "Cette proposition ne peut plus être traitée. Vérifiez vos rendez-vous ou contactez le service."}</p>}
        {!offerError && !offers?.length && <p className="text-sm text-muted">Aucune proposition.</p>}
        {(offers ?? []).map((offer: { id: string; start_at: string; original_start_at: string; expires_at: string; status: string }) => (
          <article key={offer.id} className="space-y-2 rounded-lg border border-line p-3">
            <p>Créneau proposé le <strong>{dateTimeFr(offer.start_at)}</strong></p>
            {offer.status === "pending" ? <>
              <p className="text-sm">Votre rendez-vous est prévu le {dateTimeFr(offer.original_start_at)}. Répondez avant le {dateTimeFr(offer.expires_at)}.</p>
              <form className="flex flex-wrap gap-2" action={portalAnswerOffer.bind(null, offer.id)}>
                <Submit name="response" value="accept">Accepter et déplacer mon rendez-vous</Submit>
                <Submit name="response" value="decline" variant="secondary">Refuser et garder mon rendez-vous</Submit>
              </form>
            </> : <p className="text-sm">{offer.status === "accepted" ? "Proposition acceptée" : offer.status === "declined" ? "Proposition refusée" : "Proposition expirée ou créneau indisponible"}</p>}
          </article>
        ))}
      </section>
      {sp.erreur && <p className="rounded-lg bg-danger-soft p-3 text-sm text-danger" data-erreur>{sp.erreur}</p>}
      {sp.nouveau && (
        <form action={portalNewThread} className="flex flex-col gap-3 rounded-xl border border-line bg-surface p-4" data-nouveau>
          <label className="text-sm font-semibold">Sujet<select name="category" className={inp} defaultValue="question">{Object.entries(MSG_CATEGORY).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
          <label className="text-sm font-semibold">Objet<input name="subject" maxLength={120} className={inp} placeholder="Ex. : question sur mon traitement" /></label>
          <label className="text-sm font-semibold">Message<textarea name="body" rows={6} maxLength={MSG_MAX} className={inp} /></label>
          <div className="flex gap-2"><button className="rounded-lg bg-primary px-4 py-2 font-semibold text-white">Envoyer</button><Link href="/portail/messages" className="rounded-lg border border-line px-4 py-2">Annuler</Link></div>
        </form>
      )}
      {(threads ?? []).length === 0 && !sp.nouveau && <p className="text-sm text-muted">Aucune conversation. Vous pouvez écrire à l&apos;équipe pour une question qui n&apos;est pas urgente.</p>}
      <ul className="flex flex-col gap-2">
        {(threads ?? []).map((t) => (
          <li key={t.id}>
            <Link href={`/portail/messages/${t.id}`} data-fil={t.subject} className={`flex items-center justify-between gap-3 rounded-xl border p-3 ${t.patient_unread ? "border-primary bg-primary/5" : "border-line bg-surface"}`}>
              <span className="min-w-0"><b className="block truncate">{t.subject}</b><span className="text-xs text-muted">{MSG_CATEGORY[t.category]} · {dateTimeFr(t.last_message_at)}</span></span>
              <span className="shrink-0 text-xs font-semibold">{t.patient_unread ? <span className="text-primary" data-non-lu>Nouvelle réponse</span> : t.status === "clos" ? <span className="text-muted">Close</span> : <span className="text-muted">En cours</span>}</span>
            </Link>
          </li>
        ))}
      </ul>
      <PortalNav active="messages" />
    </main>
  );
}
