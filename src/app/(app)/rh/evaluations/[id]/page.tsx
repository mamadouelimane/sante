import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, Button, Card, Field, Notice, PageHeader, Select, Textarea } from "@/components/ui";
import { PrintButton } from "@/components/print-button";
import { can, getStaff } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateTimeFr } from "@/lib/format";
import { RATING } from "@/lib/hr-more";
import { saveAppraisal, signMyAppraisal } from "../../hr-more-actions";

export const metadata = { title: "Évaluation annuelle" };

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  const staff = await getStaff();
  const { id } = await params;
  const sp = await searchParams;
  const supabase = await createClient();
  const { data: a } = await supabase.from("appraisals").select("*, employee:employees(first_name, last_name, matricule, job_title, profile_id), evaluator:profiles(full_name)").eq("id", id).maybeSingle();
  if (!a) notFound();
  const e = a.employee as { first_name: string; last_name: string; matricule: string; job_title: string; profile_id: string | null };
  const rh = can(staff, ["admin", "rh"]) && !a.employee_signed_at;
  const me = e.profile_id === staff.id;
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title={`Évaluation ${a.year} — ${e.last_name.toUpperCase()} ${e.first_name}`} subtitle={`${e.matricule} · ${e.job_title} · évaluateur : ${(a.evaluator as { full_name: string } | null)?.full_name ?? "—"}`}
        actions={<><PrintButton />{can(staff, ["admin", "rh", "direction"]) && <Link className="text-sm text-primary print:hidden" href="/rh/evaluations">← Évaluations</Link>}</>} />
      {sp.ok && <Notice tone="ok">{sp.ok === "signe" ? "Évaluation signée." : "Évaluation enregistrée."}</Notice>}
      {sp.erreur && <Notice tone="danger"><span data-erreur>{sp.erreur}</span></Notice>}
      <div className="mb-4 flex gap-2 text-sm" data-signatures>
        <Badge tone={a.evaluator_signed_at ? "ok" : "neutral"}>{a.evaluator_signed_at ? `Signée par l'évaluateur le ${dateTimeFr(a.evaluator_signed_at)}` : "Non signée par l'évaluateur"}</Badge>
        <Badge tone={a.employee_signed_at ? "ok" : "neutral"}>{a.employee_signed_at ? `Signée par l'agent le ${dateTimeFr(a.employee_signed_at)}` : "Non signée par l'agent"}</Badge>
      </div>
      {rh ? (
        <form action={saveAppraisal.bind(null, id)} className="flex flex-col gap-3" data-form-evaluation>
          <Field label="Bilan des objectifs de l'année"><Textarea name="objectives_review" rows={4} defaultValue={a.objectives_review ?? ""} /></Field>
          <Field label="Objectifs de l'année suivante"><Textarea name="next_objectives" rows={3} defaultValue={a.next_objectives ?? ""} /></Field>
          <Field label="Besoins de formation"><Textarea name="training_needs" rows={2} defaultValue={a.training_needs ?? ""} /></Field>
          <Field label="Appréciation générale"><Select name="rating" defaultValue={a.rating ?? ""}><option value="">—</option>{Object.entries(RATING).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
          {!a.evaluator_signed_at && <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="sign" /> Je signe l&apos;évaluation (l&apos;agent pourra alors la commenter et la signer)</label>}
          <div><Button>Enregistrer</Button></div>
        </form>
      ) : (
        <Card>
          <dl className="space-y-3 text-sm">
            <div><dt className="font-semibold">Bilan des objectifs</dt><dd className="whitespace-pre-wrap">{a.objectives_review}</dd></div>
            <div><dt className="font-semibold">Objectifs de l&apos;année suivante</dt><dd className="whitespace-pre-wrap">{a.next_objectives}</dd></div>
            <div><dt className="font-semibold">Besoins de formation</dt><dd>{a.training_needs}</dd></div>
            <div><dt className="font-semibold">Appréciation</dt><dd data-appreciation>{a.rating ? RATING[a.rating] : "—"}</dd></div>
            {a.employee_comment && <div><dt className="font-semibold">Commentaire de l&apos;agent</dt><dd>{a.employee_comment}</dd></div>}
          </dl>
        </Card>)}
      {me && a.evaluator_signed_at && !a.employee_signed_at && (
        <Card title="Mon commentaire et ma signature" className="mt-4">
          <form action={signMyAppraisal.bind(null, id)} className="flex flex-col gap-2" data-form-signature-agent>
            <Textarea name="employee_comment" rows={3} placeholder="Votre commentaire (facultatif)" /><div><Button>Je signe mon évaluation</Button></div>
          </form>
        </Card>)}
    </div>
  );
}
