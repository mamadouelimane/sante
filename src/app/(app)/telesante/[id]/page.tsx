import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, Card, Field, LinkButton, Notice, PageHeader } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateTimeFr } from "@/lib/format";
import { TC_STATUS, roomOpen, visioSrc } from "@/lib/telehealth";
import { teleconsultationAction } from "../actions";

export const metadata = { title: "Téléconsultation" };

const OK: Record<string, string> = { planifiee: "Téléconsultation planifiée.", demarrer: "Séance démarrée : la consultation est ouverte dans le dossier.", terminer: "Séance terminée.", annuler: "Téléconsultation annulée.", absent: "Absence enregistrée." };

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "medecin", "infirmier", "accueil"]);
  const { id } = await params;
  const sp = await searchParams;
  const supabase = await createClient();
  const { data: t } = await supabase.from("teleconsultations")
    .select("*, patient:patients(id, first_name, last_name, file_number, phone), doctor:profiles!teleconsultations_doctor_id_fkey(id, full_name)").eq("id", id).maybeSingle();
  if (!t) notFound();
  const { data: sms } = await supabase.from("outbound_messages").select("status, to_phone, created_at").eq("kind", "teleconsultation").eq("patient_id", t.patient_id).like("body", `%${t.patient_token}`).maybeSingle();
  const mine = t.doctor_id === staff.id || staff.role === "admin";
  const link = `/visio/${t.patient_token}`;
  const st = TC_STATUS[t.status];
  return (
    <>
      <PageHeader title={`Téléconsultation — ${t.patient.first_name} ${t.patient.last_name}`} subtitle={`${dateTimeFr(t.scheduled_at)} · ${t.duration_min} min · ${t.doctor.full_name} · ${t.reason}`}
        actions={<Link className="text-sm text-primary underline" href={`/patients/${t.patient.id}`}>Dossier du patient</Link>} />
      {sp.ok && OK[sp.ok] && <div className="mb-4"><Notice tone="ok">{OK[sp.ok]}</Notice></div>}
      {sp.erreur && <div className="mb-4"><Notice tone="danger">{sp.erreur}</Notice></div>}
      <div className="mb-4 flex flex-wrap items-center gap-2 text-sm">
        <Badge tone={st.tone}>{st.label}</Badge>
        {t.consent && <Badge tone="ok">Consentement recueilli le {dateTimeFr(t.consent_at)}</Badge>}
        {!can(staff, ["admin", "accueil"]) ? null : sms ? <Badge tone="info">SMS {sms.status === "a_envoyer" ? "en attente d'envoi" : sms.status === "envoye" ? "envoyé" : sms.status} au {sms.to_phone}</Badge> : <Badge tone="neutral">Lien non envoyé par SMS</Badge>}
      </div>
      <Card title="Lien du patient" className="mb-6">
        <p className="text-sm">À transmettre au patient s&apos;il n&apos;a pas reçu le SMS : <code className="break-all rounded bg-bg px-1" data-lien>{link}</code></p>
        <p className="mt-1 text-xs text-muted">La salle s&apos;ouvre 15 minutes avant l&apos;heure prévue et se ferme 2 heures après.</p>
      </Card>

      {t.status === "planifiee" && (
        <Card title="Démarrer la séance" className="mb-6">
          {mine ? (
            <form action={teleconsultationAction.bind(null, t.id, "demarrer")} className="flex flex-col gap-3">
              <label className="flex items-start gap-2 text-sm">
                <input type="checkbox" name="consent" className="mt-1 h-4 w-4" />
                <span>Le patient (ou son représentant) a été informé du déroulement de la téléconsultation, de ses limites (pas d&apos;examen physique) et accepte qu&apos;elle ait lieu.</span>
              </label>
              <div><Submit>Démarrer la téléconsultation</Submit></div>
            </form>
          ) : <p className="text-sm text-muted">Seul {t.doctor.full_name} peut démarrer cette séance.</p>}
          {can(staff, ["admin", "medecin", "accueil"]) && (
            <form className="mt-4 flex flex-wrap gap-2 border-t border-line pt-4">
              <input name="notes" placeholder="Motif (facultatif)" className="rounded-lg border border-line px-3 py-2 text-sm" />
              <Submit variant="secondary" formAction={teleconsultationAction.bind(null, t.id, "annuler")}>Annuler la téléconsultation</Submit>
              {Date.now() > new Date(t.scheduled_at).getTime() && <Submit variant="secondary" formAction={teleconsultationAction.bind(null, t.id, "absent")}>Patient absent</Submit>}
            </form>
          )}
        </Card>
      )}

      {t.status === "en_cours" && (
        <div className="grid gap-6 xl:grid-cols-3">
          <Card title="Salle vidéo" className="xl:col-span-2">
            {mine && roomOpen(t.scheduled_at)
              ? <iframe data-salle src={visioSrc(t.room, t.doctor.full_name)} allow="camera; microphone; fullscreen; display-capture; autoplay" className="h-[60vh] w-full rounded-xl border border-line" title="Salle de téléconsultation" />
              : <p className="text-sm text-muted">{mine ? "La salle est fermée (plus de 2 h après l'heure prévue)." : "Salle réservée au médecin."}</p>}
          </Card>
          <Card title="Consultation">
            <p className="mb-3 text-sm">Prescriptions, examens et diagnostics se saisissent dans la consultation ouverte pour cette séance.</p>
            {t.visit_id && <LinkButton variant="secondary" href={`/opd/${t.visit_id}`}>Ouvrir la consultation</LinkButton>}
            {mine && (
              <form action={teleconsultationAction.bind(null, t.id, "terminer")} className="mt-4 flex flex-col gap-3">
                <Field label="Notes de la séance"><textarea name="notes" rows={5} className="rounded-lg border border-line px-3 py-2 text-sm" placeholder="Qualité de la liaison, examen limité, conduite à tenir…" /></Field>
                <div><Submit>Terminer la séance</Submit></div>
              </form>
            )}
          </Card>
        </div>
      )}
      {["terminee", "annulee", "absent"].includes(t.status) && (
        <Card title="Compte rendu">
          <p className="text-sm">{t.status === "terminee" ? `Séance du ${dateTimeFr(t.started_at)} au ${dateTimeFr(t.ended_at)}.` : st.label}{t.cancel_reason ? ` — ${t.cancel_reason}` : ""}</p>
          {t.notes && <p className="mt-2 whitespace-pre-line text-sm" data-notes>{t.notes}</p>}
          {t.visit_id && <Link className="mt-3 inline-block text-sm text-primary underline" href={`/opd/${t.visit_id}`}>Consultation associée</Link>}
        </Card>
      )}
    </>
  );
}
