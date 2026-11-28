import Link from "next/link";
import { Card, Notice, PageHeader } from "@/components/ui";
import { Submit } from "@/components/submit";
import { getStaff } from "@/lib/session";
import { SUS_QUESTIONS } from "@/lib/ux-tasks";
import { submitSus } from "../actions";

export const metadata = { title: "Votre avis sur l'interface" };
const SCALE = ["Pas du tout d'accord", "", "", "", "Tout à fait d'accord"];

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await getStaff();
  const sp = await searchParams;
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="Votre avis sur l'interface" subtitle="Dix affirmations, deux minutes. Vos réponses sont regroupées avec celles de vos collègues : personne ne voit votre réponse individuelle." />
      {sp.ok && <Notice tone="ok">Merci. Votre score d&apos;utilisabilité : <b>{sp.ok}</b> sur 100. Vous pourrez répondre à nouveau dans un mois.</Notice>}
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      <form action={submitSus} data-sus-form>
        <Card>
          <ol className="space-y-5">
            {SUS_QUESTIONS.map((q, i) => (
              <li key={i}>
                <fieldset>
                  <legend className="mb-2 font-medium">{i + 1}. {q}</legend>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="w-28 text-right text-xs text-muted max-sm:hidden">{SCALE[0]}</span>
                    {[1, 2, 3, 4, 5].map((v) => (
                      <label key={v} className="flex h-11 w-11 cursor-pointer items-center justify-center rounded-lg border border-line-strong text-sm font-semibold has-[:checked]:border-primary has-[:checked]:bg-primary has-[:checked]:text-white">
                        <input type="radio" name={`q${i + 1}`} value={v} required className="sr-only" aria-label={`${v} sur 5${v === 1 ? `, ${SCALE[0]}` : v === 5 ? `, ${SCALE[4]}` : ""}`} />{v}
                      </label>
                    ))}
                    <span className="w-28 text-xs text-muted max-sm:hidden">{SCALE[4]}</span>
                  </div>
                </fieldset>
              </li>
            ))}
          </ol>
          <label className="mt-6 block text-sm font-medium">Une remarque (facultatif)
            <textarea name="comment" rows={3} maxLength={1000} className="mt-1 w-full rounded-lg border border-line-strong p-2 text-sm" placeholder="Ce qui vous fait perdre du temps, ce qui vous aide…" />
          </label>
          <p className="mt-2 text-xs text-muted">N&apos;indiquez aucune information sur un patient.</p>
          <div className="mt-4 flex items-center justify-end gap-3"><Link href="/espace" className="text-sm text-muted underline">Plus tard</Link><Submit>Envoyer mon avis</Submit></div>
        </Card>
      </form>
    </div>
  );
}
