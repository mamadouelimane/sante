import { createClient } from "@/lib/supabase/server";
import { visioSrc } from "@/lib/telehealth";
import { getLang } from "@/lib/lang";
import { dateLocale, translator } from "@/lib/i18n";
import { LangSwitch } from "@/components/lang-switch";

export const dynamic = "force-dynamic";
export const metadata = { title: "Téléconsultation", robots: { index: false } };

type J = { etablissement: string; medecin: string; prenom: string; heure: string; statut: string; ouverte: boolean; salle: string | null };

/** Page du patient (lien reçu par SMS) : la salle vidéo n'est ouverte qu'autour de l'heure prévue. */
export default async function Page({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const supabase = await createClient();
  const { data } = await supabase.rpc("teleconsultation_join", { p_token: token });
  const j = data as J | null;
  const lang = await getLang(), tr = translator(lang);
  const heure = j ? new Date(j.heure).toLocaleString(dateLocale(lang), { timeZone: "Africa/Dakar", dateStyle: "full", timeStyle: "short" }) : "";
  return (
    <main className="mx-auto flex min-h-screen max-w-4xl flex-col gap-4 px-4 py-6">
      <LangSwitch lang={lang} back={`/visio/${token}`} />
      {!j ? <p className="text-center" data-visio="invalide">{tr("commun.invalide")}</p> : (
        <>
          <header>
            <h1 className="text-xl font-bold">{j.etablissement}</h1>
            <p className="text-sm text-muted">{tr("visio.bonjour", { p: j.prenom, m: j.medecin, h: heure })}</p>
          </header>
          {j.statut === "annulee" ? <p className="rounded-lg bg-bg p-4" data-visio="annulee">{tr("visio.annulee")}</p>
            : j.statut === "terminee" ? <p className="rounded-lg bg-ok-soft p-4 text-ok" data-visio="terminee">{tr("visio.terminee")}</p>
            : !j.ouverte || !j.salle ? (
              <p className="rounded-lg bg-bg p-4" data-visio="fermee">
                {tr("visio.fermee")}
              </p>
            ) : (
              <>
                <p className="text-sm">{tr("visio.camera")}</p>
                <iframe data-visio="salle" src={visioSrc(j.salle, j.prenom)} allow="camera; microphone; fullscreen; display-capture; autoplay"
                  className="h-[70vh] w-full rounded-xl border border-line" title="Salle de téléconsultation" />
              </>
            )}
          <p className="text-xs text-muted">{tr("visio.prive")}</p>
        </>
      )}
    </main>
  );
}
