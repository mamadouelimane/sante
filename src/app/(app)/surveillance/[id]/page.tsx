import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, Card, Field, Input, Notice, PageHeader, Select, Textarea } from "@/components/ui";
import { Submit } from "@/components/submit";
import { PrintButton } from "@/components/print-button";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { age, dateFr, dateTimeFr, fullName, todayISO } from "@/lib/format";
import { CLASSIFICATION, IDSR_EDIT, IDSR_TRANSMIT, IDSR_VIEW, OUTCOME, VACCINATION, isLate } from "@/lib/idsr";
import { SurveillanceNav } from "../nav";
import { transmitCase, updateCase } from "../actions";

export const metadata = { title: "Fiche de notification" };
const OK: Record<string, string> = { declare: "Cas déclaré. La direction est alertée.", maj: "Fiche mise à jour.", transmis: "Transmission au district enregistrée." };

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(IDSR_VIEW);
  const { id } = await params;
  const sp = await searchParams;
  const supabase = await createClient();
  const { data: c } = await supabase.from("idsr_cases")
    .select("*, disease:idsr_diseases(*), icd:icd10(code, label), patient:patients(id, first_name, last_name, file_number, sex, birth_date, address, phone, nin), notifier:profiles!idsr_cases_notified_by_fkey(full_name), author:profiles!idsr_cases_created_by_fkey(full_name), clinic:clinics(name, address, phone)")
    .eq("id", id).maybeSingle();
  if (!c) notFound();
  const d = c.disease as { code: string; name: string; immediate: boolean; sample: string | null; vaccine_preventable: boolean };
  const p = c.patient as { id: string; first_name: string; last_name: string; file_number: string; sex: string | null; birth_date: string | null; address: string | null; phone: string | null; nin: string | null };
  const icd = c.icd as { code: string; label: string } | null;
  const clinic = c.clinic as { name: string; address: string | null; phone: string | null };
  const edit = can(staff, [...IDSR_EDIT, "labo"]);
  const late = isLate({ ...c, immediate: d.immediate });
  const row = (k: string, v: React.ReactNode) => <div className="flex justify-between gap-4 border-b border-line py-1.5 text-sm"><dt className="text-muted">{k}</dt><dd className="text-right">{v}</dd></div>;

  return (
    <>
      <PageHeader title={`Cas n° ${c.number} — ${d.name}`} subtitle={`Détecté le ${dateTimeFr(c.detected_at)}${(c.author as { full_name: string } | null) ? ` par ${(c.author as { full_name: string }).full_name}` : ""}`}
        actions={<PrintButton label="Imprimer la fiche" />} />
      <SurveillanceNav current="/surveillance" edit={can(staff, IDSR_EDIT)} />
      {sp.ok && <Notice tone="ok">{OK[sp.ok] ?? "Enregistré."}</Notice>}
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      {late && <Notice tone="danger">Notification immédiate en retard : ce cas devait être transmis au district dans les 24 heures.</Notice>}

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="flex flex-col gap-6 lg:col-span-2">
          <Card title="Fiche individuelle de notification">
            <div className="mb-3 hidden text-sm print:block">{clinic.name}{clinic.address ? ` — ${clinic.address}` : ""}{clinic.phone ? ` — ${clinic.phone}` : ""}</div>
            <div className="mb-4 flex flex-wrap gap-2">
              <Badge tone={CLASSIFICATION[c.classification]?.tone}>{CLASSIFICATION[c.classification]?.label}</Badge>
              {d.immediate && <Badge tone="danger">Notification immédiate</Badge>}
              <Badge tone={c.district_status === "transmis" ? "ok" : "warn"}>{c.district_status === "transmis" ? "Transmis au district" : "À transmettre au district"}</Badge>
            </div>
            <dl className="grid gap-x-8 sm:grid-cols-2">
              <div>
                {row("Patient", <Link className="text-primary" href={`/patients/${p.id}`}>{fullName(p)}</Link>)}
                {row("N° de dossier", p.file_number)}
                {row("Sexe · âge", `${p.sex ?? "—"} · ${p.birth_date ? `${age(p.birth_date)} ans (né(e) le ${dateFr(p.birth_date)})` : "—"}`)}
                {row("Adresse", p.address ?? "—")}
                {row("Téléphone", p.phone ?? "—")}
                {row("NIN", p.nin ?? "—")}
              </div>
              <div>
                {row("Maladie", d.name)}
                {row("Diagnostic CIM-10", icd ? `${icd.code} ${icd.label}` : "—")}
                {row("Début des signes", dateFr(c.onset_date))}
                {row("Prélèvement", c.sample_taken ? `Oui${c.sample_date ? `, le ${dateFr(c.sample_date)}` : ""}` : "Non")}
                {row("Résultat de laboratoire", c.lab_result ?? "—")}
                {row("Vaccination", `${VACCINATION[c.vaccination]}${c.vaccine_doses != null ? ` (${c.vaccine_doses} dose(s))` : ""}`)}
                {row("Issue", `${OUTCOME[c.outcome]}${c.outcome_date && c.outcome !== "en_cours" ? ` le ${dateFr(c.outcome_date)}` : ""}`)}
              </div>
            </dl>
            {c.exposure && <p className="mt-3 text-sm"><span className="text-muted">Exposition, voyage, contacts : </span>{c.exposure}</p>}
            {d.sample && <p className="mt-3 text-sm text-muted print:hidden">Prélèvement attendu : {d.sample}.</p>}
            {c.district_status === "transmis" && <p className="mt-3 text-sm" data-transmitted>Transmis au district le {dateTimeFr(c.notified_at)}{(c.notifier as { full_name: string } | null) ? ` par ${(c.notifier as { full_name: string }).full_name}` : ""} — référence : {c.district_reference}</p>}
          </Card>

          {edit && (
            <Card title="Suivi du cas" className="print:hidden">
              <form action={updateCase.bind(null, id)} className="grid gap-4 sm:grid-cols-2">
                <Field label="Classification"><Select name="classification" defaultValue={c.classification}>{Object.entries(CLASSIFICATION).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</Select></Field>
                <Field label="Début des signes"><Input type="date" name="onset_date" defaultValue={c.onset_date} max={todayISO()} /></Field>
                <Field label="Prélèvement réalisé"><Select name="sample_taken" defaultValue={c.sample_taken ? "1" : "0"}><option value="0">Non</option><option value="1">Oui</option></Select></Field>
                <Field label="Date du prélèvement"><Input type="date" name="sample_date" defaultValue={c.sample_date ?? ""} max={todayISO()} /></Field>
                <Field label="Résultat de laboratoire" className="sm:col-span-2"><Input name="lab_result" defaultValue={c.lab_result ?? ""} placeholder="IgM rougeole positive (IPD, 14/11)" /></Field>
                <Field label="Vaccination"><Select name="vaccination" defaultValue={c.vaccination}>{Object.entries(VACCINATION).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
                <Field label="Nombre de doses"><Input type="number" name="vaccine_doses" min={0} max={10} defaultValue={c.vaccine_doses ?? ""} /></Field>
                <Field label="Issue"><Select name="outcome" defaultValue={c.outcome}>{Object.entries(OUTCOME).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
                <Field label="Date de l'issue"><Input type="date" name="outcome_date" defaultValue={c.outcome_date ?? ""} max={todayISO()} /></Field>
                <Field label="Exposition, voyage, contacts" className="sm:col-span-2"><Textarea name="exposure" rows={2} defaultValue={c.exposure ?? ""} /></Field>
                <div className="sm:col-span-2"><Submit>Enregistrer</Submit></div>
              </form>
            </Card>
          )}
        </div>

        <div className="flex flex-col gap-6 print:hidden">
          {c.district_status === "a_transmettre" && c.classification !== "ecarte" && can(staff, IDSR_TRANSMIT) && (
            <Card title="Transmettre au district sanitaire">
              <p className="mb-3 text-sm text-muted">{d.immediate ? "Notification immédiate : appeler le point focal du district, puis enregistrer ici le moyen et la référence." : "Ce cas figurera aussi dans le rapport hebdomadaire."}</p>
              <form action={transmitCase.bind(null, id)} className="flex flex-col gap-3">
                <Field label="Moyen et référence"><Input name="reference" required minLength={2} placeholder="Appel au médecin-chef de district, 14 h 10" /></Field>
                <Submit>Enregistrer la transmission</Submit>
              </form>
            </Card>
          )}
          <Card title="Conduite à tenir">
            <ul className="list-disc space-y-1 pl-5 text-sm">
              {d.immediate && <li>Notifier le district dans les 24 heures.</li>}
              {d.sample && <li>Prélèvement : {d.sample}.</li>}
              {d.vaccine_preventable && <li>Vérifier le statut vaccinal du patient et de son entourage.</li>}
              <li>Rechercher d&apos;autres cas dans l&apos;entourage et le quartier.</li>
              <li>Appliquer les mesures d&apos;isolement adaptées.</li>
            </ul>
          </Card>
        </div>
      </div>
    </>
  );
}
