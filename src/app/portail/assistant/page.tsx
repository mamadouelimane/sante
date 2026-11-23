import Link from "next/link";
import { redirect } from "next/navigation";
import { createServiceClient } from "@/lib/supabase/server";
import { portalSession } from "@/lib/portal";
import { PortalNav } from "@/components/portal-nav";
import { SAMU } from "@/lib/wolof-assistant";
import { askAssistant, consentAssistant, rateTurn } from "./actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Assistant — portail patient", robots: { index: false } };
const inp = "w-full rounded-lg border border-line bg-surface px-3 py-2.5";

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const s = await portalSession();
  if (!s) redirect("/portail?erreur=session");
  const sp = await searchParams;
  const db = createServiceClient();
  const [{ data: ai }, { data: acc }, { data: turns }] = await Promise.all([
    db.from("ai_settings").select("provider, allow_wolof").eq("clinic_id", s.clinic_id).maybeSingle(),
    db.from("patient_portal_accounts").select("ai_consent_at").eq("patient_id", s.patient_id).single(),
    db.from("portal_ai_turns").select("id, question, answer, urgent, service, feedback, created_at").eq("patient_id", s.patient_id).gte("created_at", new Date(Date.now() - 864e5).toISOString()).order("created_at", { ascending: false }).limit(10),
  ]);
  const on = ai && ai.provider !== "desactive" && ai.allow_wolof;
  const list = [...(turns ?? [])].reverse();
  const urgent = sp.urgence === "1" || list.some((t) => t.urgent && t.id === sp.t);
  return (
    <main className="mx-auto flex max-w-3xl flex-col gap-5 px-4 py-6 pb-24" data-assistant-patient>
      <Link href="/portail/espace" className="text-sm text-primary">← Mon dossier</Link>
      <h1 className="text-xl font-bold">Assistant · Ndimbal</h1>
      <p className="text-sm text-muted">Posez votre question en wolof ou en français : trouver le bon service, prendre rendez-vous, payer, retrouver un résultat. L&apos;assistant ne donne pas d&apos;avis médical.</p>
      {urgent && (
        <p className="rounded-xl bg-danger p-4 text-lg font-bold text-white" role="alert" data-urgence>
          Urgence : appelez le SAMU au <a href={`tel:${SAMU}`} className="underline">{SAMU}</a> ou venez tout de suite aux urgences.
        </p>
      )}
      {sp.erreur && <p className="rounded-lg bg-danger-soft p-3 text-sm text-danger" data-erreur>{sp.erreur}</p>}
      {!on ? (
        <p className="rounded-xl border border-line bg-surface p-4 text-sm" data-indisponible>L&apos;assistant n&apos;est pas proposé par votre hôpital pour le moment. Vous pouvez écrire à l&apos;équipe dans <Link className="text-primary underline" href="/portail/messages">Messages</Link>.</p>
      ) : !acc?.ai_consent_at ? (
        <form action={consentAssistant} className="flex flex-col gap-3 rounded-xl border border-line bg-surface p-4 text-sm" data-accord>
          <p>Vos questions sont traitées par un service d&apos;intelligence artificielle extérieur à l&apos;hôpital. Votre nom, votre téléphone et votre numéro de dossier ne lui sont pas envoyés.
            Les échanges sont gardés 90 jours pour vérifier la qualité des réponses. Les réponses en wolof sont produites automatiquement et peuvent contenir des erreurs.</p>
          <button className="w-fit rounded-lg bg-primary px-4 py-2 font-semibold text-white">J&apos;accepte · Nangu naa</button>
        </form>
      ) : (
        <>
          <ul className="flex flex-col gap-3" data-fil-assistant>
            {list.map((t) => (
              <li key={t.id} className="flex flex-col gap-2" data-tour={t.id}>
                <p className="ml-auto max-w-[85%] rounded-2xl rounded-br-sm bg-primary px-3 py-2 text-white">{t.question}</p>
                <div className="max-w-[85%] rounded-2xl rounded-bl-sm border border-line bg-surface px-3 py-2">
                  <p className="whitespace-pre-wrap" data-reponse>{t.answer}</p>
                  {t.service && <p className="mt-1 text-xs text-muted">Service indiqué : {t.service}</p>}
                  {t.feedback ? <p className="mt-1 text-xs text-muted">Merci pour votre avis.</p> : (
                    <div className="mt-2 flex gap-2 text-xs">
                      <form action={rateTurn.bind(null, t.id, true)}><button className="rounded-md border border-line px-2 py-1">Utile · Baax na</button></form>
                      <form action={rateTurn.bind(null, t.id, false)}><button className="rounded-md border border-line px-2 py-1">Pas compris · Xamuma</button></form>
                    </div>
                  )}
                </div>
              </li>
            ))}
          </ul>
          <form action={askAssistant} className="flex flex-col gap-2 rounded-xl border border-line bg-surface p-3" data-question>
            <textarea name="q" rows={2} maxLength={500} required className={inp} placeholder="Ex. : Fan laa wara dem ngir gis doktoor bu xale yi ? · Où consulter pour mon enfant ?" />
            <button className="w-fit rounded-lg bg-primary px-4 py-2 font-semibold text-white">Envoyer · Yónne</button>
          </form>
          <p className="text-xs text-muted">Réponse automatique, à vérifier auprès de l&apos;équipe en cas de doute. Pour une urgence : SAMU {SAMU}.</p>
        </>
      )}
      <PortalNav active="accueil" />
    </main>
  );
}
