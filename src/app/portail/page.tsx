import { redirect } from "next/navigation";
import { appointmentServiceSlug } from "@/lib/public-services";
import { portalSession } from "@/lib/portal";
import { portalLogin } from "./actions";
import { getLang } from "@/lib/lang";
import { translator } from "@/lib/i18n";
import { LangSwitch } from "@/components/lang-switch";

export const dynamic = "force-dynamic";
export const metadata = { title: "Mon dossier — portail patient", robots: { index: false } };


export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const sp = await searchParams;
  const appointments = sp.vue === "rendez-vous";
  const service = appointments ? appointmentServiceSlug(sp.service) : null;
  const booking = appointments ? "?vue=rendez-vous" + (service ? `&service=${service}` : "") : "";
  if (await portalSession()) redirect("/portail/espace" + booking);
  const lang = await getLang(), tr = translator(lang);
  const err = sp.erreur === "identifiants" || sp.erreur === "bloque" || sp.erreur === "session" ? tr(`portail.err.${sp.erreur}`) : sp.erreur ? "Erreur." : null;
  return (
    <main className="mx-auto flex min-h-screen max-w-sm flex-col justify-center gap-5 px-4 py-8">
      <LangSwitch lang={lang} back={"/portail" + booking} />
      <div>
        <h1 className="text-2xl font-bold">{tr("portail.titre")}</h1>
        <p className="text-sm text-muted">{tr("portail.sous_titre")}</p>
      </div>
      {err && <p className="rounded-lg bg-danger-soft p-3 text-sm text-danger" data-erreur>{err}</p>}
      {sp.info === "deconnecte" && <p className="rounded-lg bg-ok-soft p-3 text-sm text-ok">{tr("portail.deconnecte")}</p>}
      <form action={portalLogin} className="flex flex-col gap-4 rounded-xl border border-line bg-surface p-5">
        {appointments && <input type="hidden" name="vue" value="rendez-vous" />}
        {service && <input type="hidden" name="service" value={service} />}
        <label className="flex flex-col gap-1 text-sm font-medium">{tr("portail.dossier")}
          <input name="file" required autoComplete="username" className="rounded-lg border border-line px-3 py-2 uppercase" placeholder="ex. P-000123" /></label>
        <label className="flex flex-col gap-1 text-sm font-medium">{tr("portail.code")}
          <input name="code" required autoComplete="current-password" className="rounded-lg border border-line px-3 py-2 font-mono uppercase tracking-widest" placeholder="XXXX-XXXX" /></label>
        <button className="rounded-lg bg-primary px-4 py-2 font-semibold text-white">{tr("portail.connexion")}</button>
      </form>
      <p className="text-xs text-muted">{tr("portail.aide_code")}</p>
    </main>
  );
}
