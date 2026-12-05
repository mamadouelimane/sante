import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, Card, Field, Input, Notice, PageHeader, Select, Textarea } from "@/components/ui";
import { Submit } from "@/components/submit";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { KIND_LABEL, type Followup, type Pathway, type Program, type Screening } from "@/lib/care-programs";
import { loadPrograms, type ProgramEntry } from "@/lib/care-programs-store";
import { bandsToText, choicesToText, dictToText, listToText } from "@/lib/care-programs-editor";
import { addToService, deleteProgram, removeFromService, restoreBuiltin, saveProgram } from "./actions";

export const metadata = { title: "Paramétrer les programmes du service" };
export const dynamic = "force-dynamic";
const OK: Record<string, string> = {
  cree: "Programme créé : il apparaît dans l'espace du service.", modifie: "Programme enregistré.", retire: "Programme retiré de ce service.", ajoute: "Programme ajouté au service.",
  retabli: "Programme d'origine rétabli.", supprime: "Programme supprimé.", archive: "Programme archivé : des patients y sont inscrits, leur historique est conservé.",
};
const ORIGIN: Record<ProgramEntry["origin"], { label: string; tone: "neutral" | "info" | "ok" }> = { fourni: { label: "Fourni", tone: "neutral" }, modifie: { label: "Modifié", tone: "info" }, cree: { label: "Créé par l'établissement", tone: "ok" } };
const HELP: Record<Program["kind"], string> = {
  suivi: "Une maladie chronique suivie dans le temps : le médecin fixe des cibles pour chaque patient, les mesures s'ajoutent à chaque visite.",
  parcours: "Une intervention suivie de l'inscription au résultat : technique, complications, résultat classé.",
  depistage: "Une population repérée dans les dossiers, qui doit avoir un examen à intervalle régulier.",
};

/** Paramétrage des programmes de soins d'un service : créer, modifier, ajouter, retirer, rétablir. */
export default async function Page({ params, searchParams }: { params: Promise<{ code: string }>; searchParams: Promise<Record<string, string>> }) {
  await requireRole(["admin", "medecin"]);
  const { code } = await params; const sp = await searchParams;
  const supabase = await createClient();
  const { data: dep } = await supabase.from("departments").select("name").eq("code", code).maybeSingle();
  if (!dep) notFound();
  const store = await loadPrograms(supabase);
  const mine = store.forService(code), others = store.available(code);
  const editing = sp.programme ? store.all[sp.programme] : undefined;
  const kind = (editing?.kind ?? (["suivi", "parcours", "depistage"].includes(sp.nouveau) ? sp.nouveau : null)) as Program["kind"] | null;
  return (
    <>
      <PageHeader title={`Programmes de soins — ${dep.name}`} subtitle="Créez les programmes de votre service, modifiez ceux qui existent, retirez ceux qui ne vous servent pas"
        actions={<Link className="text-sm text-primary" href={`/services-cliniques/${code}`}>← Espace du service</Link>} />
      {sp.ok && OK[sp.ok] && <Notice tone="ok">{OK[sp.ok]}</Notice>}
      {sp.erreur && <Notice tone="danger"><span data-erreur>{sp.erreur}</span></Notice>}
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="flex flex-col gap-4">
          <Card title={`Programmes du service (${mine.length})`}>
            <ul className="flex flex-col gap-2 text-sm" data-liste-programmes>
              {mine.length === 0 && <li className="text-muted">Aucun programme.</li>}
              {mine.map((p) => (
                <li key={p.key} className="border-b border-line pb-2 last:border-0" data-programme={p.key}>
                  <div className="flex flex-wrap items-center gap-1"><Badge tone="info">{KIND_LABEL[p.kind]}</Badge><Badge tone={ORIGIN[p.origin].tone}>{ORIGIN[p.origin].label}</Badge></div>
                  <Link className="font-semibold text-primary" href={`?programme=${p.key}`}>{p.title}</Link>
                  <div className="mt-1 flex gap-3 text-xs">
                    <Link className="text-primary" href={`/services-cliniques/${code}/programmes/${p.key}`}>Ouvrir</Link>
                    <form action={removeFromService.bind(null, code, p.key)}><button className="text-muted underline" data-retirer={p.key}>Retirer du service</button></form>
                  </div>
                </li>
              ))}
            </ul>
          </Card>
          <Card title="Créer un programme">
            <div className="flex flex-col gap-2 text-sm">
              {(["suivi", "parcours", "depistage"] as const).map((k) => (
                <Link key={k} href={`?nouveau=${k}`} className="rounded-lg border border-line p-2 hover:border-primary" data-nouveau={k}><b>{KIND_LABEL[k]}</b><span className="block text-xs text-muted">{HELP[k]}</span></Link>
              ))}
            </div>
          </Card>
          {others.length > 0 && (
            <Card title="Ajouter un programme existant">
              <form action={addToService.bind(null, code)} className="flex flex-col gap-2" data-ajouter>
                <Select name="key" aria-label="Programme à ajouter">{others.map((p) => <option key={p.key} value={p.key}>{p.title} · {KIND_LABEL[p.kind]}{p.active ? "" : " (archivé)"}</option>)}</Select>
                <Submit variant="secondary">Ajouter au service</Submit>
              </form>
              <p className="mt-2 text-xs text-muted">Programmes des autres services ou retirés auparavant ; les patients déjà inscrits sont partagés.</p>
            </Card>
          )}
        </div>
        <div className="lg:col-span-2">
          {kind ? <Editor code={code} kind={kind} p={editing} /> : (
            <Card><p className="text-sm text-muted">Choisissez un programme à modifier, ou créez-en un nouveau.</p></Card>
          )}
        </div>
      </div>
    </>
  );
}

function Editor({ code, kind, p }: { code: string; kind: Program["kind"]; p?: ProgramEntry }) {
  const others = (p?.services ?? []).filter((s) => s !== code);
  return (
    <Card title={p ? `Modifier « ${p.title} »` : `Nouveau programme · ${KIND_LABEL[kind]}`}>
      <p className="mb-3 text-sm text-muted">{HELP[kind]}</p>
      <form action={saveProgram.bind(null, code)} className="flex flex-col gap-3" data-editeur={kind}>
        {p && <input type="hidden" name="key" value={p.key} />}
        <input type="hidden" name="kind" value={kind} />
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Titre *"><Input name="title" defaultValue={p?.title} required /></Field>
          <Field label="En une phrase *"><Input name="summary" defaultValue={p?.summary} required /></Field>
        </div>
        {kind === "suivi" && <FollowupFields p={p as Followup | undefined} />}
        {kind === "parcours" && <PathwayFields p={p as Pathway | undefined} />}
        {kind === "depistage" && <ScreeningFields p={p as Screening | undefined} />}
        <Field label="Aussi dans les services (codes séparés par des virgules)" hint="Le programme et ses patients sont partagés entre ces services."><Input name="services" defaultValue={others.join(", ")} placeholder="CEX, MI" /></Field>
        <div className="flex flex-wrap items-center gap-3"><Submit>{p ? "Enregistrer les modifications" : "Créer le programme"}</Submit></div>
      </form>
      {p?.origin === "modifie" && <form action={restoreBuiltin.bind(null, code, p.key)} className="mt-3"><Submit variant="ghost">Rétablir le programme d&apos;origine</Submit></form>}
      {p?.origin === "cree" && <form action={deleteProgram.bind(null, code, p.key)} className="mt-3" data-supprimer><Submit variant="ghost">Supprimer ce programme</Submit></form>}
    </Card>
  );
}

const sel = "rounded-lg border border-line px-3 py-2 text-sm";

function FollowupFields({ p }: { p?: Followup }) {
  const rows = [...(p?.metrics ?? []), ...Array.from({ length: 3 }, () => null)];
  return (
    <>
      <fieldset className="flex flex-col gap-2" data-mesures>
        <legend className="mb-1 text-sm font-semibold">Mesures suivies (laisser le libellé vide pour retirer une ligne)</legend>
        {rows.map((m, i) => (
          <div key={i} className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <input type="hidden" name="mk" value={m?.key ?? ""} />
            <Input name="ml" aria-label="Libellé" placeholder="Libellé (ex. HbA1c)" defaultValue={m?.label ?? ""} />
            <Input name="mu" aria-label="Unité" placeholder="Unité (ex. %)" defaultValue={m?.unit ?? ""} />
            <select name="mg" aria-label="Sens de la cible" className={sel} defaultValue={m?.goal ?? "max"}><option value="max">Cible : au plus</option><option value="min">Cible : au moins</option></select>
            <Input name="ms" aria-label="Reprise d'un formulaire" placeholder="Reprise : formulaire : data.champ" defaultValue={m?.source ? `${m.source.form} : ${m.source.path}` : ""} />
          </div>
        ))}
      </fieldset>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Visite tous les (mois)"><Input name="months" type="number" min={1} max={24} defaultValue={p?.months ?? 3} /></Field>
        <Field label="Exemple de traitement (aide à la saisie)"><Input name="treatmentHint" defaultValue={p?.treatmentHint ?? ""} /></Field>
      </div>
    </>
  );
}

function PathwayFields({ p }: { p?: Pathway }) {
  const numeric = !!p?.outcome.bands;
  const sides = !p?.sides ? "0" : Object.keys(p.sides).length >= 3 ? "3" : "2";
  return (
    <>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Nom de l'intervention"><Input name="procedure" defaultValue={p?.procedure ?? ""} /></Field>
        <Field label="Côté"><select name="sides" className={sel} defaultValue={sides}><option value="0">Sans objet</option><option value="2">Droite ou gauche</option><option value="3">Droite, gauche ou bilatérale</option></select></Field>
        <Field label="Mesure avant l'intervention (facultatif)"><Input name="pre_label" defaultValue={p?.pre?.label ?? ""} placeholder="Score avant" /></Field>
      </div>
      <Field label="Unité de la mesure avant"><Input name="pre_unit" defaultValue={p?.pre?.unit ?? ""} /></Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Techniques (une par ligne)"><Textarea name="techniques" rows={5} defaultValue={dictToText(p?.techniques)} placeholder={"Cœlioscopie\nLaparotomie"} /></Field>
        <Field label="Complications suivies (une par ligne)"><Textarea name="complications" rows={5} defaultValue={dictToText(p?.complications)} placeholder={"Infection\nHémorragie"} /></Field>
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Résultat attendu *"><Input name="outcome_label" defaultValue={p?.outcome.label ?? ""} placeholder="Suites à un mois" /></Field>
        <Field label="Recueilli après (jours)"><Input name="delay" type="number" min={0} max={730} defaultValue={p?.outcome.delayDays ?? 30} /></Field>
        <Field label="Forme du résultat"><select name="outcome_type" className={sel} defaultValue={numeric ? "chiffre" : "choix"}><option value="choix">Catégories à choisir</option><option value="chiffre">Valeur chiffrée classée</option></select></Field>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Catégories (résultat à choisir) : libellé | bon, moyen, mauvais ou neutre"><Textarea name="choices" rows={4} defaultValue={choicesToText(p?.outcome.choices)} placeholder={"Suites simples | bon\nComplication mineure | moyen\nRéintervention | mauvais"} /></Field>
        <div className="flex flex-col gap-2">
          <Field label="Classes (valeur chiffrée) : de | à | libellé | bon, moyen ou mauvais"><Textarea name="bands" rows={3} defaultValue={bandsToText(p?.outcome.bands)} placeholder={" | 2 | Autonome | bon\n3 | 3 | Handicap modéré | moyen\n4 |  | Handicap sévère | mauvais"} /></Field>
          <Field label="Unité de la valeur"><Input name="outcome_unit" defaultValue={p?.outcome.unit ?? ""} /></Field>
        </div>
      </div>
    </>
  );
}

function ScreeningFields({ p }: { p?: Screening }) {
  const pop = p?.population, ev = p?.evidence;
  return (
    <>
      <p className="text-sm font-semibold">Population</p>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Description"><Input name="population_label" defaultValue={pop?.label ?? ""} placeholder="Femmes de 30 à 49 ans" /></Field>
        <Field label="Diagnostics CIM-10 (début de code)"><Input name="icd" defaultValue={listToText(pop?.icd)} placeholder="E10, E11" /></Field>
        <Field label="Sexe"><select name="sex" className={sel} defaultValue={pop?.sex ?? ""}><option value="">Les deux</option><option value="F">Femmes</option><option value="M">Hommes</option></select></Field>
        <Field label="Âge minimal (ans)"><Input name="minAge" inputMode="numeric" defaultValue={pop?.minAge ?? ""} /></Field>
        <Field label="Âge maximal (ans)"><Input name="maxAge" inputMode="numeric" defaultValue={pop?.maxAge ?? ""} /></Field>
        <Field label="Âge maximal (mois, nourrissons)"><Input name="maxAgeMonths" inputMode="numeric" defaultValue={pop?.maxAgeMonths ?? ""} /></Field>
      </div>
      <p className="text-sm font-semibold">Examen attendu</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Description"><Input name="evidence_label" defaultValue={ev?.label ?? ""} placeholder="Frottis ou IVA" /></Field>
        <Field label="Tous les (mois)" hint="Vide : un seul examen suffit"><Input name="months" inputMode="numeric" defaultValue={p ? p.months ?? "" : 12} /></Field>
        <Field label="Formulaires de spécialité (nom, ou nom : champ)"><Input name="forms" defaultValue={(ev?.forms ?? []).map((f) => (f.field ? `${f.form} : ${f.field}` : f.form)).join(", ")} placeholder="gyneco_col" /></Field>
        <Field label="Analyses de laboratoire (mots du nom)"><Input name="lab" defaultValue={listToText(ev?.lab?.map((x) => x.replace(/^%|%$/g, "")))} placeholder="créatinine" /></Field>
        <Field label="Examens d'imagerie (mots du nom)"><Input name="imaging" defaultValue={listToText(ev?.imaging?.map((x) => x.replace(/^%|%$/g, "")))} placeholder="mammographie" /></Field>
      </div>
    </>
  );
}
