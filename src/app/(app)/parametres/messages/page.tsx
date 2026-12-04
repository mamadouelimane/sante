import Link from "next/link";
import { Badge, Card, Field, Input, Notice, Select, Textarea } from "@/components/ui";
import { Submit } from "@/components/submit";
import { createClient } from "@/lib/supabase/server";
import { getStaff } from "@/lib/session";
import { CARE_KINDS, PLACEHOLDERS, orangeSmsConfigured } from "@/lib/messaging";
import { saveMessaging, sendTestSms } from "./actions";

export const metadata = { title: "Rappels SMS et WhatsApp" };
const DEFAULT = "Bonjour {prenom}, rappel de votre rendez-vous le {date} à {heure} avec {medecin} à {etablissement}. En cas d'empêchement, appelez le {telephone}.";

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const sp = await searchParams;
  const staff = await getStaff();
  const supabase = await createClient();
  const { data: s } = await supabase.from("messaging_settings").select("*").maybeSingle();
  const template = s?.template ?? DEFAULT;
  const preview = template.replace("{prenom}", "Awa").replace("{date}", "21/11/2026").replace("{heure}", "09h30").replace("{medecin}", "Dr Ndiaye")
    .replace("{etablissement}", staff.clinic.name).replace("{telephone}", staff.clinic.phone ?? "");
  const token = !!process.env.GRAVITY_SMS_TOKEN;
  return (
    <div className="flex flex-col gap-6">
      {sp.ok && <Notice tone="ok">Réglages enregistrés.</Notice>}
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      {sp.essai && <Notice tone="ok">{sp.essai === "simule" ? "Essai simulé : aucun message n'est parti (mode simulation)." : "Message d'essai envoyé."}</Notice>}
      {!s && <Notice tone="info">Rappels pas encore activés : enregistrez ces réglages (la simulation permet d&apos;essayer sans envoyer de message).</Notice>}
      <Card title="Rappels de rendez-vous">
        <div className="mb-3 flex flex-wrap gap-2 text-sm"><Badge tone={token ? "ok" : "neutral"}>Jeton GRAVITY_SMS_TOKEN {token ? "présent" : "absent"}</Badge><Badge tone={orangeSmsConfigured() ? "ok" : "neutral"}>Identifiants Orange {orangeSmsConfigured() ? "présents" : "absents"}</Badge><Link className="text-primary" href="/rendez-vous/rappels">File des rappels</Link></div>
        <form action={saveMessaging} className="grid gap-3 sm:grid-cols-4">
          <Field label="Mode"><Select name="mode" defaultValue={s?.mode ?? "simulation"}><option value="simulation">Simulation (rien ne part)</option><option value="orange">API SMS Orange</option><option value="api">Passerelle d&apos;envoi</option><option value="desactive">Désactivé</option></Select></Field>
          <Field label="Canal"><Select name="channel" defaultValue={s?.channel ?? "sms"}><option value="sms">SMS</option><option value="whatsapp">WhatsApp</option></Select></Field>
          <Field label="Expéditeur (11 car.)"><Input name="sender" maxLength={11} defaultValue={s?.sender ?? ""} placeholder="CS RUFISQUE" /></Field>
          <Field label="Fenêtre (heures)" hint="La tâche passe chaque soir vers 17 h."><Input name="hours_before" type="number" min={2} max={72} defaultValue={s?.hours_before ?? 36} /></Field>
          <Field label="Adresse de la passerelle (agrégateur SMS ou WhatsApp Business)" className="sm:col-span-4"><Input name="endpoint" type="url" placeholder="https://…" defaultValue={s?.endpoint ?? ""} /></Field>
          <Field label="Message" hint={`Champs : ${PLACEHOLDERS.join(" ")}. Un SMS compte 160 caractères.`} className="sm:col-span-4"><Textarea name="template" rows={3} defaultValue={template} /></Field>
          <div className="rounded-lg bg-bg p-3 text-sm sm:col-span-4" data-apercu><b>Aperçu ({preview.length} caractères{preview.length > 160 ? `, ${Math.ceil(preview.length / 153)} SMS` : ""}) :</b> {preview}</div>
          <p className="text-xs text-muted sm:col-span-4">API SMS Orange : identifiants dans les variables d&apos;environnement du serveur <span className="font-mono">ORANGE_SMS_CLIENT_ID</span>, <span className="font-mono">ORANGE_SMS_CLIENT_SECRET</span> et le numéro expéditeur <span className="font-mono">ORANGE_SMS_SENDER</span> (contrat SMS Sénégal sur developer.orange.com). L&apos;adresse de passerelle ne sert pas dans ce mode.</p>
          <p className="font-mono text-xs text-muted sm:col-span-4">POST {"{adresse}"} {"{ to: \"+221…\", message, channel, sender }"} → 2xx {"{ id }"} ; 3 essais au plus par message.</p>
          <label className="flex items-center gap-2 text-sm sm:col-span-4" data-choix-canal><input type="checkbox" name="patient_channel_choice" value="1" defaultChecked={s?.patient_channel_choice ?? false} /> Laisser chaque patient choisir SMS ou WhatsApp depuis son espace (seulement si votre passerelle sait envoyer les deux) ; ses refus de rappels sont toujours respectés.</label>
          <fieldset className="grid gap-3 rounded-lg border border-line p-3 sm:col-span-4">
            <legend className="px-1 text-sm font-semibold">Satisfaction des patients</legend>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="satisfaction_enabled" value="1" defaultChecked={s?.satisfaction_enabled ?? false} /> Envoyer un questionnaire après chaque consultation terminée (le lendemain, une seule fois ; pas pour les dossiers protégés ni les patients ayant refusé les messages)</label>
            <Field label="Message" hint="Champs : {etablissement} {lien}"><Textarea name="satisfaction_template" rows={2} defaultValue={s?.satisfaction_template ?? "Merci de votre visite à {etablissement}. Votre avis nous aide à mieux vous soigner (1 minute) : {lien}"} /></Field>
          </fieldset>
          <fieldset className="grid gap-3 rounded-lg border border-line p-3 sm:col-span-4" data-rappels-soins>
            <legend className="px-1 text-sm font-semibold">Rappels de soins</legend>
            <p className="text-xs text-muted">Préparés chaque soir avec les rappels de rendez-vous, une seule fois par échéance. Les enfants sont joints par leur responsable légal ; le refus du patient est respecté.</p>
            {Object.entries(CARE_KINDS).map(([k, c]) => (
              <div key={k} className="grid gap-2 border-t border-line pt-3">
                <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="care_kinds" value={k} defaultChecked={(s?.care_kinds ?? []).includes(k)} /> {c.label}</label>
                <Field label="Message" hint={`Champs : ${c.placeholders}`}><Textarea name={c.field} rows={2} defaultValue={(s as Record<string, string> | null)?.[c.field] ?? ""} /></Field>
              </div>
            ))}
            <div className="grid grid-cols-2 gap-3 border-t border-line pt-3 sm:max-w-md">
              <Field label="Envoi à partir de (heure)"><Input name="send_from" type="number" min={0} max={23} defaultValue={s?.send_from ?? 8} /></Field>
              <Field label="Jusqu'à (heure)" hint="Heure de Dakar ; hors plage, les messages attendent"><Input name="send_until" type="number" min={1} max={24} defaultValue={s?.send_until ?? 20} /></Field>
            </div>
          </fieldset>
          <fieldset className="grid gap-3 rounded-lg border border-line p-3 sm:col-span-4" data-tour>
            <legend className="px-1 text-sm font-semibold">« Votre tour approche »</legend>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="turn_notice" value="1" defaultChecked={s?.turn_notice ?? false} /> Prévenir le patient quand il n’a plus que quelques personnes devant lui en consultation (une seule fois par passage)</label>
            <div className="grid gap-3 sm:grid-cols-4">
              <Field label="Places restantes"><Input name="turn_rank" type="number" min={1} max={10} defaultValue={s?.turn_rank ?? 2} /></Field>
              <Field label="Message" hint="Champs : {prenom} {etablissement} {telephone}" className="sm:col-span-3"><Textarea name="template_tour" rows={2} defaultValue={s?.template_tour ?? ""} /></Field>
            </div>
          </fieldset>
          <div><Submit>Enregistrer</Submit></div>
        </form>
      </Card>
      <Card title="Envoyer un message d'essai">
        <form action={sendTestSms} className="flex flex-wrap items-end gap-3" data-sms-test>
          <Field label="Numéro"><Input name="phone" placeholder="+221 77 000 00 00" required /></Field>
          <Submit variant="secondary">Envoyer l&apos;essai</Submit>
        </form>
        <p className="mt-2 text-xs text-muted">Le résultat est inscrit au journal des essais (Paramètres → Connecteurs nationaux).</p>
      </Card>
    </div>
  );
}
