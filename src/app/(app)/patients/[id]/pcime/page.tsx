import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, Card, Field, Input, Notice, PageHeader, Select } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, getStaff } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, dateTimeFr, fullName } from "@/lib/format";
import type { ImciClass } from "@/lib/imci";
import { assessImci } from "./actions";

export const metadata = { title: "PCIME" };
const TONE = { rouge: "danger", jaune: "warn", vert: "ok" } as const;
const BOX = { rouge: "border-danger bg-danger-soft", jaune: "border-warn bg-warn-soft", vert: "border-ok bg-ok-soft" } as const;
const Y = ({ name, label }: { name: string; label: string }) => <label className="flex items-center gap-2 text-sm"><input type="checkbox" name={name} value="1" /> {label}</label>;

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  const { id } = await params;
  const sp = await searchParams;
  const staff = await getStaff();
  if (!can(staff, ["admin", "medecin", "infirmier", "direction"])) notFound();
  const supabase = await createClient();
  const [{ data: p }, { data: history }] = await Promise.all([
    supabase.from("patients").select("id, first_name, last_name, file_number, birth_date").eq("id", id).maybeSingle(),
    supabase.from("imci_assessments").select("id, assessed_at, age_months, weight_kg, severity, classifications, referred, follow_up, by:profiles(full_name)").eq("patient_id", id).order("assessed_at", { ascending: false }),
  ]);
  if (!p) notFound();
  type H = { id: string; assessed_at: string; age_months: number; weight_kg: number | null; severity: "rouge" | "jaune" | "vert"; classifications: ImciClass[]; referred: boolean; follow_up: string | null; by: { full_name: string } | null };
  const list = (history ?? []) as unknown as H[];
  const result = list.find((h) => h.id === sp.resultat);
  const write = can(staff, ["admin", "medecin", "infirmier"]);
  return (
    <>
      <PageHeader title="PCIME — enfant de 2 mois à 5 ans" subtitle={`${fullName(p)} · ${p.file_number}${p.birth_date ? ` · né(e) le ${dateFr(p.birth_date)}` : ""}`}
        actions={<Link className="text-sm text-primary" href={`/patients/${id}`}>Dossier patient</Link>} />
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      {result && (
        <Card title={`Résultat de l'évaluation (${result.age_months} mois${result.weight_kg ? `, ${result.weight_kg} kg` : ""})`} className="mb-4">
          <div className="mb-3" data-severite={result.severity}>
            {result.severity === "rouge" ? <Notice tone="danger">Référence URGENTE : administrer les traitements pré-référence puis transférer.</Notice>
              : result.severity === "jaune" ? <Notice tone="warn">Traitement spécifique au centre{result.follow_up ? ` · revoir le ${dateFr(result.follow_up)}` : ""}.</Notice>
              : <Notice tone="ok">Prise en charge à domicile, conseils à la mère.</Notice>}
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            {result.classifications.map((c, k) => (
              <div key={k} className={`rounded-lg border-l-4 p-3 ${BOX[c.color]}`} data-classement={c.label}>
                <div className="text-xs uppercase text-muted">{c.domain}</div>
                <div className="font-semibold">{c.label}</div>
                <ul className="mt-1 list-disc pl-5 text-sm">{c.treatments.map((t, j) => <li key={j}>{t}</li>)}</ul>
              </div>
            ))}
          </div>
          <p className="mt-3 text-xs text-muted">Aide à la décision selon les tableaux PCIME de l&apos;OMS : vérifiez les doses et la classification.</p>
        </Card>
      )}
      {write && (
        <Card title="Nouvelle évaluation" className="mb-4">
          <form action={assessImci.bind(null, id)} className="flex flex-col gap-4">
            {sp.visite && <input type="hidden" name="visit_id" value={sp.visite} />}
            <div className="grid gap-3 sm:grid-cols-4">
              <Field label="Poids (kg)"><Input name="weight" inputMode="decimal" /></Field>
              <Field label="Température (°C)"><Input name="temp" inputMode="decimal" /></Field>
            </div>
            <fieldset className="rounded-lg border border-line p-3"><legend className="px-1 text-sm font-semibold">Signes généraux de danger</legend>
              <div className="grid gap-1 sm:grid-cols-3"><Y name="unable_drink" label="Incapable de boire ou de téter" /><Y name="vomits_all" label="Vomit tout ce qu'il consomme" /><Y name="convulsions" label="A convulsé" /><Y name="lethargic" label="Léthargique ou inconscient" /><Y name="convulsing_now" label="Convulse actuellement" /></div>
            </fieldset>
            <fieldset className="rounded-lg border border-line p-3"><legend className="px-1 text-sm font-semibold">Toux ou difficultés respiratoires</legend>
              <div className="grid gap-2 sm:grid-cols-4"><Y name="cough" label="Toux ou difficultés respiratoires" /><Field label="Depuis (jours)"><Input name="cough_days" inputMode="numeric" /></Field><Field label="Fréquence respiratoire (/min)"><Input name="rr" inputMode="numeric" /></Field><Field label="SpO₂ (%)"><Input name="spo2" inputMode="numeric" /></Field>
                <Y name="indrawing" label="Tirage sous-costal" /><Y name="stridor" label="Stridor chez un enfant calme" /></div>
            </fieldset>
            <fieldset className="rounded-lg border border-line p-3"><legend className="px-1 text-sm font-semibold">Diarrhée</legend>
              <div className="grid gap-2 sm:grid-cols-4"><Y name="diarrhea" label="Diarrhée" /><Field label="Depuis (jours)"><Input name="diarrhea_days" inputMode="numeric" /></Field><Y name="blood" label="Sang dans les selles" /><Y name="restless" label="Agité, irritable" /><Y name="sunken_eyes" label="Yeux enfoncés" />
                <Field label="Boit"><Select name="drinking" defaultValue="normal"><option value="normal">Normalement</option><option value="avide">Avidement, assoiffé</option><option value="difficile">Difficilement ou pas</option></Select></Field>
                <Field label="Pli cutané"><Select name="skin_pinch" defaultValue="normal"><option value="normal">S&apos;efface immédiatement</option><option value="lent">Lentement</option><option value="tres_lent">Très lentement (&gt; 2 s)</option></Select></Field></div>
            </fieldset>
            <fieldset className="rounded-lg border border-line p-3"><legend className="px-1 text-sm font-semibold">Fièvre</legend>
              <div className="grid gap-2 sm:grid-cols-4"><Y name="fever" label="Fièvre (antécédent ou ≥ 37,5 °C)" /><Field label="Depuis (jours)"><Input name="fever_days" inputMode="numeric" /></Field><Y name="stiff_neck" label="Raideur de la nuque" />
                <Field label="TDR paludisme"><Select name="tdr" defaultValue="non_fait"><option value="non_fait">Non fait</option><option value="positif">Positif</option><option value="negatif">Négatif</option></Select></Field></div>
            </fieldset>
            <fieldset className="rounded-lg border border-line p-3"><legend className="px-1 text-sm font-semibold">Nutrition et anémie</legend>
              <div className="grid gap-2 sm:grid-cols-4"><Y name="oedema" label="Œdèmes des deux pieds" /><Field label="Périmètre brachial (mm)"><Input name="muac" inputMode="numeric" /></Field>
                <Field label="Test de l'appétit"><Select name="appetite" defaultValue="non_fait"><option value="non_fait">Non fait</option><option value="reussi">Réussi</option><option value="echoue">Échoué</option></Select></Field>
                <Field label="Pâleur palmaire"><Select name="pallor" defaultValue="aucune"><option value="aucune">Aucune</option><option value="legere">Légère</option><option value="severe">Sévère</option></Select></Field></div>
            </fieldset>
            <div><Submit>Classer et proposer le traitement</Submit></div>
          </form>
        </Card>
      )}
      <Card title="Évaluations précédentes">
        {list.length === 0 ? <p className="text-sm text-muted">Aucune évaluation PCIME.</p> : (
          <ul className="flex flex-col gap-2">
            {list.map((h) => (
              <li key={h.id} className="flex flex-wrap items-center gap-2 text-sm">
                <Badge tone={TONE[h.severity]}>{h.severity}</Badge> <Link className="text-primary" href={`?resultat=${h.id}`}>{dateTimeFr(h.assessed_at)}</Link>
                <span className="text-muted">{h.classifications.map((c) => c.label).join(" · ")}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}
