import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, Card, Field, Input, LinkButton, Notice, PageHeader, Textarea } from "@/components/ui";
import { Submit } from "@/components/submit";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { logAccess } from "@/lib/refs";
import { age, dateFr, fcfa, fullName } from "@/lib/format";
import { IMAGING_STATUS, LAB_STATUS, OPD_STATUS } from "@/lib/labels";
import { CLINICAL } from "@/lib/types";
import { saveConsultation } from "../actions";
import { DiagnosesPanel, IcdDatalist } from "@/components/diagnoses-panel";
import { ClinicalAssistant } from "@/components/clinical-assistant";
import { ActsPanel } from "@/components/acts-panel";
import { Dictation } from "@/components/dictation";
import { ScribePanel } from "@/components/scribe-panel";
import { VisitPrepCard } from "@/components/visit-prep-card";
import { aiOn, getAi } from "@/lib/ai-settings";

const VITALS: [string, string, string][] = [
  ["ta", "Tension (mmHg)", "120/80"], ["temperature", "Température (°C)", "37,2"], ["pouls", "Pouls (bpm)", "72"],
  ["spo2", "SpO₂ (%)", "98"], ["poids", "Poids (kg)", "70"], ["taille", "Taille (cm)", "170"], ["glycemie", "Glycémie (g/L)", "1,0"],
];
const OK: Record<string, string> = { enregistre: "Consultation enregistrée.", examens: "Consultation enregistrée et examens demandés au laboratoire.", diagnostic: "Diagnostic ajouté.", diagnostic_maj: "Diagnostic mis à jour.", suggestion_ecartee: "Suggestion écartée : elle ne sera plus proposée pour cette consultation.", acte: "Acte tracé.", acte_annule: "Acte annulé.", avis_synthese: "Merci, votre avis sur la synthèse est enregistré.", mdo: "Diagnostic ajouté. Maladie à déclaration obligatoire : une fiche de notification est ouverte dans Surveillance et la direction est alertée." };

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(CLINICAL);
  const { id } = await params;
  const sp = await searchParams;
  const supabase = await createClient();
  const aiS = await getAi(supabase);
  const dictee = aiOn(aiS, "dictee");
  const scribe = aiOn(aiS, "scribe") && ["admin", "medecin"].includes(staff.role);
  const { data: v } = await supabase.from("opd_visits")
    .select("id, status, reason, visit_date, appointment_id, patient:patients(id, first_name, last_name, file_number, sex, birth_date, phone), doctor:profiles(full_name)")
    .eq("id", id).maybeSingle();
  if (!v) notFound();
  type P = { id: string; first_name: string; last_name: string; file_number: string; sex: string | null; birth_date: string | null; phone: string | null };
  const patient = v.patient as unknown as P;
  const doctor = v.doctor as unknown as { full_name: string } | null;
  const [{ data: note }, { data: tests }, { data: orders }, { data: imaging }, { data: history }] = await Promise.all([
    supabase.from("opd_notes").select("*").eq("visit_id", id).maybeSingle(),
    supabase.from("lab_tests").select("id, name, price").eq("active", true).order("name"),
    supabase.from("lab_orders").select("id, status, items:lab_order_items(test_name)").eq("visit_id", id),
    supabase.from("imaging_orders").select("id, exam_name, status").eq("visit_id", id).order("created_at"),
    supabase.from("opd_visits").select("id, visit_date, notes:opd_notes(diagnosis)").eq("patient_id", patient.id).neq("id", id).eq("status", "terminee").order("visit_date", { ascending: false }).limit(5),
  ]);
  const vit = (note?.vitals ?? {}) as Record<string, string>;
  const save = saveConsultation.bind(null, id);
  const done = v.status === "terminee";

  await logAccess(patient.id, "consultation", id);
  return (
    <>
      <PageHeader
        title={`Consultation — ${fullName(patient)}`}
        subtitle={`${patient.file_number} · ${patient.sex ?? ""} ${age(patient.birth_date) !== null ? `· ${age(patient.birth_date)} ans` : ""} · ${dateFr(v.visit_date)} · ${doctor?.full_name ?? "médecin non attribué"}`}
        actions={<>
          <Badge tone={OPD_STATUS[v.status]?.tone}>{OPD_STATUS[v.status]?.label}</Badge>
          {note?.prescription && <LinkButton variant="secondary" href={`/opd/${id}/ordonnance`}>Imprimer l&apos;ordonnance</LinkButton>}
          <LinkButton variant="secondary" href={`/patients/${patient.id}`}>Dossier patient</LinkButton>
          <LinkButton variant="secondary" href={`/specialites?patient=${patient.id}&visite=${id}`}>Examen spécialisé</LinkButton>
          {(staff.role === "medecin" || staff.role === "admin") && <LinkButton variant="secondary" href={`/lits/demande?patient=${patient.id}&origine=consultation`}>Demander un lit</LinkButton>}
          {(staff.role === "medecin" || staff.role === "admin") && <LinkButton variant="secondary" href={`/comptes-rendus/nouveau?patient=${patient.id}&visite=${id}`}>Compte rendu</LinkButton>}
          {(staff.role === "medecin" || staff.role === "admin") && <LinkButton href={`/prescriptions/nouvelle?patient=${patient.id}&visite=${id}`}>Ordonnance structurée</LinkButton>}
        </>}
      />
      {sp.ok && <Notice tone="ok">{OK[sp.ok]}</Notice>}
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      {v.reason && <Notice tone="info">Motif : {v.reason}</Notice>}

      <IcdDatalist />
      <div className="mb-6 grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2"><DiagnosesPanel patientId={patient.id} visitId={id} back={`/opd/${id}`} /></div>
        <ActsPanel patientId={patient.id} visitId={id} back={`/opd/${id}`} edit={["admin", "medecin", "infirmier"].includes(staff.role)} />
        <ClinicalAssistant patientId={patient.id} visitId={id} back={`/opd/${id}`} editable={!done || staff.role === "medecin" || staff.role === "admin"}
          text={[v.reason, note?.notes, note?.diagnosis].filter(Boolean).join(". ")} />
        <VisitPrepCard patientId={patient.id} appointmentId={v.appointment_id} day={String(v.visit_date).slice(0, 10)} back={`/opd/${id}`} />
        {scribe && !done && <ScribePanel ctx={{ patientId: patient.id, visitId: id, admissionId: null, back: `/opd/${id}` }} />}
      </div>
      <form action={save} className="grid gap-6 lg:grid-cols-3">
        <div className="flex flex-col gap-6 lg:col-span-2">
          <Card title="Constantes">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {VITALS.map(([k, label, ph]) => (
                <Field key={k} label={label}><Input name={`v_${k}`} defaultValue={vit[k] ?? ""} placeholder={ph} /></Field>
              ))}
            </div>
          </Card>
          <Card title="Examen clinique">
            <div className="flex flex-col gap-4">
              <Field label="Observations"><Textarea name="notes" defaultValue={note?.notes ?? ""} rows={5} /></Field>
              {dictee && <Dictation target="notes" label="observation" />}
              <Field label="Diagnostic en clair (complément)" hint="Le diagnostic codé CIM-10 se saisit dans le cadre ci-dessus."><Input name="diagnosis" defaultValue={note?.diagnosis ?? ""} /></Field>
              <Field label="Ordonnance" hint="Un médicament par ligne : nom, dosage, posologie, durée"><Textarea name="prescription" defaultValue={note?.prescription ?? ""} rows={5} /></Field>
            </div>
          </Card>
          <div className="flex flex-wrap gap-3">
            <Submit name="finish" value="0" variant="secondary">Enregistrer</Submit>
            {!done && <Submit name="finish" value="1">Enregistrer et terminer</Submit>}
          </div>
        </div>
        <div className="flex flex-col gap-6">
          <Card title="Demander des examens">
            {(tests ?? []).length === 0 ? (
              <p className="text-sm text-muted">Aucun examen au catalogue. <Link className="text-primary" href="/parametres/examens">Ajouter des examens</Link></p>
            ) : (
              <div className="flex max-h-72 flex-col gap-2 overflow-y-auto">
                {(tests ?? []).map((t) => (
                  <label key={t.id} className="flex items-center justify-between gap-2 text-sm">
                    <span className="flex items-center gap-2"><input type="checkbox" name="lab_test" value={t.id} className="h-4 w-4 accent-[var(--color-primary)]" />{t.name}</span>
                    <span className="whitespace-nowrap text-xs text-muted">{fcfa(t.price)}</span>
                  </label>
                ))}
              </div>
            )}
            {(orders ?? []).length > 0 && (
              <ul className="mt-4 flex flex-col gap-2 border-t border-line pt-3 text-sm">
                {(orders as unknown as { id: string; status: string; items: { test_name: string }[] }[]).map((o) => (
                  <li key={o.id} className="flex items-center justify-between gap-2">
                    <Link className="text-primary" href={`/labo/${o.id}`}>{o.items.map((i) => i.test_name).join(", ")}</Link>
                    <Badge tone={LAB_STATUS[o.status]?.tone}>{LAB_STATUS[o.status]?.label}</Badge>
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <Card title="Imagerie">
            <Link className="text-sm font-semibold text-primary" href={`/imagerie/nouvelle?patient=${patient.id}&visit=${id}`}>+ Demander une radio, une échographie, un scanner…</Link>
            {(imaging ?? []).length > 0 && (
              <ul className="mt-3 flex flex-col gap-2 border-t border-line pt-3 text-sm">
                {(imaging ?? []).map((o) => (
                  <li key={o.id} className="flex items-center justify-between gap-2">
                    <Link className="text-primary" href={`/imagerie/${o.id}`}>{o.exam_name}</Link>
                    <Badge tone={IMAGING_STATUS[o.status]?.tone}>{IMAGING_STATUS[o.status]?.label}</Badge>
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <Card title="Antécédents récents">
            {(history ?? []).length === 0 ? <p className="text-sm text-muted">Première consultation.</p> : (
              <ul className="flex flex-col gap-2 text-sm">
                {(history as unknown as { id: string; visit_date: string; notes: { diagnosis: string | null } | null }[]).map((h) => (
                  <li key={h.id}><Link className="text-primary" href={`/opd/${h.id}`}>{dateFr(h.visit_date)}</Link> — {h.notes?.diagnosis ?? "sans diagnostic"}</li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </form>
    </>
  );
}
