import { notFound } from "next/navigation";
import { Badge, Card, Field, Input, LinkButton, Notice, PageHeader, Select, Textarea } from "@/components/ui";
import { Submit } from "@/components/submit";
import { PrintButton } from "@/components/print-button";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateTimeFr, fullName } from "@/lib/format";
import { savePathology, secondReading, validatePathology } from "../../actions";
import { PATH_STATUS } from "@/lib/lab-quality";

export const metadata = { title: "Compte rendu d'anatomie pathologique" };
const OK: Record<string, string> = { cree: "Prélèvement enregistré.", enregistre: "Compte rendu enregistré.", double_lecture: "Double lecture enregistrée.", valide: "Compte rendu validé : le demandeur est prévenu." };

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  const { id } = await params; const sp = await searchParams;
  const staff = await requireRole(["admin", "labo", "medecin"]);
  const { data: c } = await (await createClient()).from("pathology_cases").select("*, patient:patients(first_name, last_name, file_number, birth_date, sex), reader_p:profiles!pathology_cases_reader_fkey(full_name), second:profiles!pathology_cases_second_reader_fkey(full_name), validator:profiles!pathology_cases_validated_by_fkey(full_name)").eq("id", id).maybeSingle();
  if (!c) notFound();
  const p = c.patient as { first_name: string; last_name: string; file_number: string };
  const lab = can(staff, ["admin", "labo"]);
  const edit = lab && c.status !== "valide";
  return (
    <>
      <PageHeader title={`${c.number} — ${fullName(p)}`} subtitle={`${p.file_number} · ${c.specimen_type.replace("_", " ")} · ${c.site} · reçu le ${dateTimeFr(c.received_at)}`}
        actions={<><PrintButton /><LinkButton variant="secondary" href="/labo/anapath">Tous les dossiers</LinkButton></>} />
      {sp.ok && OK[sp.ok] && <Notice tone="ok">{OK[sp.ok]}</Notice>}
      {sp.erreur && <Notice tone="danger"><span data-erreur>{sp.erreur}</span></Notice>}
      <div className="mb-4 flex flex-wrap gap-2" data-acp-status={c.status}><Badge tone={PATH_STATUS[c.status].tone}>{PATH_STATUS[c.status].label}</Badge>
        {c.malignant && <Badge tone="danger">Tumeur maligne</Badge>}
        {c.second_reader && <Badge tone={c.second_agree ? "ok" : "danger"}>Double lecture {c.second_agree ? "concordante" : "discordante"} ({(c.second as { full_name: string } | null)?.full_name})</Badge>}
        {c.validated_at && <Badge tone="ok">Validé le {dateTimeFr(c.validated_at)} par {(c.validator as { full_name: string } | null)?.full_name}</Badge>}</div>
      {c.clinical_info && <p className="mb-4 text-sm"><span className="text-muted">Renseignements cliniques : </span>{c.clinical_info}</p>}
      <form action={savePathology.bind(null, id)} data-acp-edit>
        <Card title="Compte rendu">
          <div className="grid gap-3 sm:grid-cols-4">
            <Field label="Macroscopie" className="sm:col-span-4"><Textarea name="macroscopy" rows={3} defaultValue={c.macroscopy ?? ""} disabled={!edit} /></Field>
            <Field label="Blocs"><Input name="blocks" type="number" min={0} defaultValue={c.blocks ?? ""} disabled={!edit} /></Field>
            <Field label="Lames"><Input name="slides" type="number" min={0} defaultValue={c.slides ?? ""} disabled={!edit} /></Field>
            <Field label="Identification des blocs" className="sm:col-span-2"><Input name="block_labels" defaultValue={c.block_labels ?? ""} placeholder="A1-A3 tumeur, B1 limite profonde" disabled={!edit} /></Field>
            <Field label="Microscopie" className="sm:col-span-4"><Textarea name="microscopy" rows={4} defaultValue={c.microscopy ?? ""} disabled={!edit} /></Field>
            <Field label="Conclusion" className="sm:col-span-4"><Textarea name="conclusion" rows={2} defaultValue={c.conclusion ?? ""} disabled={!edit} /></Field>
            <label className="flex items-center gap-2 text-sm sm:col-span-4"><input type="checkbox" name="malignant" value="1" defaultChecked={!!c.malignant} disabled={!edit} /> Tumeur maligne (classification TNM et double lecture obligatoires)</label>
            <Field label="pT"><Input name="tnm_t" defaultValue={c.tnm_t ?? ""} placeholder="pT2" disabled={!edit} /></Field>
            <Field label="pN"><Input name="tnm_n" defaultValue={c.tnm_n ?? ""} placeholder="pN1" disabled={!edit} /></Field>
            <Field label="M"><Input name="tnm_m" defaultValue={c.tnm_m ?? ""} placeholder="cM0" disabled={!edit} /></Field>
            <Field label="Grade"><Input name="grade" defaultValue={c.grade ?? ""} disabled={!edit} /></Field>
            <Field label="Marges"><Select name="margins" defaultValue={c.margins ?? ""} disabled={!edit}><option value="">—</option><option value="saines">Saines</option><option value="atteintes">Atteintes</option><option value="non_evaluables">Non évaluables</option></Select></Field>
            <Field label="Code CIM-O" className="sm:col-span-3"><Input name="icdo" defaultValue={c.icdo ?? ""} placeholder="8500/3" disabled={!edit} /></Field>
          </div>
          {edit && <div className="mt-3"><Submit variant="secondary">Enregistrer</Submit></div>}
          {c.reader && <p className="mt-2 text-xs text-muted">Lecture : {(c.reader_p as { full_name: string } | null)?.full_name}</p>}
        </Card>
      </form>
      {edit && c.malignant && !c.second_reader && c.reader && (
        <Card title="Double lecture" className="mt-4">
          <form action={secondReading.bind(null, id, true)} className="flex flex-wrap gap-2" data-second-reading>
            <Input name="note" placeholder="Commentaire (obligatoire si désaccord)" className="flex-1" aria-label="Commentaire" />
            <Submit>Concordant</Submit><Submit variant="ghost" formAction={secondReading.bind(null, id, false)}>Discordant</Submit>
          </form>
        </Card>)}
      {edit && <form action={validatePathology.bind(null, id)} className="mt-4" data-acp-validate><Submit>Valider le compte rendu</Submit></form>}
    </>
  );
}
