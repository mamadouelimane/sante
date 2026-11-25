import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, Card, Field, Input, LinkButton, Notice, PageHeader, Select, Textarea } from "@/components/ui";
import { Submit } from "@/components/submit";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateTimeFr, fullName } from "@/lib/format";
import { logAccess } from "@/lib/refs";
import { CHANNEL, WORKFLOW } from "@/lib/secretariat";
import { markReportSent, saveSecretariatReport } from "../../actions";

export const metadata = { title: "Compte rendu · secrétariat" };

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  await requireRole(["admin", "secretariat", "medecin", "direction"]);
  const { id } = await params; const sp = await searchParams;
  const supabase = await createClient();
  const { data: r } = await supabase.from("clinical_reports")
    .select("id, number, title, body, status, workflow, department_id, signer_name, signed_at, sent_at, sent_channel, sent_to, prepared_at, patient:patients(id, first_name, last_name, file_number, phone), author:profiles!clinical_reports_author_id_fkey(full_name), prep:profiles!clinical_reports_prepared_by_fkey(full_name)")
    .eq("id", id).maybeSingle();
  if (!r) notFound();
  const p = r.patient as unknown as { id: string; first_name: string; last_name: string; file_number: string; phone: string | null };
  await logAccess(p.id, "compte_rendu", id);
  const dept = sp.service ?? r.department_id ?? "";
  const editable = r.status === "brouillon" && ["a_mettre_en_forme", "a_signer"].includes(r.workflow ?? "");
  const wf = WORKFLOW[r.workflow ?? ""];
  return (
    <>
      <PageHeader title={`Compte rendu n° ${r.number}`} subtitle={`${fullName(p)} · ${p.file_number} · ${(r.author as unknown as { full_name: string } | null)?.full_name ?? ""}`}
        actions={<><LinkButton variant="secondary" href={`/secretariat?service=${dept}&vue=comptes-rendus`}>← Secrétariat</LinkButton>{r.status === "signe" && <LinkButton variant="secondary" href={`/comptes-rendus/${id}/imprimer`}>Imprimer</LinkButton>}</>} />
      {sp.ok === "enregistre" && <Notice tone="ok">Mise en forme enregistrée.</Notice>}
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      <div className="mb-4 flex flex-wrap items-center gap-2" data-workflow={r.workflow ?? ""}>
        {wf && <Badge tone={wf.tone}>{wf.label}</Badge>}
        {r.status === "signe" && <Badge tone="ok">Signé par {r.signer_name} le {dateTimeFr(r.signed_at)}</Badge>}
        {r.prepared_at && <span className="text-xs text-muted">Mis en forme par {(r.prep as unknown as { full_name: string } | null)?.full_name ?? "le secrétariat"} le {dateTimeFr(r.prepared_at)}</span>}
      </div>
      {editable ? (
        <Card>
          <form action={saveSecretariatReport.bind(null, id, dept, false)} className="flex flex-col gap-4" data-sec-editor>
            <Field label="Titre"><Input name="title" defaultValue={r.title} required /></Field>
            <Field label="Texte du compte rendu" hint="Mettez en forme la dictée ou les notes du médecin. Il relira et signera lui-même : le texte signé est figé.">
              <Textarea name="body" defaultValue={r.body} className="min-h-[30rem] text-[15px] leading-relaxed" />
            </Field>
            <div className="flex flex-wrap gap-2">
              <Submit variant="secondary">Enregistrer</Submit>
              <Submit formAction={saveSecretariatReport.bind(null, id, dept, true)} data-pret>Prêt : envoyer au médecin pour signature</Submit>
            </div>
          </form>
        </Card>
      ) : (
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
          <Card><h2 className="mb-3 text-lg font-semibold">{r.title}</h2><div className="whitespace-pre-wrap text-[15px] leading-relaxed">{r.body}</div></Card>
          <div className="flex flex-col gap-4">
            {r.workflow === "a_envoyer" && (
              <Card title="Envoyer le compte rendu">
                <form action={markReportSent.bind(null, id, dept)} className="flex flex-col gap-3" data-sec-send>
                  <Field label="Par"><Select name="channel" defaultValue="main_propre">{Object.entries(CHANNEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
                  <Field label="Destinataire" hint="Patient, médecin traitant, confrère qui a adressé le patient…"><Input name="to" defaultValue={fullName(p)} /></Field>
                  <Submit>Enregistrer l&apos;envoi</Submit>
                  <p className="text-xs text-muted">Partager sur le portail : <Link className="text-primary underline" href={`/patients/${p.id}/portail`}>portail du patient</Link>.</p>
                </form>
              </Card>)}
            {r.workflow === "envoye" && <Card title="Envoi"><p className="text-sm">{CHANNEL[r.sent_channel ?? ""]} · {r.sent_to ?? ""}<br /><span className="text-muted">le {dateTimeFr(r.sent_at)}</span></p></Card>}
            {r.status === "brouillon" && r.workflow === "a_signer" && <Notice tone="info">En attente de la signature du médecin.</Notice>}
          </div>
        </div>
      )}
    </>
  );
}
