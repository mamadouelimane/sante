import Link from "next/link";
import { Card, Field, Input, Notice, PageHeader, Select, Textarea } from "@/components/ui";
import { Submit } from "@/components/submit";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { age, dateFr, fullName } from "@/lib/format";
import { fillTemplate, REPORT_KIND, type ReportCtx } from "@/lib/clinical-reports";
import { createReport } from "../actions";
import { Dictation } from "@/components/dictation";
import { aiOn, getAi } from "@/lib/ai-settings";

export const metadata = { title: "Nouveau compte rendu" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "medecin", "imagerie"]);
  const sp = await searchParams;
  if (!sp.patient) return <Notice tone="warn">Ouvrez le compte rendu depuis le dossier d&apos;un patient, une consultation ou un séjour.</Notice>;
  const supabase = await createClient();
  const dictee = aiOn(await getAi(supabase), "dictee");
  const [{ data: p }, { data: templates }, visit, stay, amended] = await Promise.all([
    supabase.from("patients").select("id, first_name, last_name, file_number, birth_date, allergies, conditions").eq("id", sp.patient).maybeSingle(),
    supabase.from("report_templates").select("id, name, specialty, kind, body").eq("active", true).order("specialty").order("name"),
    sp.visite ? supabase.from("opd_visits").select("id, reason, notes:opd_notes(vitals, diagnosis)").eq("id", sp.visite).maybeSingle() : Promise.resolve({ data: null }),
    sp.sejour ? supabase.from("admissions").select("id, reason, diagnosis, admitted_at, discharged_at, ward:wards(name)").eq("id", sp.sejour).maybeSingle() : Promise.resolve({ data: null }),
    sp.addendum ? supabase.from("clinical_reports").select("id, number, title, kind, specialty").eq("id", sp.addendum).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  if (!p) return <Notice tone="danger">Patient introuvable.</Notice>;
  const tpl = (templates ?? []).find((t) => t.id === sp.modele);
  const v = visit.data as { reason: string | null; notes: { vitals: Record<string, string> | null; diagnosis: string | null }[] | { vitals: Record<string, string> | null; diagnosis: string | null } | null } | null;
  const note = Array.isArray(v?.notes) ? v?.notes[0] : v?.notes;
  const s = stay.data as { reason: string | null; diagnosis: string | null; admitted_at: string; discharged_at: string | null; ward: { name: string } | null } | null;
  const a = age(p.birth_date);
  const ctx: ReportCtx = {
    patient: fullName(p), age: a !== null ? `${a} ans` : "", date: dateFr(new Date().toISOString()), medecin: staff.full_name,
    motif: v?.reason ?? s?.reason ?? "", antecedents: (p.conditions ?? []).join(", "), allergies: (p.allergies ?? []).length ? p.allergies.join(", ") : "aucune connue",
    constantes: note?.vitals ? Object.entries(note.vitals).filter(([, x]) => x).map(([k, x]) => `${k.toUpperCase()} ${x}`).join(", ") : "",
    date_entree: s ? dateFr(s.admitted_at) : "", date_sortie: s?.discharged_at ? dateFr(s.discharged_at) : "", unite: s?.ward?.name ?? "", diagnostic: s?.diagnosis ?? note?.diagnosis ?? "",
  };
  const am = amended.data;
  const keep = new URLSearchParams(Object.entries(sp).filter(([k]) => k !== "modele" && k !== "erreur"));
  const kind = am?.kind ?? tpl?.kind ?? (sp.sejour ? "hospitalisation" : "consultation");
  return (
    <>
      <PageHeader title={am ? `Addendum au compte rendu n° ${am.number}` : "Nouveau compte rendu"} subtitle={`${fullName(p)} · ${p.file_number}`}
        actions={<Link className="text-sm text-primary" href={`/patients/${p.id}`}>Dossier patient</Link>} />
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      {!am && (
        <form className="mb-4 flex flex-wrap items-end gap-2">
          {[...keep.entries()].map(([k, x]) => <input key={k} type="hidden" name={k} value={x} />)}
          <Field label="Modèle" className="min-w-80"><Select name="modele" defaultValue={sp.modele ?? ""}><option value="">— Page blanche —</option>
            {(templates ?? []).map((t) => <option key={t.id} value={t.id}>{t.specialty} · {t.name}</option>)}</Select></Field>
          <Submit variant="secondary">Utiliser ce modèle</Submit>
          <Link className="pb-2 text-sm text-primary" href="/parametres/modeles-cr">Gérer les modèles</Link>
        </form>
      )}
      <Card>
        <form action={createReport} className="flex flex-col gap-3">
          <input type="hidden" name="patient_id" value={p.id} />
          {sp.visite && <input type="hidden" name="visit_id" value={sp.visite} />}
          {sp.sejour && <input type="hidden" name="admission_id" value={sp.sejour} />}
          {am && <input type="hidden" name="amends_id" value={am.id} />}
          {tpl && <input type="hidden" name="template_id" value={tpl.id} />}
          <input type="hidden" name="specialty" value={am?.specialty ?? tpl?.specialty ?? ""} />
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Titre" className="sm:col-span-2"><Input name="title" required defaultValue={am ? `Addendum au compte rendu n° ${am.number} : ${am.title}` : tpl ? `${tpl.name} — ${fullName(p)}` : ""} /></Field>
            <Field label="Type"><Select name="kind" defaultValue={kind}>{Object.entries(REPORT_KIND).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Field>
          </div>
          <Field label="Contenu" hint="Les champs « … » restent à compléter.">
            <Textarea name="body" className="min-h-[28rem] font-mono text-sm" defaultValue={am ? "Correction / complément :\n\n" : tpl ? fillTemplate(tpl.body, ctx) : ""} />
          </Field>
          {dictee && <Dictation target="body" label="compte rendu" />}
          <div><Submit>Enregistrer le brouillon</Submit></div>
        </form>
      </Card>
    </>
  );
}
