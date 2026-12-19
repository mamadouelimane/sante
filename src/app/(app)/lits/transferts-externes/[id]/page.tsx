import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, Button, Card, Field, Input, Notice, PageHeader, Select, Textarea } from "@/components/ui";
import { PrintButton } from "@/components/print-button";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateTimeFr, fullName } from "@/lib/format";
import { TRANSFER_STATUS, TRANSPORT } from "@/lib/tension";
import { updateTransfer } from "../actions";

export const metadata = { title: "Transfert vers un autre hôpital" };
const NEXT: Record<string, [string, string][]> = { recherche: [["recherche", "Toujours en recherche"], ["accepte", "Accepté par l'établissement"], ["refuse", "Refusé"], ["annule", "Annulé"]], accepte: [["accepte", "Accepté, en préparation"], ["parti", "Patient parti"], ["annule", "Annulé"]] };

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "medecin", "infirmier", "accueil", "direction"]);
  const { id } = await params;
  const sp = await searchParams;
  const supabase = await createClient();
  const { data: t } = await supabase.from("external_transfers").select("*, facility:partner_facilities(name, phone), patient:patients(first_name, last_name, file_number), admission:admissions(id, ward:wards(name))").eq("id", id).maybeSingle();
  if (!t) notFound();
  const p = t.patient as { first_name: string; last_name: string; file_number: string };
  const fac = t.facility as { name: string; phone: string | null } | null;
  const adm = t.admission as { id: string; ward: { name: string } | null } | null;
  const steps = t.er_visit_id && t.status === "parti" ? [["recu", "Réception confirmée"]] :
    t.er_visit_id ? NEXT[t.status]?.filter(([key]) => key !== t.status) : NEXT[t.status];
  const senderSteps = t.receiving_clinic_id ? steps?.filter(([key]) => !["accepte", "refuse", "recu"].includes(key)) : steps;
  const edit = can(staff, ["admin", "medecin", "infirmier"]) && !!senderSteps?.length;
  const ck = (k: string, l: string) => <label className="block"><input type="checkbox" name={k} defaultChecked={t[k as keyof typeof t] as boolean} /> {l}</label>;
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title={`Transfert ${t.number}`} subtitle={`${fullName(p)} (${p.file_number}) · ${adm?.ward?.name ?? "Urgences"} → ${fac?.name ?? t.facility_name}`} actions={<><PrintButton /><Link className="text-sm text-primary print:hidden" href="/lits/transferts-externes">← Transferts</Link></>} />
      {sp.ok && <Notice tone="ok">Enregistré.</Notice>}
      {sp.erreur && <Notice tone="danger"><span data-erreur>{sp.erreur}</span></Notice>}
      {t.receiving_clinic_id && ["recherche", "parti"].includes(t.status) && <Notice>En attente de confirmation depuis le compte de l’établissement receveur.</Notice>}
      <Card className="mb-4">
        <div className="mb-2 flex flex-wrap gap-2" data-etat-transfert><Badge tone={TRANSFER_STATUS[t.status][1]}>{TRANSFER_STATUS[t.status][0]}</Badge>{t.urgency === "urgente" && <Badge tone="danger">Urgente</Badge>}</div>
        <dl className="grid gap-1 text-sm sm:grid-cols-2">
          <div><dt className="text-muted">Motif</dt><dd>{t.reason}{t.specialty ? ` (${t.specialty})` : ""}</dd></div>
          <div><dt className="text-muted">Établissement d&apos;accueil</dt><dd>{fac?.name ?? t.facility_name}{fac?.phone ? ` · ${fac.phone}` : ""}</dd></div>
          {t.contacted_name && <div><dt className="text-muted">{t.status === "refuse" ? "Refus enregistré par" : "Accepté par"}</dt><dd>{t.contacted_name}{t.contacted_at ? ` le ${dateTimeFr(t.contacted_at)}` : ""}</dd></div>}
          {t.refusal_reason && <div><dt className="text-muted">Motif du refus</dt><dd>{t.refusal_reason}</dd></div>}
          {t.received_at && <div><dt className="text-muted">Réception confirmée auprès du receveur</dt><dd>{t.received_by} · {dateTimeFr(t.received_at)}</dd></div>}
          {t.departure_at && <div><dt className="text-muted">Départ</dt><dd>{dateTimeFr(t.departure_at)} · {TRANSPORT[t.transport] ?? ""}</dd></div>}
        </dl>
        <p className="mt-2 text-xs">{adm ? <Link className="text-primary" href={`/admissions/${adm.id}`}>Dossier d&apos;hospitalisation</Link> : <Link className="text-primary" href={`/urgences/${t.er_visit_id}`}>Passage aux urgences</Link>} · <Link className="text-primary" href={`/references/nouvelle?patient=${t.patient_id}`}>Rédiger la fiche de référence</Link></p>
      </Card>
      {t.receiving_clinic_id && can(staff, ["admin", "medecin", "infirmier"]) && <div className="mb-4">
        <Link className="font-semibold text-primary" href={`/lits/transferts-externes/${id}/dossier`}>Dossier de transfert et compte rendu</Link>
      </div>}
      {t.er_visit_id && ["refuse", "annule"].includes(t.status) && can(staff, ["admin", "medecin", "infirmier"]) &&
        <div className="mb-4"><Link className="font-semibold text-primary" href={`/urgences#passage-${t.er_visit_id}`}>Réorienter depuis le passage aux urgences</Link></div>}
      {edit && (
        <Card title="Suivi du transfert">
          <form action={updateTransfer.bind(null, id)} className="flex flex-col gap-3" data-form-suivi-transfert>
            <Field label="État"><Select name="status" defaultValue={t.er_visit_id ? "" : t.status} required>{t.er_visit_id && <option value="">Choisir une étape</option>}{senderSteps!.map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
            {t.status === "parti" ? <Field label="Personne ayant confirmé la réception"><Input name="received_by" required minLength={3} maxLength={200} /></Field> : <>
            <div className="grid gap-2 sm:grid-cols-2"><Field label="Médecin qui accepte le patient"><Input name="contacted_name" defaultValue={t.contacted_name ?? ""} /></Field><Field label="Motif de refus"><Input name="refusal_reason" defaultValue={t.refusal_reason ?? ""} /></Field></div>
            <Field label="Transport"><Select name="transport" defaultValue={t.transport ?? ""}><option value="">—</option>{Object.entries(TRANSPORT).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
            <fieldset className="text-sm"><legend className="mb-1 font-semibold">Documents et effets</legend>{ck("doc_letter", "Lettre de transfert")}{ck("doc_summary", "Résumé médical et traitements en cours")}{ck("doc_imaging", "Imagerie et résultats")}{ck("doc_consent", "Consentement du patient ou de la famille")}{ck("belongings_returned", "Effets et valeurs restitués")}</fieldset>
            {t.status === "accepte" && <Field label="Compte rendu de sortie (si départ)"><Textarea name="discharge_summary" rows={2} /></Field>}
            </>}
            <div><Button>Enregistrer</Button></div>
          </form>
        </Card>)}
    </div>
  );
}
