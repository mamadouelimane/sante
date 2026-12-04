import Link from "next/link";
import { notFound } from "next/navigation";
import { Button, Card, Field, Input, Notice, PageHeader, Select, Textarea } from "@/components/ui";
import { PrintButton } from "@/components/print-button";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr } from "@/lib/format";
import { RATING, TRAINEE } from "@/lib/hr-more";
import { addDuty, evaluateTrainee } from "../../hr-more-actions";

export const metadata = { title: "Stage" };

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "rh", "direction", "medecin", "infirmier"]);
  const { id } = await params;
  const sp = await searchParams;
  const supabase = await createClient();
  const { data: t } = await supabase.from("trainees").select("*, department:departments(name), supervisor:profiles(id, full_name)").eq("id", id).maybeSingle();
  if (!t) notFound();
  const [{ data: duties }, { data: deps }, { data: c }] = await Promise.all([
    supabase.from("trainee_duties").select("duty_date, kind, department:departments(name)").eq("trainee_id", id).order("duty_date"),
    supabase.from("departments").select("id, name").eq("active", true).order("sort").order("name"),
    supabase.from("clinics").select("name").eq("id", staff.clinic_id).single(),
  ]);
  const sup = t.supervisor as { id: string; full_name: string } | null;
  const canEval = can(staff, ["admin", "rh"]) || sup?.id === staff.id;
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title={t.full_name} subtitle={`${TRAINEE[t.kind]} · ${(t.department as { name: string } | null)?.name ?? ""} · du ${dateFr(t.starts_on)} au ${dateFr(t.ends_on)}`}
        actions={<><PrintButton /><Link className="text-sm text-primary print:hidden" href="/rh/stagiaires">← Stagiaires</Link></>} />
      {sp.ok && <Notice tone="ok">{sp.ok === "garde" ? "Garde ajoutée." : "Évaluation enregistrée."}</Notice>}
      {sp.erreur && <Notice tone="danger"><span data-erreur>{sp.erreur}</span></Notice>}
      <Card title="Gardes" className="mb-4 print:hidden">
        <ul className="mb-3 grid gap-1 text-sm sm:grid-cols-2" data-gardes-stagiaire>{((duties ?? []) as unknown as { duty_date: string; kind: string; department: { name: string } | null }[]).map((d) => <li key={d.duty_date}>{dateFr(d.duty_date)} · {d.kind}{d.department ? ` · ${d.department.name}` : ""}</li>)}</ul>
        {can(staff, ["admin", "rh"]) && <form action={addDuty.bind(null, id)} className="flex flex-wrap items-end gap-2" data-form-garde>
          <Field label="Date"><Input name="duty_date" type="date" required /></Field><Field label="Type"><Select name="kind" defaultValue="garde"><option value="garde">Garde</option><option value="astreinte">Astreinte</option></Select></Field>
          <Field label="Service"><Select name="department_id" defaultValue=""><option value="">—</option>{(deps ?? []).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</Select></Field><Button variant="secondary">Ajouter</Button></form>}
      </Card>
      {canEval && !t.final_rating && (
        <Card title="Évaluation de fin de stage" className="mb-4 print:hidden">
          <form action={evaluateTrainee.bind(null, id)} className="flex flex-col gap-2" data-form-eval-stage>
            <Field label="Appréciation"><Select name="final_rating" required defaultValue="">{[["", "—"], ...Object.entries(RATING)].map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
            <Field label="Commentaire de l'encadrant"><Textarea name="final_comment" rows={3} /></Field><div><Button>Enregistrer</Button></div>
          </form>
        </Card>)}
      {t.final_rating && (
        <div className="rounded-[var(--radius-card)] border border-line bg-surface p-8 text-sm" data-attestation>
          <div className="font-bold">{c?.name}</div>
          <h1 className="mt-6 text-center text-lg font-bold">Attestation de stage</h1>
          <p className="mt-6">Nous attestons que <b>{t.full_name}</b>{t.school ? `, ${t.school}` : ""}{t.level ? ` (${t.level})` : ""}, a effectué un stage en qualité de {TRAINEE[t.kind].toLowerCase()} dans le service {(t.department as { name: string } | null)?.name ?? ""} du {dateFr(t.starts_on)} au {dateFr(t.ends_on)}, sous l&apos;encadrement de {sup?.full_name ?? "—"}.</p>
          <p className="mt-3">Appréciation : <b>{RATING[t.final_rating]}</b>.{t.final_comment ? ` ${t.final_comment}` : ""}</p>
          <p className="mt-10 text-right">Le {dateFr(t.evaluated_at)}, pour la direction</p>
        </div>)}
    </div>
  );
}
