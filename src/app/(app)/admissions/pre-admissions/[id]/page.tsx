import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, Card, Input, LinkButton, Notice, PageHeader } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, dateTimeFr, fullName } from "@/lib/format";
import { PRE_KIND, PRE_STATUS, readiness } from "@/lib/preadmission";
import { cancelPreAdmission, markReady, reviewPortalPreparation, toggleItem } from "../actions";

export const metadata = { title: "Pré-admission" };
const OK: Record<string, string> = { examinee: "Déclaration du portail examinée.", cree: "Venue programmée. Complétez le dossier avant la date prévue.", prete: "Dossier prêt : le patient peut être admis à son arrivée.", annulee: "Pré-admission annulée." };

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "medecin", "infirmier", "accueil", "caisse", "direction"]);
  const { id } = await params;
  const sp = await searchParams;
  const supabase = await createClient();
  const { data: pre } = await supabase.from("pre_admissions").select("id, patient_id, planned_on, kind, reason, expected_days, checklist, notes, status, admission_id, cancel_reason, created_at, patient:patients(first_name, last_name, file_number, phone, allergies), ward:wards(id, name), doctor:profiles!pre_admissions_doctor_id_fkey(full_name)").eq("id", id).maybeSingle();
  if (!pre) notFound();
  const p = pre.patient as unknown as { first_name: string; last_name: string; file_number: string; phone: string | null; allergies: string[] | null };
  const ward = pre.ward as unknown as { id: string; name: string } | null;
  const r = await readiness(pre as { id: string; patient_id: string; kind: string; checklist: Record<string, boolean> | null });
  const open = pre.status === "prevue" || pre.status === "prete";
  const write = can(staff, ["admin", "medecin", "infirmier", "accueil"]) && open;
  const { data: response, error: responseError } = can(staff, ["admin", "medecin", "infirmier", "accueil"])
    ? await supabase.from("preadmission_portal_responses")
      .select("identity_document_ready, coverage_document_ready, submitted_at, reviewed_at")
      .eq("pre_admission_id", id).maybeSingle()
    : { data: null, error: null };
  const documents = can(staff, ["admin", "medecin", "infirmier", "accueil"])
    ? await supabase.from("preadmission_portal_documents").select("kind, attachment_id").eq("pre_admission_id", id)
    : null;
  const done = r.items.filter((i) => i.ok).length;

  return (
    <>
      <PageHeader title={`${PRE_KIND[pre.kind]} — ${dateFr(pre.planned_on)}`} subtitle={`${fullName(p)} · ${p.file_number}${p.phone ? ` · ${p.phone}` : ""} · ${pre.reason}${pre.expected_days ? ` · ${pre.expected_days} jour(s) prévus` : ""}`}
        actions={<>
          <Badge tone={PRE_STATUS[pre.status]?.tone}>{PRE_STATUS[pre.status]?.label}</Badge>
          {open && can(staff, ["admin", "medecin", "infirmier", "accueil"]) && <LinkButton href={`/admissions/nouvelle?patient=${pre.patient_id}&motif=${encodeURIComponent(pre.reason)}`}>Admettre le patient</LinkButton>}
          {pre.admission_id && <LinkButton variant="secondary" href={`/admissions/${pre.admission_id}`}>Voir le séjour</LinkButton>}
          <Link className="text-sm text-primary" href="/admissions/pre-admissions">Pré-admissions</Link>
        </>} />
      {sp.ok && <Notice tone="ok">{OK[sp.ok] ?? "Enregistré."}</Notice>}
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      {(p.allergies ?? []).length > 0 && <Notice tone="danger"><b>Allergies :</b> {(p.allergies ?? []).join(", ")}</Notice>}
      {pre.status === "annulee" && <Notice tone="info">Annulée : {pre.cancel_reason}</Notice>}
      {responseError && <Notice tone="danger">Déclaration du portail indisponible.</Notice>}
      {documents?.error && <Notice tone="danger">Justificatifs du portail indisponibles.</Notice>}
      {!!documents?.data?.length && <Card title="Justificatifs déposés" className="mb-6">
        <ul className="space-y-1 text-sm">{documents.data.map((doc) => <li key={doc.attachment_id}>
          <a className="text-primary underline" href={`/api/pieces/${doc.attachment_id}`} download>
            {doc.kind === "identity" ? "Télécharger la pièce d’identité" : "Télécharger le justificatif de prise en charge"}
          </a>
        </li>)}</ul>
      </Card>}
      {response && <Card title="Pièces déclarées sur le portail" className="mb-6">
        <p className="text-sm text-muted">Déclaration du {dateTimeFr(response.submitted_at)}. Vérifiez les pièces lors de la venue.</p>
        <ul className="my-2 space-y-1 text-sm">
          <li>Pièce d’identité · {response.identity_document_ready ? "Prévue" : "À clarifier"}</li>
          <li>Justificatif de prise en charge · {response.coverage_document_ready ? "Prévu" : "À clarifier"}</li>
        </ul>
        {response.reviewed_at ? <p className="text-sm">Examinée le {dateTimeFr(response.reviewed_at)}.</p>
          : write && <form action={reviewPortalPreparation.bind(null, id, response.submitted_at)}>
            <Submit variant="secondary">Marquer la déclaration examinée</Submit>
          </form>}
      </Card>}

      <Card title={`Dossier de pré-admission — ${done}/${r.items.length}`} className="mb-6">
        <ul className="flex flex-col divide-y divide-line" data-checklist>
          {r.items.map((i) => (
            <li key={i.key} className="flex flex-wrap items-center gap-3 py-2 text-sm" data-item={i.key} data-ok={i.ok ? "1" : "0"}>
              <span className={`grid h-6 w-6 place-items-center rounded-full text-xs font-bold ${i.ok ? "bg-ok-soft text-ok" : i.required ? "bg-danger-soft text-danger" : "bg-bg text-muted"}`}>{i.ok ? "✓" : i.required ? "!" : "–"}</span>
              <span className="flex-1"><b>{i.label}</b>{!i.required && <span className="text-muted"> (recommandé)</span>}<span className="block text-muted">{i.detail}</span></span>
              {i.href && open && !i.ok && <Link className="text-primary" href={i.href}>Compléter</Link>}
              {write && ["consignes", "lit"].includes(i.key) && (
                <form action={toggleItem.bind(null, id, i.key, !i.ok)}><Submit variant={i.ok ? "ghost" : "secondary"} className="px-3 py-1 text-xs" pendingText="…">{i.ok ? "Annuler" : "Fait"}</Submit></form>
              )}
            </li>
          ))}
        </ul>
        {write && pre.status === "prevue" && (
          <form action={markReady.bind(null, id)} className="mt-4"><Submit disabled={!r.ready}>{r.ready ? "Marquer le dossier prêt" : `${r.missing.length} élément(s) obligatoire(s) manquant(s)`}</Submit></form>
        )}
      </Card>

      <Card title="Informations">
        <dl className="grid gap-2 text-sm sm:grid-cols-2">
          <div><dt className="text-muted">Unité</dt><dd>{ward?.name ?? "—"}</dd></div>
          <div><dt className="text-muted">Médecin responsable</dt><dd>{(pre.doctor as unknown as { full_name: string } | null)?.full_name ?? "—"}</dd></div>
          <div><dt className="text-muted">Programmée le</dt><dd>{dateTimeFr(pre.created_at)}</dd></div>
          <div><dt className="text-muted">Remarques</dt><dd>{pre.notes ?? "—"}</dd></div>
        </dl>
        {write && (
          <form action={cancelPreAdmission.bind(null, id)} className="mt-4 flex gap-2">
            <Input name="cancel_reason" placeholder="Motif d'annulation (report, patient non joignable…)" required minLength={3} className="flex-1" />
            <Submit variant="ghost">Annuler la venue</Submit>
          </form>
        )}
      </Card>
    </>
  );
}
