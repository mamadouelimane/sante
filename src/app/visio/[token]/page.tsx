import { createClient } from "@/lib/supabase/server";
import { visioSrc } from "@/lib/telehealth";

export const dynamic = "force-dynamic";
export const metadata = { title: "Téléconsultation", robots: { index: false } };

type J = { etablissement: string; medecin: string; prenom: string; heure: string; statut: string; ouverte: boolean; salle: string | null };

/** Page du patient (lien reçu par SMS) : la salle vidéo n'est ouverte qu'autour de l'heure prévue. */
export default async function Page({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const supabase = await createClient();
  const { data } = await supabase.rpc("teleconsultation_join", { p_token: token });
  const j = data as J | null;
  const heure = j ? new Date(j.heure).toLocaleString("fr-FR", { timeZone: "Africa/Dakar", dateStyle: "full", timeStyle: "short" }) : "";
  return (
    <main className="mx-auto flex min-h-screen max-w-4xl flex-col gap-4 px-4 py-6">
      {!j ? <p className="text-center" data-visio="invalide">Ce lien n&apos;est pas valide.</p> : (
        <>
          <header>
            <h1 className="text-xl font-bold">{j.etablissement}</h1>
            <p className="text-sm text-muted">Bonjour {j.prenom}. Téléconsultation avec {j.medecin}, {heure}.</p>
          </header>
          {j.statut === "annulee" ? <p className="rounded-lg bg-bg p-4" data-visio="annulee">Cette téléconsultation a été annulée. Contactez l&apos;établissement.</p>
            : j.statut === "terminee" ? <p className="rounded-lg bg-ok-soft p-4 text-ok" data-visio="terminee">Cette téléconsultation est terminée. Merci.</p>
            : !j.ouverte || !j.salle ? (
              <p className="rounded-lg bg-bg p-4" data-visio="fermee">
                La salle ouvre 15 minutes avant l&apos;heure prévue. Revenez sur ce lien à ce moment-là, dans un endroit calme, avec un téléphone chargé et une bonne connexion.
              </p>
            ) : (
              <>
                <p className="text-sm">Autorisez la caméra et le micro quand votre téléphone le demande. Le médecin vous rejoint à l&apos;heure prévue.</p>
                <iframe data-visio="salle" src={visioSrc(j.salle, j.prenom)} allow="camera; microphone; fullscreen; display-capture; autoplay"
                  className="h-[70vh] w-full rounded-xl border border-line" title="Salle de téléconsultation" />
              </>
            )}
          <p className="text-xs text-muted">La séance n&apos;est pas enregistrée. Ne partagez pas ce lien.</p>
        </>
      )}
    </main>
  );
}
