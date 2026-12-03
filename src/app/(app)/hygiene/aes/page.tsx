import Link from "next/link";
import { Badge, Card, Field, Input, Notice, PageHeader, Select, Stat } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, dateTimeFr, fullName, todayISO } from "@/lib/format";
import { care, closeCase, declare, followupDone, saveSettings } from "./actions";
import type { Role } from "@/lib/types";

const ALL: Role[] = ["admin", "medecin", "infirmier", "accueil", "labo", "caisse", "pharmacie", "direction", "imagerie", "technique", "comptable", "rh", "achats", "qualite", "secretariat", "communication", "archives"];

export const dynamic = "force-dynamic";
const KIND: Record<string, string> = { piqure: "Piqûre", coupure: "Coupure", projection_muqueuse: "Projection sur muqueuse (œil, bouche)", projection_peau_lesee: "Projection sur peau lésée", morsure: "Morsure", autre: "Autre" };
const PEP: Record<string, string> = { non_indique: "Prophylaxie non indiquée", debute: "Prophylaxie débutée", refuse: "Prophylaxie refusée" };
const OK: Record<string, string> = { declare: "Accident déclaré : présentez-vous sans attendre au référent AES.", pris_en_charge: "Prise en charge enregistrée, suivi planifié.", suivi: "Contrôle noté fait.", clos: "Dossier clos.", reglages: "Réglages enregistrés." };
type E = { id: string; staff_id: string; occurred_at: string; kind: string; circumstances: string; device: string | null; source_known: boolean; first_aid: boolean; declared_at: string;
  seen_at: string | null; pep: string | null; closed_at: string | null; staff: { full_name: string; role: string } | null; source: { first_name: string; last_name: string; file_number: string } | null };
const hours = (a: string, b: string) => Math.round(((+new Date(b) - +new Date(a)) / 3600_000) * 10) / 10;

/**
 * Accidents d'exposition au sang : déclaration par tout membre du personnel (chacun ne voit que les siennes), prise en charge par le
 * référent (délai depuis l'accident, prophylaxie), suivi sérologique selon le calendrier de l'établissement, statistiques.
 */
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(ALL);
  const sp = await searchParams;
  const supabase = await createClient();
  const ref = can(staff, ["admin", "qualite", "medecin"]);
  const [{ data: ex }, { data: fu }, { data: set }] = await Promise.all([
    supabase.from("blood_exposures").select("id, staff_id, occurred_at, kind, circumstances, device, source_known, first_aid, declared_at, seen_at, pep, closed_at, staff:profiles!blood_exposures_staff_id_fkey(full_name, role), source:patients(first_name, last_name, file_number)").order("occurred_at", { ascending: false }).limit(200),
    supabase.from("blood_exposure_followups").select("id, exposure_id, label, due_on, done_on").order("due_on"),
    supabase.from("ipc_settings").select("aes_target_hours, aes_followup_weeks").maybeSingle(),
  ]);
  const E = (ex ?? []) as unknown as E[], F = fu ?? [];
  const target = set?.aes_target_hours ?? null, today = todayISO();
  const open = E.filter((e) => !e.closed_at);
  const year = E.filter((e) => e.occurred_at.slice(0, 4) === today.slice(0, 4));
  const seen = E.filter((e) => e.seen_at), late = target ? seen.filter((e) => hours(e.occurred_at, e.seen_at!) > target).length : null;
  return (
    <>
      <PageHeader title="Accidents d'exposition au sang" subtitle="Déclaration, prise en charge, suivi sérologique" actions={<Link className="text-sm text-primary" href="/hygiene/precautions">Prévention des infections</Link>} />
      {sp.ok && OK[sp.ok] && <Notice tone="ok">{OK[sp.ok]}</Notice>}
      {sp.erreur && <Notice tone="danger"><span data-erreur>{sp.erreur}</span></Notice>}
      <Notice tone="warn">En cas d&apos;accident : laver immédiatement à l&apos;eau et au savon (ou rincer abondamment une muqueuse), sans faire saigner, puis se présenter sans attendre au référent AES.</Notice>
      {ref && (
        <div className="my-4 grid gap-3 sm:grid-cols-4" data-kpi>
          <Stat label={`AES en ${today.slice(0, 4)}`} value={year.length} />
          <Stat label="Dossiers ouverts" value={open.length} />
          <Stat label="Délai médian de prise en charge" value={seen.length ? `${[...seen.map((e) => hours(e.occurred_at, e.seen_at!))].sort((a, b) => a - b)[Math.floor(seen.length / 2)]} h` : "—"} />
          <Stat label="Pris en charge hors délai cible" value={late === null ? "délai non fixé" : late} />
        </div>)}
      <Card title={ref ? "Déclarations" : "Mes déclarations"} className="mt-4">
        {!E.length ? <p className="text-sm text-muted">Aucune déclaration.</p> : (
          <ul className="divide-y divide-line text-sm" data-aes>{E.map((e) => {
            const fl = F.filter((x) => x.exposure_id === e.id);
            return (
              <li key={e.id} className="py-2" data-declaration={e.id}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span><b>{e.staff?.full_name}</b> · {KIND[e.kind]} le {dateTimeFr(e.occurred_at)}{e.device ? ` · ${e.device}` : ""} · source {e.source ? `${fullName(e.source)} (${e.source.file_number})` : "inconnue"}{!e.first_aid && " · premiers soins non faits"}</span>
                  {e.closed_at ? <Badge tone="neutral">clos</Badge> : e.seen_at ? <Badge tone={target && hours(e.occurred_at, e.seen_at) > target ? "warn" : "ok"} >vu en {hours(e.occurred_at, e.seen_at)} h · {PEP[e.pep ?? ""]}</Badge> : <Badge tone="danger">à prendre en charge</Badge>}
                </div>
                <p className="text-xs text-muted">{e.circumstances}</p>
                {ref && !e.seen_at && (
                  <form action={care.bind(null, e.id)} className="mt-1 flex gap-2" data-prise-en-charge><Select name="pep" defaultValue="" className="w-64"><option value="" disabled>Décision de prophylaxie</option>{Object.entries(PEP).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select><Submit variant="secondary" className="px-2 py-1" pendingText="…">Pris en charge</Submit></form>)}
                {fl.length > 0 && <ul className="mt-1 flex flex-wrap gap-2" data-suivi>{fl.map((x) => (
                  <li key={x.id} className="flex items-center gap-1 text-xs">{x.label} ({dateFr(x.due_on)}) {x.done_on ? <Badge tone="ok">fait</Badge> : x.due_on < today ? <Badge tone="danger">en retard</Badge> : <Badge tone="info">à venir</Badge>}
                    {ref && !x.done_on && <form action={followupDone.bind(null, x.id)}><Submit variant="ghost" className="px-1 py-0 text-xs" pendingText="…">fait</Submit></form>}</li>))}</ul>}
                {ref && e.seen_at && !e.closed_at && fl.every((x) => x.done_on) && <form action={closeCase.bind(null, e.id)} className="mt-1 flex gap-2"><Input name="note" placeholder="Conclusion" className="w-64" /><Submit variant="ghost" className="px-2 py-1" pendingText="…">Clore le dossier</Submit></form>}
              </li>);
          })}</ul>)}
      </Card>
      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Card title="Déclarer un accident">
          <form action={declare} className="grid gap-2" data-form-aes>
            <Field label="Date et heure de l'accident (vide = maintenant)"><Input name="occurred_at" type="datetime-local" /></Field>
            <Select name="kind" defaultValue="piqure">{Object.entries(KIND).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select>
            <Input name="device" placeholder="Matériel en cause (aiguille, bistouri…)" /><Input name="circumstances" placeholder="Circonstances" required />
            <Input name="source_file" placeholder="N° de dossier du patient source (si connu)" />
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="first_aid" /> Premiers soins faits (lavage, antisepsie)</label>
            <Submit>Déclarer</Submit>
          </form>
        </Card>
        {ref && (
          <Card title="Réglages de l'établissement">
            <form action={saveSettings} className="grid gap-2" data-form-reglages>
              <Field label="Délai cible de prise en charge (heures)"><Input name="target_hours" type="number" defaultValue={target ?? ""} /></Field>
              <Field label="Contrôles sérologiques (semaines après l'accident)"><Input name="weeks" placeholder="ex. 6, 12" defaultValue={(set?.aes_followup_weeks ?? []).join(", ")} /></Field>
              <p className="text-xs text-muted">À renseigner selon le protocole de l&apos;établissement ; rien n&apos;est pré-rempli.</p>
              <Submit variant="secondary">Enregistrer</Submit>
            </form>
          </Card>)}
      </div>
    </>
  );
}
