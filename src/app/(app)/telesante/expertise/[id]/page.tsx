import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, Card, Field, Notice, PageHeader, Select } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateTimeFr } from "@/lib/format";
import { EX_STATUS, RECOMMENDATION, caseLabel, type ExSnapshot } from "@/lib/telehealth";
import { answerExpertise, cancelExpertise } from "../../actions";

export const metadata = { title: "Télé-expertise" };
const OK: Record<string, string> = { envoyee: "Demande envoyée : l'établissement sollicité est prévenu.", prendre: "Demande prise en charge.", repondre: "Avis envoyé à l'établissement demandeur.", refuser: "Refus envoyé.", annulee: "Demande annulée." };

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "medecin", "infirmier"]);
  const { id } = await params;
  const sp = await searchParams;
  const supabase = await createClient();
  const { data: e } = await supabase.from("expertise_requests").select("*, patient:patients(id, first_name, last_name, file_number)").eq("id", id).maybeSingle();
  if (!e) notFound();
  const s = e.patient_snapshot as ExSnapshot;
  const st = EX_STATUS[e.status];
  const incoming = e.direction === "entrante";
  const open = ["envoyee", "en_cours"].includes(e.status);
  return (
    <>
      <PageHeader title={`Télé-expertise n° ${e.number} — ${e.specialty}`}
        subtitle={`${incoming ? "Demandée par" : "Adressée à"} ${e.facility_name} · ${dateTimeFr(e.requested_at)}${e.requested_by_name ? ` · ${e.requested_by_name}` : ""}`} />
      {sp.ok && OK[sp.ok] && <div className="mb-4"><Notice tone="ok">{OK[sp.ok]}</Notice></div>}
      {sp.erreur && <div className="mb-4"><Notice tone="danger">{sp.erreur}</Notice></div>}
      <div className="mb-4 flex flex-wrap gap-2"><Badge tone={st.tone}>{st.label}</Badge>{e.urgency === "urgente" && <Badge tone="danger">Urgent</Badge>}
        <Badge tone={e.identity_shared ? "warn" : "neutral"}>{e.identity_shared ? "Identité transmise (consentement)" : "Cas anonymisé"}</Badge></div>
      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Le cas">
          <p className="font-semibold" data-cas>{caseLabel(s)}</p>
          {!incoming && e.patient && <Link className="text-sm text-primary underline" href={`/patients/${e.patient.id}`}>Dossier {e.patient.file_number}</Link>}
          {s.allergies?.length ? <p className="mt-1 text-sm text-danger">Allergies : {s.allergies.join(", ")}</p> : null}
          <h3 className="mt-4 text-sm font-semibold">Question</h3><p className="whitespace-pre-line text-sm" data-question>{e.question}</p>
          {e.clinical_summary && <><h3 className="mt-4 text-sm font-semibold">Résumé clinique</h3><p className="whitespace-pre-line text-sm">{e.clinical_summary}</p></>}
        </Card>
        <Card title="Avis du spécialiste">
          {e.status === "repondue" ? (
            <div data-avis>
              <p className="mb-2 text-sm text-muted">{e.answered_by_name} — {dateTimeFr(e.answered_at)}</p>
              <p className="whitespace-pre-line text-sm">{e.answer}</p>
              <p className="mt-3 text-sm font-semibold">Conduite à tenir : {RECOMMENDATION[e.recommendation] ?? e.recommendation}</p>
              {!incoming && e.recommendation === "teleconsultation" && e.patient && <Link className="mt-2 inline-block text-sm text-primary underline" href={`/telesante/nouvelle?patient=${e.patient.id}`}>Planifier une téléconsultation</Link>}
              {!incoming && e.recommendation === "referer" && e.patient && <Link className="mt-2 inline-block text-sm text-primary underline" href={`/references/nouvelle?patient=${e.patient.id}`}>Rédiger la référence</Link>}
            </div>
          ) : e.status === "refusee" ? <p className="text-sm text-danger">Refusée par {e.answered_by_name} : {e.refusal_reason}</p>
            : e.status === "annulee" ? <p className="text-sm text-muted">Demande annulée.</p>
            : incoming && can(staff, ["admin", "medecin"]) ? (
              <>
                {e.status === "envoyee" && <form action={answerExpertise.bind(null, e.id, "prendre")} className="mb-4"><Submit variant="secondary">Je prends la demande</Submit></form>}
                {e.taken_by_name && <p className="mb-3 text-sm text-muted">Pris en charge par {e.taken_by_name}.</p>}
                <form className="flex flex-col gap-3">
                  <Field label="Votre avis"><textarea name="answer" rows={7} className="rounded-lg border border-line px-3 py-2 text-sm" /></Field>
                  <Field label="Conduite à tenir"><Select name="recommendation" defaultValue="avis">{Object.entries(RECOMMENDATION).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Field>
                  <div className="flex flex-wrap gap-2">
                    <Submit formAction={answerExpertise.bind(null, e.id, "repondre")}>Envoyer l&apos;avis</Submit>
                    <Submit variant="secondary" formAction={answerExpertise.bind(null, e.id, "refuser")}>Refuser (motif dans le champ avis)</Submit>
                  </div>
                </form>
              </>
            ) : (
              <>
                <p className="text-sm text-muted">En attente de l&apos;avis{e.taken_by_name ? ` (pris en charge par ${e.taken_by_name})` : ""}.</p>
                {!incoming && open && <form action={cancelExpertise.bind(null, e.id)} className="mt-4"><Submit variant="secondary">Annuler la demande</Submit></form>}
              </>
            )}
        </Card>
      </div>
    </>
  );
}
