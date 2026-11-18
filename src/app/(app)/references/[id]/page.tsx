import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, Card, Field, Input, Notice, PageHeader, Textarea } from "@/components/ui";
import { Submit } from "@/components/submit";
import { PrintButton } from "@/components/print-button";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { age, dateFr, dateTimeFr } from "@/lib/format";
import { REF_CARE, REF_RECEIVE, REF_STATUS, REF_VIEW, TRANSPORT, type Snapshot } from "@/lib/referrals";
import { receiveReferral, updateReferral } from "../actions";

export const metadata = { title: "Fiche de référence" };
const OK: Record<string, string> = {
  envoyee: "Référence enregistrée. Imprimez la fiche pour accompagner le patient.", enregistree: "Référence reçue enregistrée.",
  accueilli: "Patient accueilli : son dossier est ouvert.", prise_en_charge: "Prise en charge enregistrée.",
  terminee: "Contre-référence enregistrée.", refusee: "Refus enregistré.", annulee: "Référence annulée.",
};

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(REF_VIEW);
  const { id } = await params;
  const sp = await searchParams;
  const supabase = await createClient();
  const { data: r } = await supabase.from("referrals")
    .select("*, patient:patients(id, first_name, last_name, file_number), clinic:clinics(name, address, phone), icd:icd10!referrals_icd_code_fkey(code, label), cicd:icd10!referrals_counter_icd_code_fkey(code, label)")
    .eq("id", id).maybeSingle();
  if (!r) notFound();
  const s = (r.patient_snapshot ?? {}) as Snapshot;
  const p = r.patient as { id: string; first_name: string; last_name: string; file_number: string } | null;
  const clinic = r.clinic as { name: string; address: string | null; phone: string | null };
  const icd = r.icd as { code: string; label: string } | null;
  const cicd = r.cicd as { code: string; label: string } | null;
  const out = r.direction === "sortante";
  const viaPlatform = !!(r.source_referral_id || r.target_referral_id);
  const open = !["terminee", "refusee", "annulee"].includes(r.status);
  const care = can(staff, REF_CARE);
  const row = (k: string, v: React.ReactNode) => <div className="flex justify-between gap-4 border-b border-line py-1.5 text-sm"><dt className="text-muted">{k}</dt><dd className="text-right">{v || "—"}</dd></div>;

  return (
    <>
      <PageHeader title={`${out ? "Référence" : "Référence reçue"} n° ${r.number}`} subtitle={`${out ? "Vers" : "De"} ${r.facility_name} · ${dateTimeFr(r.referred_at)}${viaPlatform ? " · via la plateforme" : ""}`}
        actions={<PrintButton label="Imprimer la fiche" />} />
      {sp.ok && <Notice tone="ok">{OK[sp.ok] ?? "Enregistré."}</Notice>}
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="flex flex-col gap-6 lg:col-span-2">
          <Card title="Fiche de référence">
            <div className="mb-3 hidden text-sm print:block"><b>{out ? clinic.name : r.facility_name}</b>{out && clinic.address ? ` — ${clinic.address}` : ""}{out && clinic.phone ? ` — ${clinic.phone}` : ""}<br />Adressé à : <b>{out ? r.facility_name : clinic.name}</b>{r.specialty ? ` — ${r.specialty}` : ""}</div>
            <div className="mb-4 flex flex-wrap gap-2">
              <Badge tone={REF_STATUS[r.status]?.tone}>{REF_STATUS[r.status]?.label}</Badge>
              {r.urgency === "urgente" && <Badge tone="danger">Urgente</Badge>}
            </div>
            <dl className="grid gap-x-8 sm:grid-cols-2">
              <div>
                {row("Patient", p ? <Link className="text-primary" href={`/patients/${p.id}`}>{p.first_name} {p.last_name}</Link> : `${s.first_name ?? ""} ${s.last_name ?? ""}`)}
                {row(p ? "N° de dossier" : "Dossier d'origine", p?.file_number ?? s.file_number)}
                {row("Sexe · âge", `${s.sex ?? "—"} · ${s.birth_date ? `${age(s.birth_date)} ans (né(e) le ${dateFr(s.birth_date)})` : "—"}`)}
                {row("Téléphone", s.phone)}
                {row("NIN", s.nin)}
                {row("Groupe sanguin", s.blood_group)}
                {row("Allergies", s.allergies?.length ? s.allergies.join(", ") : "Aucune connue")}
              </div>
              <div>
                {row("Service demandé", r.specialty)}
                {row("Diagnostic", icd ? `${icd.code} ${icd.label}` : null)}
                {row("Constantes au départ", r.vitals)}
                {row("Transport", TRANSPORT[r.transport])}
                {row("Accompagné par", r.accompanied_by)}
                {row("Référé par", r.referred_by_name)}
              </div>
            </dl>
            <div className="mt-4 space-y-2 text-sm">
              <p><span className="text-muted">Motif : </span><b data-reason>{r.reason}</b></p>
              {r.clinical_summary && <p className="whitespace-pre-line"><span className="text-muted">Résumé clinique : </span>{r.clinical_summary}</p>}
              {r.treatments && <p className="whitespace-pre-line"><span className="text-muted">Traitements administrés : </span>{r.treatments}</p>}
            </div>
            {out && !viaPlatform && <div className="mt-8 hidden text-sm print:block">Signature et cachet : ______________________</div>}
          </Card>

          {(r.counter_summary || r.refusal_reason) && (
            <Card title={r.status === "refusee" ? "Refus de l'établissement d'accueil" : "Contre-référence"}>
              {r.refusal_reason && <p className="text-sm" data-refusal>Motif du refus : {r.refusal_reason}</p>}
              {r.counter_summary && <div className="text-sm" data-counter>
                <p className="mb-2 text-muted">{r.counter_by_name ?? ""}{r.counter_at ? `, le ${dateTimeFr(r.counter_at)}` : ""}</p>
                {cicd && <p className="mb-2"><span className="text-muted">Diagnostic retenu : </span>{cicd.code} {cicd.label}</p>}
                <p className="whitespace-pre-line">{r.counter_summary}</p>
              </div>}
            </Card>
          )}
        </div>

        <div className="flex flex-col gap-6 print:hidden">
          {!out && r.status === "envoyee" && can(staff, REF_RECEIVE) && (
            <Card title="Accueillir le patient">
              <form action={receiveReferral.bind(null, id)} className="flex flex-col gap-3">
                <Field label="Dossier existant (facultatif)" hint="Sans numéro, le dossier est retrouvé par le NIN ou créé à partir de l'identité transmise."><Input name="file_number" placeholder="P-000123" /></Field>
                <Submit>Patient arrivé</Submit>
              </form>
            </Card>
          )}
          {open && care && !(out && viaPlatform) && !(out === false && r.status === "envoyee") && (
            <Card title={out ? "Suite donnée par l'établissement d'accueil" : "Prise en charge et contre-référence"}>
              {!out && r.status === "recue" && (
                <form action={updateReferral.bind(null, id, "prise_en_charge")} className="mb-4"><Submit variant="secondary">Pris en charge</Submit></form>
              )}
              <form action={updateReferral.bind(null, id, "terminee")} className="flex flex-col gap-3">
                <Field label="Diagnostic retenu (CIM-10)"><Input name="counter_icd" placeholder="S06.5" /></Field>
                <Field label={out ? "Contre-référence reçue (résumé)" : "Contre-référence"} hint="Diagnostic, traitement réalisé, traitement de sortie, suivi à assurer par l'établissement d'origine.">
                  <Textarea name="counter" rows={5} required minLength={10} />
                </Field>
                <Submit>{out ? "Enregistrer la contre-référence" : "Envoyer la contre-référence"}</Submit>
              </form>
            </Card>
          )}
          {open && care && ((!out && r.status === "envoyee") || (out && !viaPlatform)) && (
            <Card title={out ? "Patient non reçu" : "Refuser la référence"}>
              <form action={updateReferral.bind(null, id, "refusee")} className="flex flex-col gap-3">
                <Field label="Motif"><Input name="refusal" required minLength={4} placeholder="Pas de place en réanimation : orienter vers…" /></Field>
                <Submit variant="secondary">Enregistrer le refus</Submit>
              </form>
            </Card>
          )}
          {out && r.status === "envoyee" && care && (
            <Card title="Annuler">
              <form action={updateReferral.bind(null, id, "annulee")}><Submit variant="secondary">Annuler la référence</Submit></form>
            </Card>
          )}
          {out && viaPlatform && open && <Notice tone="info">L&apos;établissement d&apos;accueil utilise Gravity Santé : son accueil et sa contre-référence s&apos;afficheront ici automatiquement.</Notice>}
        </div>
      </div>
    </>
  );
}
