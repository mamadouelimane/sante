import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, Card, Field, Input, LinkButton, Notice, PageHeader, Select, Textarea } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateTimeFr } from "@/lib/format";
import { AVOIDABLE, REVIEW_KIND } from "@/lib/maternity-safety";
import { saveReview } from "../../safety-actions";

export const metadata = { title: "Revue de décès" };

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  const { id } = await params; const sp = await searchParams;
  const staff = await requireRole(["admin", "medecin", "infirmier", "direction", "qualite"]);
  const supabase = await createClient();
  const { data: r } = await supabase.from("mortality_reviews").select("*, pregnancy:pregnancies(id, patient:patients(first_name, last_name, file_number)), death:death_certificates(id, number, cause_a, underlying_icd)").eq("id", id).maybeSingle();
  if (!r) notFound();
  const g = r.pregnancy as { id: string; patient: { first_name: string; last_name: string; file_number: string } } | null;
  const dc = r.death as { id: string; number: string | null; cause_a: string | null; underlying_icd: string | null } | null;
  const edit = can(staff, ["admin", "medecin", "direction", "qualite"]);
  return (
    <>
      <PageHeader title={`${REVIEW_KIND[r.kind]} — revue`} subtitle={`${g ? `${g.patient.first_name} ${g.patient.last_name} (${g.patient.file_number}) · ` : ""}${dateTimeFr(r.event_at)}`} actions={<LinkButton variant="secondary" href="/maternite/revues">Toutes les revues</LinkButton>} />
      {sp.ok && <Notice tone="ok">Revue enregistrée.</Notice>}
      {sp.erreur && <Notice tone="danger"><span data-erreur>{sp.erreur}</span></Notice>}
      <div className="mb-4 flex flex-wrap gap-2 text-sm" data-review-status={r.status}>
        <Badge tone={r.status === "revue" ? "ok" : "warn"}>{r.status === "revue" ? "Revue faite" : "À revoir"}</Badge>
        {g && <Link className="text-primary" href={`/maternite/${g.id}/accouchement`}>Dossier de la grossesse</Link>}
        {dc && <span>Certificat {dc.number ?? ""} · cause : {dc.cause_a ?? "—"} {dc.underlying_icd ? `(${dc.underlying_icd})` : ""}</span>}
      </div>
      <form action={saveReview.bind(null, id)} data-review-form>
        <Card title="Analyse">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Date de la revue"><Input type="date" name="reviewed_on" defaultValue={r.reviewed_on ?? new Date().toISOString().slice(0, 10)} disabled={!edit} /></Field>
            <Field label="Participants"><Input name="participants" defaultValue={r.participants ?? ""} disabled={!edit} /></Field>
            <Field label="Cause principale" className="sm:col-span-2"><Input name="cause" defaultValue={r.cause ?? ""} required disabled={!edit} /></Field>
            <fieldset className="text-sm sm:col-span-2"><legend className="mb-1 font-medium">Les trois retards</legend>
              <label className="flex items-center gap-2"><input type="checkbox" name="delay1" value="1" defaultChecked={!!r.delay1} disabled={!edit} /> Retard 1 : à décider de consulter</label>
              <label className="flex items-center gap-2"><input type="checkbox" name="delay2" value="1" defaultChecked={!!r.delay2} disabled={!edit} /> Retard 2 : à atteindre une structure de soins</label>
              <label className="flex items-center gap-2"><input type="checkbox" name="delay3" value="1" defaultChecked={!!r.delay3} disabled={!edit} /> Retard 3 : à recevoir des soins adaptés dans la structure</label>
            </fieldset>
            <Field label="Détail des retards" className="sm:col-span-2"><Input name="delays_note" defaultValue={r.delays_note ?? ""} disabled={!edit} /></Field>
            <Field label="Le décès était-il évitable ?"><Select name="avoidable" defaultValue={r.avoidable ?? ""} disabled={!edit}><option value="">—</option>{Object.entries(AVOIDABLE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
            <Field label="Actions correctrices (responsable, échéance)" className="sm:col-span-2"><Textarea name="actions" rows={3} defaultValue={r.actions ?? ""} disabled={!edit} /></Field>
          </div>
          {edit && <div className="mt-3"><Submit>Enregistrer la revue</Submit></div>}
        </Card>
      </form>
    </>
  );
}
