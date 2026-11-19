import { createClient } from "@/lib/supabase/server";
import { answer } from "./actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Votre avis", robots: { index: false } };

const Q: [string, string][] = [["score", "Dans l'ensemble, êtes-vous satisfait(e) de votre visite ?"], ["welcome", "L'accueil"], ["waiting", "Le temps d'attente"]];
const FACES = ["Très mécontent", "Mécontent", "Moyen", "Satisfait", "Très satisfait"];

/** Questionnaire de satisfaction (public, lien reçu par SMS) : aucune donnée médicale affichée. */
export default async function Page({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<Record<string, string>> }) {
  const { token } = await params;
  const sp = await searchParams;
  const supabase = await createClient();
  const { data } = await supabase.rpc("survey_info", { p_token: token });
  const s = data as { etablissement: string; date: string; repondu: boolean; expire: boolean } | null;
  return (
    <main className="mx-auto max-w-md px-4 py-8">
      {!s ? <p className="text-center">Ce lien n&apos;est pas valide.</p> : (
        <>
          <h1 className="text-xl font-bold">{s.etablissement}</h1>
          <p className="mb-6 text-sm text-muted">Votre visite du {new Date(s.date).toLocaleDateString("fr-FR")}</p>
          {sp.merci || s.repondu ? <p className="rounded-lg bg-ok-soft p-4 text-ok" data-merci>Merci pour votre réponse ! Elle est lue par l&apos;équipe de l&apos;établissement.</p>
            : s.expire ? <p className="rounded-lg bg-bg p-4">Ce questionnaire a expiré.</p> : (
            <form action={answer.bind(null, token)} className="flex flex-col gap-5">
              {sp.erreur && <p className="rounded-lg bg-danger-soft p-3 text-sm text-danger">{sp.erreur}</p>}
              {Q.map(([k, label]) => (
                <fieldset key={k}>
                  <legend className="mb-2 font-semibold">{label}{k === "score" ? " *" : ""}</legend>
                  <div className="grid grid-cols-5 gap-1">
                    {[1, 2, 3, 4, 5].map((v) => (
                      <label key={v} className="flex cursor-pointer flex-col items-center rounded-lg border border-line p-2 text-center text-xs has-[:checked]:border-primary has-[:checked]:bg-primary-soft">
                        <input type="radio" name={k} value={v} required={k === "score"} className="sr-only" />
                        <span className="text-lg font-bold">{v}</span>{FACES[v - 1]}
                      </label>
                    ))}
                  </div>
                </fieldset>
              ))}
              <fieldset>
                <legend className="mb-2 font-semibold">Recommanderiez-vous l&apos;établissement à un proche ?</legend>
                <div className="flex gap-3">{[["oui", "Oui"], ["non", "Non"]].map(([v, l]) => <label key={v} className="flex items-center gap-2"><input type="radio" name="recommend" value={v} /> {l}</label>)}</div>
              </fieldset>
              <label className="flex flex-col gap-1"><span className="font-semibold">Un commentaire ? (facultatif)</span>
                <textarea name="comment" rows={3} maxLength={1000} className="rounded-lg border border-line p-2" placeholder="Ce qui vous a plu, ce qu'il faut améliorer…" /></label>
              <p className="text-xs text-muted">Ne donnez pas d&apos;information médicale ici. Pour une réclamation, adressez-vous au service d&apos;accueil.</p>
              <button type="submit" className="rounded-lg bg-primary px-4 py-3 font-semibold text-white">Envoyer mon avis</button>
            </form>
          )}
        </>
      )}
    </main>
  );
}
