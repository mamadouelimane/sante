import Link from "next/link";
import { Badge, Card, Field, Input, Notice, PageHeader, Select, Stat } from "@/components/ui";
import { Submit } from "@/components/submit";
import { PrintButton } from "@/components/print-button";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, dateTimeFr, fullName } from "@/lib/format";
import { endLeave, endMeasure, openMeasure, saveType, startLeave, writeCertificate } from "./actions";

export const dynamic = "force-dynamic";
const OK: Record<string, string> = { type: "Type de mesure enregistré.", mesure: "Mesure ouverte, certificats à rédiger planifiés.", certificat: "Certificat enregistré.", sortie: "Sortie de courte durée enregistrée.", retour: "Retour enregistré.", levee: "Mesure levée." };
type T = { id: string; name: string; certificate_hours: number[]; renewal_days: number | null };
type Me = { id: string; type_id: string; started_at: string; requester: string | null; reason: string; ended_at: string | null; end_reason: string | null; patient: { first_name: string; last_name: string; file_number: string } | null };
type Ce = { id: string; measure_id: string; label: string; due_at: string; written_at: string | null; summary: string | null };
type Le = { id: string; measure_id: string; out_at: string; back_planned: string; back_at: string | null; companion: string | null };

/**
 * Soins sans consentement : types de mesures définis par l'établissement (échéances des certificats, renouvellement),
 * mesures en cours avec certificats dus ou en retard, sorties de courte durée et retours, levée motivée, registre imprimable.
 */
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "medecin", "infirmier", "direction"]);
  const sp = await searchParams;
  const supabase = await createClient();
  const [{ data: ty }, { data: me }, { data: ce }, { data: le }] = await Promise.all([
    supabase.from("mh_measure_types").select("id, name, certificate_hours, renewal_days").eq("active", true).order("name"),
    supabase.from("mh_measures").select("id, type_id, started_at, requester, reason, ended_at, end_reason, patient:patients(first_name, last_name, file_number)").order("started_at", { ascending: false }).limit(300),
    supabase.from("mh_certificates").select("id, measure_id, label, due_at, written_at, summary").order("due_at"),
    supabase.from("mh_leaves").select("id, measure_id, out_at, back_planned, back_at, companion").order("out_at", { ascending: false }),
  ]);
  const T = (ty ?? []) as T[], M = (me ?? []) as unknown as Me[], Ce = (ce ?? []) as Ce[], L = (le ?? []) as Le[];
  const now = new Date().toISOString();
  const open = M.filter((m) => !m.ended_at);
  const overdue = Ce.filter((c) => !c.written_at && c.due_at < now && open.some((m) => m.id === c.measure_id));
  const out = L.filter((l) => !l.back_at && open.some((m) => m.id === l.measure_id));
  const doc = can(staff, ["admin", "medecin"]);
  const tname = (id: string) => T.find((t) => t.id === id)?.name ?? "Mesure";
  return (
    <>
      <PageHeader title="Soins sans consentement" subtitle="Mesures, certificats, sorties de courte durée et registre" actions={<><Link className="text-sm text-primary" href="/sante-mentale">Santé mentale</Link><PrintButton label="Imprimer le registre" /></>} />
      {sp.ok && OK[sp.ok] && <Notice tone="ok">{OK[sp.ok]}</Notice>}
      {sp.erreur && <Notice tone="danger"><span data-erreur>{sp.erreur}</span></Notice>}
      <div className="mb-4 grid gap-3 sm:grid-cols-3" data-kpi>
        <Stat label="Mesures en cours" value={open.length} />
        <Stat label="Certificats en retard" value={overdue.length} />
        <Stat label="Patients en sortie" value={out.length} />
      </div>
      {!T.length && <Notice tone="info">Aucun type de mesure n&apos;est défini. Créez ceux prévus par le droit applicable dans l&apos;établissement, avec les échéances de certificats qu&apos;il impose : rien n&apos;est pré-rempli.</Notice>}
      <div className="grid gap-4" data-mesures>
        {open.map((m) => {
          const certs = Ce.filter((c) => c.measure_id === m.id), lv = L.filter((l) => l.measure_id === m.id), cur = lv.find((l) => !l.back_at);
          return (
            <Card key={m.id} title={`${m.patient ? fullName(m.patient) : ""} · ${m.patient?.file_number ?? ""}`} actions={<Badge tone="warn">{tname(m.type_id)}</Badge>}>
              <div data-mesure={m.id} className="text-sm">
                <p className="text-muted">Depuis le {dateTimeFr(m.started_at)}{m.requester ? ` · à la demande de ${m.requester}` : ""} · {m.reason}</p>
                <ul className="mt-2 divide-y divide-line" data-certificats>{certs.map((c) => (
                  <li key={c.id} className="py-1.5" data-certificat={c.id}>
                    <span className="font-medium">{c.label}</span> · dû le {dateTimeFr(c.due_at)}{" "}
                    {c.written_at ? <Badge tone="ok">rédigé le {dateTimeFr(c.written_at)}</Badge> : c.due_at < now ? <Badge tone="danger">en retard</Badge> : <Badge tone="info">à venir</Badge>}
                    {!c.written_at && doc && (
                      <form action={writeCertificate.bind(null, c.id)} className="mt-1 flex gap-2"><Input name="summary" placeholder="Constatations de l'examen" className="flex-1" /><Submit variant="secondary" className="px-2 py-1" pendingText="…">Rédigé</Submit></form>)}
                  </li>))}</ul>
                {cur ? (
                  <div className={`mt-2 ${cur.back_planned < now ? "font-semibold text-danger" : ""}`} data-sortie>En sortie depuis {dateTimeFr(cur.out_at)}, retour prévu {dateTimeFr(cur.back_planned)}{cur.companion ? ` (avec ${cur.companion})` : ""}{cur.back_planned < now ? " · retour en retard" : ""}
                    {doc && <form action={endLeave.bind(null, cur.id)} className="mt-1"><Submit variant="secondary" className="px-2 py-1" pendingText="…">Retour du patient</Submit></form>}</div>
                ) : doc && (
                  <form action={startLeave.bind(null, m.id)} className="mt-2 flex flex-wrap items-end gap-2" data-form-sortie>
                    <Field label="Retour prévu"><Input name="back_planned" type="datetime-local" required /></Field><Input name="companion" placeholder="Accompagnant" className="w-40" />
                    <Submit variant="ghost" className="px-2 py-1" pendingText="…">Sortie de courte durée</Submit>
                  </form>)}
                {doc && (
                  <form action={endMeasure.bind(null, m.id)} className="mt-2 flex gap-2" data-form-levee><Input name="end_reason" placeholder="Motif de la levée" className="flex-1" /><Submit variant="ghost" className="px-2 py-1" pendingText="…">Lever la mesure</Submit></form>)}
              </div>
            </Card>);
        })}
      </div>
      {doc && T.length > 0 && (
        <Card title="Ouvrir une mesure" className="mt-4 max-w-3xl">
          <form action={openMeasure} className="grid gap-2 sm:grid-cols-2" data-form-mesure>
            <Input name="file" placeholder="N° de dossier" required /><Select name="type_id" defaultValue={T[0]?.id}>{T.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</Select>
            <Input name="requester" placeholder="Demandeur (tiers), le cas échéant" /><Input name="reason" placeholder="Motif (troubles constatés)" required />
            <div className="sm:col-span-2"><Submit>Ouvrir la mesure</Submit></div>
          </form>
        </Card>)}
      <Card title="Registre" className="mt-4">
        <table className="w-full text-sm" data-registre>
          <thead><tr className="text-left text-xs text-muted"><th>Patient</th><th>Mesure</th><th>Début</th><th>Fin</th><th>Certificats</th><th>Sorties</th></tr></thead>
          <tbody>{M.map((m) => (
            <tr key={m.id} className="border-t border-line"><td>{m.patient?.file_number} {m.patient ? fullName(m.patient) : ""}</td><td>{tname(m.type_id)}</td><td>{dateFr(m.started_at)}</td>
              <td>{m.ended_at ? `${dateFr(m.ended_at)} · ${m.end_reason}` : "en cours"}</td><td>{Ce.filter((c) => c.measure_id === m.id && c.written_at).length}/{Ce.filter((c) => c.measure_id === m.id).length}</td><td>{L.filter((l) => l.measure_id === m.id).length}</td></tr>))}</tbody>
        </table>
      </Card>
      {doc && (
        <Card title="Types de mesures de l'établissement" className="mt-4 max-w-3xl">
          {T.length > 0 && <ul className="mb-3 text-sm" data-types>{T.map((t) => <li key={t.id}>{t.name} · certificats à {t.certificate_hours.length ? t.certificate_hours.map((h) => `${h} h`).join(", ") : "—"}{t.renewal_days ? ` · renouvellement tous les ${t.renewal_days} j` : ""}</li>)}</ul>}
          <form action={saveType} className="grid gap-2 sm:grid-cols-3" data-form-type>
            <Input name="name" placeholder="Nom (ex. à la demande d'un tiers)" required /><Input name="hours" placeholder="Certificats à (heures) : 24, 72" /><Input name="renewal_days" type="number" placeholder="Renouvellement (jours)" />
            <div className="sm:col-span-3"><Submit variant="secondary">Ajouter le type</Submit></div>
          </form>
        </Card>)}
    </>
  );
}
