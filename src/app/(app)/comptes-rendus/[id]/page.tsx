import { WORKFLOW } from "@/lib/secretariat";
import { sendToSecretariat } from "../../secretariat/actions";
import Link from "next/link";
import { EsigButton } from "./esig-button";
import { notFound } from "next/navigation";
import { Badge, Card, Field, Input, LinkButton, Notice, PageHeader, Textarea } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, getStaff } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { logAccess } from "@/lib/refs";
import { dateTimeFr, fullName } from "@/lib/format";
import { REPORT_KIND } from "@/lib/clinical-reports";
import { deleteDraft, saveReport, signReport } from "../actions";
import { Dictation } from "@/components/dictation";
import { aiOn, getAi } from "@/lib/ai-settings";

export const metadata = { title: "Compte rendu" };
const OK: Record<string, string> = { cree: "Brouillon créé.", enregistre: "Brouillon enregistré.", signe: "Compte rendu signé électroniquement : il est désormais figé.", secretariat: "Confié au secrétariat du service : il vous reviendra mis en forme, pour signature." };

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  const { id } = await params;
  const sp = await searchParams;
  const staff = await getStaff();
  if (!can(staff, ["admin", "medecin", "infirmier", "imagerie"])) notFound();
  const supabase = await createClient();
  const dictee = aiOn(await getAi(supabase), "dictee");
  const { data: r } = await supabase.from("clinical_reports")
    .select("*, patient:patients(id, first_name, last_name, file_number), author:profiles!clinical_reports_author_id_fkey(id, full_name), amends:amends_id(id, number)")
    .eq("id", id).maybeSingle();
  if (!r) notFound();
  const { data: addenda } = await supabase.from("clinical_reports").select("id, number, status, created_at").eq("amends_id", id).order("created_at");
  const { data: secDeps } = r.status === "brouillon" && !r.workflow && !r.department_id ? await supabase.from("departments").select("id, name").eq("active", true).in("kind", ["clinique", "chirurgie", "mere_enfant", "critique", "ambulatoire", "medico_technique"]).order("name") : { data: [] };
  const p = r.patient as { id: string; first_name: string; last_name: string; file_number: string };
  const author = r.author as { id: string; full_name: string } | null;
  const amends = r.amends as { id: string; number: number } | null;
  const draft = r.status === "brouillon";
  const mine = author?.id === staff.id;
  await logAccess(p.id, "compte_rendu", id);
  return (
    <>
      <PageHeader title={`Compte rendu n° ${r.number}`} subtitle={`${fullName(p)} · ${p.file_number} · ${REPORT_KIND[r.kind]} · ${author?.full_name ?? ""}`}
        actions={<>
          <LinkButton variant="secondary" href={`/patients/${p.id}`}>Dossier patient</LinkButton>
          {!draft && <LinkButton variant="secondary" href={`/comptes-rendus/${id}/imprimer`}>Imprimer</LinkButton>}
          {!draft && can(staff, ["admin", "medecin", "imagerie"]) && <LinkButton variant="secondary" href={`/comptes-rendus/nouveau?patient=${p.id}&addendum=${id}`}>Rédiger un addendum</LinkButton>}
        </>} />
      {sp.ok && <Notice tone="ok">{OK[sp.ok]}</Notice>}
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      <div className="mb-4 flex flex-wrap gap-2">
        {draft ? <Badge tone="warn">Brouillon</Badge> : <span data-signe><Badge tone="ok">Signé électroniquement par {r.signer_name} le {dateTimeFr(r.signed_at)}</Badge></span>}
        {r.workflow && WORKFLOW[r.workflow] && <span data-workflow={r.workflow}><Badge tone={WORKFLOW[r.workflow].tone}>Secrétariat : {WORKFLOW[r.workflow].label.toLowerCase()}</Badge></span>}
        {r.esig_signature && <span data-esig-ok><Badge tone="ok">Signature électronique avancée apposée le {dateTimeFr(r.esig_at)}</Badge></span>}
        {amends && <Badge tone="info">Addendum au <Link className="underline" href={`/comptes-rendus/${amends.id}`}>compte rendu n° {amends.number}</Link></Badge>}
        {(addenda ?? []).map((a) => <Badge key={a.id} tone="warn"><Link className="underline" href={`/comptes-rendus/${a.id}`}>Addendum n° {a.number}{a.status === "brouillon" ? " (brouillon)" : ""}</Link></Badge>)}
      </div>
      {draft && mine && r.workflow === "a_signer" && <Notice tone="info">Le secrétariat a mis ce compte rendu en forme : relisez-le, corrigez si besoin, puis signez.</Notice>}
      {draft && mine && !r.workflow && (
        <form action={sendToSecretariat.bind(null, id)} className="mb-4 flex flex-wrap items-center gap-3 rounded-[var(--radius-card)] border border-line bg-surface px-4 py-3 text-sm" data-to-secretariat>
          <span className="flex-1 text-muted">Vous avez dicté ou noté l&apos;essentiel ? Le secrétariat du service le met en forme et vous le renvoie pour signature.</span>
          {!r.department_id && <select name="department_id" required aria-label="Service" className="h-10 rounded-[10px] border border-line-strong bg-surface px-3 text-sm"><option value="">— Service —</option>{(secDeps ?? []).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select>}
          <Submit variant="secondary">Confier au secrétariat</Submit>
        </form>
      )}
      {draft && mine ? (
        <Card>
          <form action={saveReport.bind(null, id)} className="flex flex-col gap-3">
            <Field label="Titre"><Input name="title" defaultValue={r.title} required /></Field>
            <Field label="Contenu"><Textarea name="body" defaultValue={r.body} className="min-h-[28rem] font-mono text-sm" /></Field>
            {dictee && <Dictation target="body" label="compte rendu" />}
            <div><Submit variant="secondary">Enregistrer le brouillon</Submit></div>
            <div className="flex flex-wrap items-end gap-3 border-t border-line pt-4" data-signature>
              <Field label="Mot de passe (signature électronique)" hint="Votre mot de passe confirme votre identité ; le texte affiché est enregistré, figé et horodaté."><Input type="password" name="password" autoComplete="current-password" /></Field>
              <Submit formAction={signReport.bind(null, id)}>Signer le compte rendu</Submit>
            </div>
          </form>
          <form action={deleteDraft.bind(null, id)} className="mt-2"><Submit variant="ghost" className="px-2 py-1 text-xs text-danger">Supprimer le brouillon</Submit></form>
        </Card>
      ) : (
        <Card>
          <h2 className="mb-3 text-lg font-semibold">{r.title}</h2>
          <pre className="whitespace-pre-wrap font-sans text-[15px] leading-relaxed" data-contenu>{r.body}</pre>
          {!draft && !r.esig_signature && r.signed_by === staff.id && <EsigButton reportId={id} />}
          {draft && !mine && <p className="mt-4 text-sm text-muted">Brouillon de {author?.full_name} : seul l&apos;auteur peut le modifier et le signer.</p>}
          {!draft && <p className="mt-4 break-all text-xs text-muted">Empreinte SHA-256 : <span className="font-mono" data-empreinte>{r.signature_hash}</span> · code de vérification <span className="font-mono">{r.verification_code}</span></p>}
        </Card>
      )}
    </>
  );
}
