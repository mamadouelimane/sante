import Link from "next/link";
import { Badge, Button, Notice, PageHeader, Select, Stat, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateTimeFr, fullName } from "@/lib/format";
import { MSG_STATUS } from "@/lib/messaging";
import { sendNow } from "./actions";

export const metadata = { title: "Rappels de rendez-vous" };
const KIND_LABEL: Record<string, string> = { confirmation_rdv: "Confirmation de rendez-vous", rappel_rdv: "Rappel de rendez-vous", satisfaction: "Questionnaire de satisfaction", rappel_vaccin: "Rappel de vaccin", rappel_cpn: "Rappel de consultation prénatale", rappel_suivi: "Rappel d'examen de suivi", resultat: "Résultats disponibles", reclamation: "Réclamation", echeance: "Échéance de paiement", releve: "Relevé de compte" };
const pct = (a: number, b: number) => (b ? `${Math.round((100 * a) / b)} %` : "—");

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "accueil", "direction"]);
  const sp = await searchParams;
  const supabase = await createClient();
  const status = Object.hasOwn(MSG_STATUS, sp.statut ?? "") ? sp.statut : "";
  const kind = Object.hasOwn(KIND_LABEL, sp.objet ?? "") ? sp.objet : "";
  const channel = sp.canal === "sms" || sp.canal === "whatsapp" ? sp.canal : "";
  let messages = supabase.from("outbound_messages")
    .select("id, kind, channel, to_phone, body, status, attempts, error, created_at, sent_at, patient_id, patient:patients(first_name, last_name, file_number), appt:appointments(start_at)")
    .eq("clinic_id", staff.clinic_id).order("created_at", { ascending: false }).limit(100);
  if (status) messages = messages.eq("status", status);
  if (kind) messages = messages.eq("kind", kind);
  if (channel) messages = messages.eq("channel", channel);
  const [{ data: msgs, error: messagesError }, { data: st }, { data: settings }] = await Promise.all([
    messages,
    supabase.rpc("reminder_stats", { p_days: 30 }),
    supabase.from("messaging_settings").select("mode, channel, hours_before").maybeSingle(),
  ]);
  const s = (st ?? {}) as Record<string, number>;
  type M = { id: string; kind: string; channel: string; to_phone: string; body: string; status: string; attempts: number; error: string | null; created_at: string; sent_at: string | null; patient_id: string | null; patient: { first_name: string; last_name: string; file_number: string } | null; appt: { start_at: string } | null };
  const mode = settings?.mode ?? "desactive";
  return (
    <>
      <PageHeader title="Rappels de rendez-vous" subtitle={`${settings?.channel === "whatsapp" ? "WhatsApp" : "SMS"} · ${mode === "simulation" ? "mode simulation (aucun message ne part)" : mode === "api" ? "envoi par la passerelle" : "désactivés"} · chaque soir pour les rendez-vous des ${settings?.hours_before ?? 36} heures suivantes`}
        actions={<>
          {can(staff, ["admin", "accueil"]) && mode !== "desactive" && <form action={sendNow}><Submit pendingText="Envoi…">Préparer et envoyer maintenant</Submit></form>}
          {can(staff, ["admin"]) && <Link className="text-sm text-primary" href="/parametres/messages">Réglages</Link>}
          <Link className="text-sm text-primary" href="/rendez-vous">Rendez-vous</Link>
        </>} />
      {sp.prepares && <Notice tone={Number(sp.echecs) > 0 ? "warn" : "ok"}>{sp.prepares} rappel(s) préparé(s) · {sp.envoyes} envoyé(s){Number(sp.simules) ? ` · ${sp.simules} simulé(s)` : ""}{Number(sp.echecs) ? ` · ${sp.echecs} échec(s), nouvel essai automatique (3 au plus)` : ""}{Number(sp.reportes) ? ` · ${sp.reportes} en attente : nous sommes hors de la plage d'envoi de l'établissement, ils partiront automatiquement à son ouverture` : ""}.</Notice>}
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      {mode === "desactive" && <Notice tone="info">Les rappels sont désactivés.{can(staff, ["admin"]) ? <> <Link className="text-primary" href="/parametres/messages">Les activer</Link></> : null}</Notice>}
      <div className="mb-6 grid gap-4 sm:grid-cols-4" data-stats>
        <Stat label="Rappels partis (30 j)" value={(s.envoyes ?? 0) + (s.simules ?? 0)} hint={`${s.envoyes ?? 0} envoyés · ${s.simules ?? 0} simulés · ${s.echecs ?? 0} échecs`} />
        <Stat label="Absences avec rappel" value={pct(s.absences_avec_rappel ?? 0, s.rdv_avec_rappel ?? 0)} hint={`${s.absences_avec_rappel ?? 0} sur ${s.rdv_avec_rappel ?? 0} rendez-vous`} />
        <Stat label="Absences sans rappel" value={pct(s.absences_sans_rappel ?? 0, s.rdv_sans_rappel ?? 0)} hint={`${s.absences_sans_rappel ?? 0} sur ${s.rdv_sans_rappel ?? 0} rendez-vous`} />
        <Stat label="Patients ayant refusé les rappels" value={s.patients_refus ?? 0} />
      </div>
      <h2 className="mb-3 text-lg font-bold">Suivi des communications</h2>
      <form className="mb-4 flex flex-wrap items-end gap-3" aria-label="Filtres des communications">
        <label className="grid gap-1 text-sm">Statut<Select name="statut" defaultValue={status}>
          <option value="">Tous</option>{Object.entries(MSG_STATUS).map(([value, item]) => <option key={value} value={value}>{item.label}</option>)}
        </Select></label>
        <label className="grid gap-1 text-sm">Canal<Select name="canal" defaultValue={channel}>
          <option value="">Tous</option><option value="sms">SMS</option><option value="whatsapp">WhatsApp</option>
        </Select></label>
        <label className="grid gap-1 text-sm">Objet<Select name="objet" defaultValue={kind}>
          <option value="">Tous</option>{Object.entries(KIND_LABEL).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </Select></label>
        <Button type="submit" variant="secondary">Filtrer</Button>
        <Link href="/rendez-vous/rappels?statut=echec" className="text-sm text-primary underline">Voir les échecs</Link>
      </form>
      {messagesError && <Notice tone="danger">Le journal des communications est indisponible.</Notice>}
      <Table head={["Préparé le", "Patient", "Objet", "Canal", "Numéro", "Message", "Statut"]} empty="Aucune communication dans cette vue.">
        {((msgs ?? []) as unknown as M[]).map((m) => (
          <tr key={m.id} data-message={m.status}>
            <Td>{dateTimeFr(m.created_at)}</Td>
            <Td>{m.patient_id ? <Link className="text-primary" href={`/patients/${m.patient_id}`}>{m.patient ? fullName(m.patient) : "—"}</Link> : "—"}</Td>
            <Td data-kind={m.kind}>{KIND_LABEL[m.kind] ? <span className="text-muted">{KIND_LABEL[m.kind]}</span> : m.appt ? dateTimeFr(m.appt.start_at) : "—"}</Td>
            <Td>{m.channel === "whatsapp" ? "WhatsApp" : m.channel === "sms" ? "SMS" : m.channel}</Td>
            <Td className="font-mono text-xs">{m.to_phone}</Td>
            <Td className="max-w-md text-xs text-muted">{m.body}</Td>
            <Td><Badge tone={MSG_STATUS[m.status]?.tone}>{MSG_STATUS[m.status]?.label}</Badge>{m.sent_at && <span className="block text-xs text-muted">{dateTimeFr(m.sent_at)}</span>}{m.error ? <span className="block text-xs text-danger">{m.error}{m.attempts ? ` (essai ${m.attempts})` : ""}</span> : null}</Td>
          </tr>
        ))}
      </Table>
    </>
  );
}
