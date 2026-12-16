import Link from "next/link";
import { Badge, Card, Field, Input, Notice, PageHeader } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, dateTimeFr } from "@/lib/format";
import { rule321, type BackupStatus } from "@/lib/data-protection";
import { saveProtectionSettings } from "./actions";

export const metadata = { title: "Protection des données" };
export const dynamic = "force-dynamic";
type Light = "ok" | "warn" | "danger";
const LIGHT: Record<Light, string> = { ok: "Conforme", warn: "À surveiller", danger: "À traiter" };
const ago = (d: string | null | undefined) => (d ? Math.floor((Date.now() - +new Date(d)) / 864e5) : null);

/** Tableau de bord d'ensemble : archivage, sauvegardes, accès, clés, conformité, intégrité. */
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "direction", "archives"]);
  const sp = await searchParams;
  const admin = can(staff, ["admin"]);
  const supabase = await createClient();
  const today = new Date().toISOString().slice(0, 10);
  const { data: drill } = await supabase.from("security_recovery_exercises").select("exercised_on, outcome").order("exercised_on", { ascending: false }).limit(1).maybeSingle();
  const [{ data: st }, { data: bk }, { count: archived }, { count: dueRet }, { count: holds }, { data: rv }, { data: keys }, { count: openReq }, { count: openBreach }, { count: noReview }, { count: ledgerAlerts }] = await Promise.all([
    supabase.from("data_protection_settings").select("*").maybeSingle(),
    supabase.rpc("backup_status"),
    supabase.from("patient_record_archives").select("patient_id", { count: "exact", head: true }).eq("status", "archive"),
    supabase.from("patient_record_archives").select("patient_id", { count: "exact", head: true }).eq("status", "archive").eq("legal_hold", false).lte("retention_until", today),
    supabase.from("patient_record_archives").select("patient_id", { count: "exact", head: true }).eq("legal_hold", true),
    supabase.from("access_reviews").select("id, opened_at, closed_at").order("opened_at", { ascending: false }).limit(1),
    supabase.from("security_keys").select("name, rotated_on, rotation_months").eq("active", true),
    supabase.from("rights_requests").select("id", { count: "exact", head: true }).in("status", ["recue", "en_cours"]),
    supabase.from("data_breaches").select("id", { count: "exact", head: true }).is("closed_at", null),
    supabase.from("profiles").select("id", { count: "exact", head: true }).eq("active", true).or(`access_reviewed_at.is.null,access_reviewed_at.lt.${new Date(Date.now() - 6 * 30.4 * 864e5).toISOString()}`),
    supabase.from("notifications").select("id", { count: "exact", head: true }).ilike("title", "%intégrité%").is("acknowledged_at", null),
  ]);
  const b = bk as BackupStatus | null;
  const maxAge = st?.backup_max_age_hours ?? null;
  const lastReview = (rv ?? [])[0];
  const reviewDue = st?.review_months ? !lastReview || (ago(lastReview.closed_at ?? lastReview.opened_at) ?? 999) > st.review_months * 30.4 : false;
  const keysDue = (keys ?? []).filter((k) => k.rotation_months && k.rotated_on && (ago(k.rotated_on) ?? 0) > k.rotation_months * 30.4);
  const sections: { title: string; href: string; light: Light; lines: string[] }[] = [
    { title: "Sauvegardes", href: "/parametres/sauvegardes/copies",
      light: !b?.last_at || (maxAge != null && (b.age_hours ?? 1e9) > maxAge) ? "danger" : !rule321(b) || !b.last_test ? "warn" : "ok",
      lines: [b?.last_at ? `Dernière sauvegarde : ${dateTimeFr(b.last_at)} (il y a ${b.age_hours} h)` : "Aucune sauvegarde enregistrée",
        `Copies de la dernière : ${b?.copies ?? 0} sur ${b?.media ?? 0} support(s), ${b?.offsite ?? 0} hors site, ${b?.offline ?? 0} hors ligne — règle 3-2-1 ${rule321(b) ? "respectée" : "non respectée"}`,
        b?.last_test ? `Dernier test de restauration réussi : ${dateFr(b.last_test)}` : "Aucun test de restauration réussi",
        drill ? `Dernier exercice de reprise : ${dateFr(drill.exercised_on)} (${({ reussi: "réussi", partiel: "partiel", echec: "échec" } as Record<string, string>)[drill.outcome] ?? drill.outcome})` : "Aucun exercice de reprise consigné (Sécurité › Preuves)"] },
    { title: "Archivage des dossiers patients", href: "/archives/dossiers-patients",
      light: (dueRet ?? 0) > 0 || !st?.inactive_years ? "warn" : "ok",
      lines: [`${archived ?? 0} dossier(s) archivé(s) · ${holds ?? 0} sous gel`, `${dueRet ?? 0} dossier(s) au terme de conservation, à décider`,
        st?.inactive_years ? `Archivage après ${st.inactive_years} an(s) sans activité ; conservation ${st.record_retention_years ?? "—"} an(s) après la dernière activité` : "Durées non fixées par l'établissement"] },
    { title: "Accès et habilitations", href: "/securite/habilitations",
      light: reviewDue ? "danger" : (noReview ?? 0) > 0 ? "warn" : "ok",
      lines: [lastReview ? `Dernière revue ouverte le ${dateFr(lastReview.opened_at)}${lastReview.closed_at ? `, close le ${dateFr(lastReview.closed_at)}` : " (en cours)"}` : "Aucune revue des habilitations",
        `${noReview ?? 0} compte(s) actif(s) non revu(s) depuis 6 mois`, st?.review_months ? `Revue prévue tous les ${st.review_months} mois` : "Rythme de revue non fixé"] },
    { title: "Clés de chiffrement", href: "/securite/cles",
      light: (keys ?? []).length === 0 ? "warn" : keysDue.length ? "danger" : "ok",
      lines: [`${(keys ?? []).length} clé(s) au registre (emplacement et détenteurs, jamais la valeur)`, keysDue.length ? `Renouvellement dépassé : ${keysDue.map((k) => k.name).join(", ")}` : "Aucun renouvellement en retard"] },
    { title: "Droits des personnes et violations", href: "/securite/conformite",
      light: (openBreach ?? 0) > 0 ? "danger" : (openReq ?? 0) > 0 ? "warn" : "ok",
      lines: [`${openReq ?? 0} demande(s) de patients en cours (accès, rectification…)`, `${openBreach ?? 0} violation(s) de données ouverte(s)`] },
    { title: "Intégrité des dossiers", href: "/securite/registre",
      light: (ledgerAlerts ?? 0) > 0 ? "danger" : "ok",
      lines: [(ledgerAlerts ?? 0) > 0 ? `${ledgerAlerts} alerte(s) d'intégrité à examiner` : "Aucune alerte d'intégrité en attente", "Documents signés scellés chaque jour"] },
  ];
  const score = sections.filter((s) => s.light === "ok").length;
  return (
    <>
      <PageHeader title="Protection des données" subtitle="Archivage, sauvegardes, accès, clés, droits des personnes et intégrité : l'état de chaque protection, en un coup d'œil" />
      {sp.ok === "reglages" && <Notice tone="ok">Règles enregistrées.</Notice>}
      {sp.erreur && <Notice tone="danger"><span data-erreur>{sp.erreur}</span></Notice>}
      <p className="mb-4 text-sm" data-score={score}><b>{score} protection(s) sur {sections.length}</b> conformes.</p>
      <div className="mb-6 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {sections.map((s) => (
          <Link key={s.title} href={s.href} className="rounded-[var(--radius-card)] border border-line bg-surface p-4 text-sm hover:border-primary" data-protection={s.title} data-feu={s.light}>
            <div className="mb-2 flex items-center justify-between gap-2"><b>{s.title}</b><Badge tone={s.light}>{LIGHT[s.light]}</Badge></div>
            <ul className="flex flex-col gap-1 text-muted">{s.lines.map((l) => <li key={l}>{l}</li>)}</ul>
          </Link>
        ))}
      </div>
      <Card title="Règles de l'établissement">
        <p className="mb-3 text-sm text-muted">Aucune durée n&apos;est imposée par l&apos;application : fixez-les selon la réglementation applicable et la politique de l&apos;établissement. Une case vide désactive la règle.</p>
        {admin ? (
          <form action={saveProtectionSettings} className="grid gap-3 sm:grid-cols-3" data-reglages>
            <Field label="Archiver un dossier après (années sans activité)"><Input name="inactive_years" type="number" min={1} max={50} defaultValue={st?.inactive_years ?? ""} /></Field>
            <Field label="Conserver le dossier (années après la dernière activité)"><Input name="record_retention_years" type="number" min={1} max={100} defaultValue={st?.record_retention_years ?? ""} /></Field>
            <Field label="Alerte si aucune sauvegarde depuis (heures)"><Input name="backup_max_age_hours" type="number" min={1} max={720} defaultValue={st?.backup_max_age_hours ?? ""} /></Field>
            <Field label="Compte inactif au-delà de (jours)"><Input name="account_inactive_days" type="number" min={7} max={730} defaultValue={st?.account_inactive_days ?? ""} /></Field>
            <Field label="Revue des habilitations tous les (mois)"><Input name="review_months" type="number" min={1} max={24} defaultValue={st?.review_months ?? ""} /></Field>
            <div className="self-end"><Submit>Enregistrer</Submit></div>
          </form>
        ) : <p className="text-sm">Archivage après {st?.inactive_years ?? "—"} an(s) · conservation {st?.record_retention_years ?? "—"} an(s) · alerte sauvegarde {st?.backup_max_age_hours ?? "—"} h · compte inactif {st?.account_inactive_days ?? "—"} j · revue tous les {st?.review_months ?? "—"} mois.</p>}
        <p className="mt-3 text-xs text-muted">Chaque matin, la tâche planifiée archive les dossiers inactifs et alerte l&apos;administrateur si la dernière sauvegarde est trop ancienne. Aucune donnée n&apos;est jamais effacée automatiquement.</p>
      </Card>
    </>
  );
}
