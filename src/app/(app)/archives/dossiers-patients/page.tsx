import Link from "next/link";
import { Badge, Card, Field, Input, Notice, PageHeader, Stat, cx } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, dateTimeFr, fullName } from "@/lib/format";
import { RECORD_EVENT, RECORD_REASON } from "@/lib/data-protection";
import { ArchivesNav } from "../nav";
import { archiveByFile, recordAction, runArchiving } from "../../protection-donnees/actions";

export const metadata = { title: "Cycle de vie des dossiers patients" };
export const dynamic = "force-dynamic";
const OK: Record<string, string> = { archive: "Dossier archivé.", reactive: "Dossier réactivé.", prolonge: "Conservation prolongée.", gel: "Dossier gelé : il ne pourra pas être éliminé tant que le gel dure.", degel: "Gel levé." };
type Row = { patient_id: string; status: string; reason: string; last_activity: string | null; archived_at: string; retention_until: string | null; legal_hold: boolean; hold_reason: string | null; reactivated_at: string | null;
  patient: { first_name: string; last_name: string; file_number: string } | null };

/** Dossiers archivés après une période sans activité, réactivés au retour du patient, conservés jusqu'à leur terme. */
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "archives", "direction"]);
  const sp = await searchParams;
  const archivist = can(staff, ["admin", "archives"]);
  const vue = ["terme", "reactives", "gel"].includes(sp.vue) ? sp.vue : "archives";
  const today = new Date().toISOString().slice(0, 10);
  const supabase = await createClient();
  const base = () => supabase.from("patient_record_archives").select("patient_id", { count: "exact", head: true });
  let q = supabase.from("patient_record_archives").select("patient_id, status, reason, last_activity, archived_at, retention_until, legal_hold, hold_reason, reactivated_at, patient:patients(first_name, last_name, file_number)").limit(200);
  q = vue === "terme" ? q.eq("status", "archive").eq("legal_hold", false).lte("retention_until", today).order("retention_until")
    : vue === "reactives" ? q.eq("status", "reactive").order("reactivated_at", { ascending: false })
    : vue === "gel" ? q.eq("legal_hold", true).order("archived_at", { ascending: false })
    : q.eq("status", "archive").order("archived_at", { ascending: false });
  const term = (sp.q ?? "").replace(/[,()%*]/g, "").trim();
  if (term) { const { data: pts } = await supabase.from("patients").select("id").or(`file_number.ilike.%${term}%,last_name.ilike.%${term}%`).limit(50); q = q.in("patient_id", (pts ?? []).map((p) => p.id).concat("00000000-0000-0000-0000-000000000000")); }
  const [{ data }, { count: nArch }, { count: nTerm }, { count: nReact }, { count: nGel }, { data: st }, { data: ev }] = await Promise.all([
    q, base().eq("status", "archive"), base().eq("status", "archive").eq("legal_hold", false).lte("retention_until", today), base().eq("status", "reactive"), base().eq("legal_hold", true),
    supabase.from("data_protection_settings").select("inactive_years, record_retention_years").maybeSingle(),
    supabase.from("patient_record_events").select("id, action, note, at, patient:patients(first_name, last_name)").order("at", { ascending: false }).limit(12),
  ]);
  const rows = (data ?? []) as unknown as Row[];
  const back = `/archives/dossiers-patients?vue=${vue}`;
  return (
    <>
      <PageHeader title="Dossiers patients : cycle de vie" subtitle="Actif, archivé après une période sans activité, réactivé au retour du patient, conservé jusqu'à son terme" />
      <ArchivesNav current="/archives/dossiers-patients" archivist={archivist} />
      {sp.ok === "archivage" && <Notice tone="ok">{sp.n ?? 0} dossier(s) inactif(s) archivé(s).</Notice>}
      {sp.ok && OK[sp.ok] && <Notice tone="ok">{OK[sp.ok]}</Notice>}
      {sp.erreur && <Notice tone="danger"><span data-erreur>{sp.erreur}</span></Notice>}
      <div className="mb-6 grid gap-4 sm:grid-cols-4" data-cycle={`${nArch ?? 0}|${nTerm ?? 0}|${nReact ?? 0}|${nGel ?? 0}`}>
        <Stat label="Dossiers archivés" value={nArch ?? 0} hint={st?.inactive_years ? `après ${st.inactive_years} an(s) sans activité` : "Durée non fixée"} />
        <Stat label="Au terme de conservation" value={nTerm ?? 0} hint="Décision à prendre" />
        <Stat label="Réactivés" value={nReact ?? 0} hint="Retour du patient" />
        <Stat label="Sous gel" value={nGel ?? 0} hint="Conservation obligatoire" />
      </div>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div className="flex gap-1 overflow-x-auto border-b border-line">
          {[["archives", "Archivés"], ["terme", "Au terme"], ["reactives", "Réactivés"], ["gel", "Sous gel"]].map(([k, l]) => (
            <Link key={k} href={`?vue=${k}`} className={cx("whitespace-nowrap border-b-2 px-4 py-2 text-sm font-semibold", vue === k ? "border-primary text-primary" : "border-transparent text-muted hover:text-ink")}>{l}</Link>
          ))}
        </div>
        <form className="flex gap-2"><input type="hidden" name="vue" value={vue} /><Input name="q" defaultValue={sp.q ?? ""} placeholder="Nom ou n° de dossier" aria-label="Rechercher" /><button className="rounded-lg border border-line px-3 text-sm font-semibold">Chercher</button></form>
      </div>
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="flex flex-col gap-3 lg:col-span-2">
          {rows.length === 0 && <Card><p className="text-sm text-muted">Aucun dossier dans cette liste.</p></Card>}
          {rows.map((r) => (
            <div key={r.patient_id} className="rounded-[var(--radius-card)] border border-line bg-surface p-4 text-sm" data-dossier-archive={r.patient?.file_number}>
              <div className="flex flex-wrap items-center gap-2">
                <Link className="font-semibold text-primary" href={`/patients/${r.patient_id}`}>{fullName(r.patient)}</Link><span className="text-xs text-muted">{r.patient?.file_number}</span>
                <Badge tone={r.status === "archive" ? "neutral" : "ok"}>{r.status === "archive" ? "Archivé" : "Réactivé"}</Badge><Badge>{RECORD_REASON[r.reason]}</Badge>
                {r.legal_hold && <Badge tone="warn">Gel : {r.hold_reason}</Badge>}
                {r.retention_until && r.retention_until <= today && !r.legal_hold && <Badge tone="danger">Terme atteint</Badge>}
              </div>
              <p className="mt-1 text-muted">Dernière activité {dateFr(r.last_activity)} · archivé le {dateFr(r.archived_at)} · conservation jusqu&apos;au {r.retention_until ? dateFr(r.retention_until) : "— (durée non fixée)"}{r.reactivated_at ? ` · réactivé le ${dateFr(r.reactivated_at)}` : ""}</p>
              {archivist && (
                <details className="mt-2"><summary className="cursor-pointer text-xs font-semibold text-primary">Décider</summary>
                  <div className="mt-2 flex flex-col gap-2">
                    {r.status === "archive" && <form action={recordAction.bind(null, r.patient_id, "reactive", back)}><Submit variant="secondary">Réactiver le dossier</Submit></form>}
                    <form action={recordAction.bind(null, r.patient_id, "prolonge", back)} className="flex flex-wrap items-end gap-2">
                      <Field label="Prolonger de (années)"><Input name="years" type="number" min={1} max={50} defaultValue={5} className="w-24" /></Field>
                      <Field label="Motif *"><Input name="note" placeholder="Suivi d'une maladie chronique, recherche…" /></Field>
                      <Submit variant="secondary">Prolonger</Submit>
                    </form>
                    <form action="/archives/dossiers-patients/export" method="get" className="flex flex-wrap items-end gap-2">
                      <input type="hidden" name="patient" value={r.patient_id} />
                      <Field label="Copie complète du dossier : motif *"><Input name="motif" required placeholder="Demande du patient, transfert…" /></Field>
                      <button className="rounded-lg border border-line px-3 py-2 text-sm font-semibold">Télécharger (JSON)</button>
                    </form>
                    {r.legal_hold ? <form action={recordAction.bind(null, r.patient_id, "degel", back)}><Submit variant="ghost">Lever le gel</Submit></form> : (
                      <form action={recordAction.bind(null, r.patient_id, "gel", back)} className="flex flex-wrap items-end gap-2">
                        <Field label="Geler : motif *"><Input name="note" placeholder="Contentieux, enquête, réquisition…" /></Field><Submit variant="secondary">Geler</Submit>
                      </form>
                    )}
                  </div>
                </details>
              )}
            </div>
          ))}
          {vue === "terme" && <p className="text-xs text-muted">Au terme de conservation, aucune donnée n&apos;est effacée par l&apos;application : la décision (prolonger, verser aux archives définitives, éliminer selon la procédure de l&apos;établissement) est prise et tracée par les archives. Le dossier papier suit la procédure d&apos;élimination des archives.</p>}
        </div>
        <div className="flex flex-col gap-6">
          {archivist && (
            <Card title="Archiver">
              <form action={runArchiving} className="mb-4"><Submit variant="secondary">Archiver maintenant les dossiers inactifs</Submit></form>
              <p className="mb-3 text-xs text-muted">{st?.inactive_years ? `Dossiers sans consultation, hospitalisation, passage, examen ni facture depuis ${st.inactive_years} an(s). Fait aussi chaque matin.` : "Fixez d'abord la durée dans « Protection des données »."}</p>
              <form action={archiveByFile} className="flex flex-col gap-2" data-archiver>
                <Field label="Archiver un dossier (n°)"><Input name="file_number" required /></Field>
                <Field label="Motif"><Input name="note" /></Field>
                <Submit variant="secondary">Archiver ce dossier</Submit>
              </form>
              <form action="/archives/dossiers-patients/export" method="get" className="mt-4 flex flex-col gap-2" data-export>
                <Field label="Copie complète d'un dossier (n°)"><Input name="dossier" required /></Field>
                <Field label="Motif *"><Input name="motif" required placeholder="Demande d'accès du patient, transfert…" /></Field>
                <button className="rounded-lg border border-line px-3 py-2 text-sm font-semibold">Télécharger le dossier (JSON)</button>
              </form>
              <p className="mt-2 text-xs text-muted">Toutes les données du patient, dans un format ouvert ; chaque export est tracé. À remettre de façon sécurisée.</p>
              <p className="mt-2 text-xs text-muted">Un dossier archivé reste consultable ; il est réactivé automatiquement dès que le patient revient (consultation, rendez-vous, urgences, hospitalisation).</p>
            </Card>
          )}
          <Card title="Derniers mouvements">
            <ul className="flex flex-col gap-1 text-xs">{(ev ?? []).map((e) => <li key={e.id}><b>{RECORD_EVENT[e.action]}</b> · {fullName(e.patient as unknown as { first_name: string; last_name: string })} · {dateTimeFr(e.at)}{e.note ? ` · ${e.note}` : ""}</li>)}</ul>
          </Card>
        </div>
      </div>
    </>
  );
}
