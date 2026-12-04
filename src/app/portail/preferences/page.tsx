import Link from "next/link";
import { redirect } from "next/navigation";
import { createServiceClient } from "@/lib/supabase/server";
import { portalSession } from "@/lib/portal";
import { PortalNav } from "@/components/portal-nav";
import { savePrefs } from "./actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Mes préférences de contact — portail patient", robots: { index: false } };
const card = "rounded-xl border border-line bg-surface p-4";

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const s = await portalSession();
  if (!s) redirect("/portail?erreur=session");
  const sp = await searchParams;
  const db = createServiceClient();
  const [{ data: pr }, { data: set }, { data: p }] = await Promise.all([
    db.from("patient_contact_prefs").select("*").eq("patient_id", s.patient_id).maybeSingle(),
    db.from("messaging_settings").select("patient_channel_choice, mode, care_kinds").eq("clinic_id", s.clinic_id).maybeSingle(),
    db.from("patients").select("phone, reminders_opt_out").eq("id", s.patient_id).single(),
  ]);
  const off = p?.reminders_opt_out ?? false;
  return (
    <main className="mx-auto max-w-xl p-4 pb-24">
      <div className="mb-4 flex items-center justify-between"><h1 className="text-xl font-bold">Mes préférences de contact</h1><Link className="text-sm text-primary" href="/portail/espace">← Mon espace</Link></div>
      {sp.ok && <p className="mb-3 rounded-lg bg-ok/10 p-3 text-sm" data-prefs-ok>Vos préférences sont enregistrées.</p>}
      {sp.erreur && <p className="mb-3 rounded-lg bg-danger/10 p-3 text-sm">Enregistrement impossible, réessayez.</p>}
      <form action={savePrefs} className={`${card} flex flex-col gap-4 text-sm`} data-form-prefs>
        <p>Les messages sont envoyés au <b>{p?.phone ?? "numéro inconnu"}</b>. Pour le changer, adressez-vous à l&apos;accueil.</p>
        {set?.patient_channel_choice ? (
          <fieldset><legend className="mb-1 font-semibold">Recevoir les messages par</legend>
            <label className="mr-4"><input type="radio" name="channel" value="sms" defaultChecked={(pr?.channel ?? "sms") === "sms"} /> SMS</label>
            <label><input type="radio" name="channel" value="whatsapp" defaultChecked={pr?.channel === "whatsapp"} /> WhatsApp</label></fieldset>
        ) : <p className="text-muted">L&apos;établissement envoie ses messages par un seul canal ; le choix entre SMS et WhatsApp n&apos;est pas proposé.</p>}
        <fieldset className="flex flex-col gap-1"><legend className="mb-1 font-semibold">Je souhaite recevoir</legend>
          <label><input type="checkbox" name="appointment_reminders" defaultChecked={!off && (pr?.appointment_reminders ?? true)} /> Le rappel de mes rendez-vous</label>
          <label><input type="checkbox" name="care_reminders" defaultChecked={!off && (pr?.care_reminders ?? true)} /> Les rappels de vaccins, consultations prénatales et suivis</label>
          <label><input type="checkbox" name="results_notice" defaultChecked={!off && (pr?.results_notice ?? true)} /> L&apos;avis de disponibilité de mes résultats</label>
        </fieldset>
        <label className="font-semibold"><input type="checkbox" name="none" defaultChecked={off} /> Ne plus recevoir aucun message automatique</label>
        <div><button className="rounded-lg bg-primary px-4 py-2 font-semibold text-white">Enregistrer</button></div>
      </form>
      <PortalNav active="accueil" />
    </main>
  );
}
