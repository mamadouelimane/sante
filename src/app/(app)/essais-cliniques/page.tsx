import Link from "next/link";
import { Badge, Card, Field, Input, Notice, PageHeader, Select, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { createTrial } from "./actions";

export const metadata = { title: "Essais cliniques" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "medecin", "direction", "qualite"]);
  const sp = await searchParams;
  const supabase = await createClient();
  const { data: trials } = await supabase.from("clinical_trials").select("id, acronym, title, sponsor, ethics_approval, status, target, en:trial_enrollments(status)").order("created_at", { ascending: false });
  return (
    <>
      <PageHeader title="Essais cliniques" subtitle="Études autorisées par le comité d’éthique : présélection des patients, consentement, inclusions" />
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <Table head={["Étude", "Promoteur", "Avis d’éthique", "Inclusions", "État"]} empty="Aucune étude.">
            {(trials ?? []).map((t) => { const inc = (t.en ?? []).filter((e) => e.status === "inclus").length; return (
              <tr key={t.id} data-trial={t.acronym}>
                <Td><Link className="font-semibold text-primary" href={`/essais-cliniques/${t.id}`}>{t.acronym}</Link><div className="text-xs text-muted">{t.title}</div></Td>
                <Td>{t.sponsor ?? "—"}</Td><Td className="font-mono text-xs">{t.ethics_approval}</Td>
                <Td className="tabular-nums">{inc}{t.target ? ` / ${t.target}` : ""}</Td>
                <Td><Badge tone={t.status === "ouvert" ? "ok" : "neutral"}>{t.status}</Badge></Td>
              </tr>); })}
          </Table>
        </div>
        {can(staff, ["admin", "medecin"]) && (
          <Card title="Déclarer une étude">
            <form action={createTrial} className="flex flex-col gap-3" data-new-trial>
              <div className="grid grid-cols-2 gap-3"><Field label="Acronyme"><Input name="acronym" required /></Field><Field label="Objectif d’inclusions"><Input name="target" type="number" min={1} /></Field></div>
              <Field label="Titre"><Input name="title" required /></Field>
              <Field label="Promoteur"><Input name="sponsor" /></Field>
              <Field label="Numéro d’avis du comité national d’éthique"><Input name="ethics" required placeholder="SEN 24/18" /></Field>
              <Field label="Enregistrement (PACTR, ClinicalTrials.gov)"><Input name="registry" /></Field>
              <div className="grid grid-cols-3 gap-2"><Field label="Âge min."><Input name="age_min" type="number" /></Field><Field label="Âge max."><Input name="age_max" type="number" /></Field>
                <Field label="Sexe"><Select name="sex" defaultValue=""><option value="">Tous</option><option value="F">F</option><option value="M">M</option></Select></Field></div>
              <Field label="Diagnostics requis (préfixes CIM-10)" hint="Ex. : B50, B54"><Input name="icd_include" /></Field>
              <Field label="Diagnostics excluant"><Input name="icd_exclude" placeholder="N18" /></Field>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="exclude_pregnant" value="1" />Exclure les femmes enceintes</label>
              <Field label="Bras de l’étude (séparés par des virgules)"><Input name="arms" placeholder="Traitement A, Traitement B" /></Field>
              <Submit>Enregistrer l’étude</Submit>
            </form>
          </Card>)}
      </div>
    </>
  );
}
