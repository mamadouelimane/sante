import Link from "next/link";
import { Badge, Card, Field, Input, LinkButton, Notice, PageHeader, Select, Stat, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, requireRole } from "@/lib/session";
import { createClient, createServiceClient } from "@/lib/supabase/server";
import { dateTimeFr, fullName } from "@/lib/format";
import { ROLE_LABEL } from "@/lib/labels";
import type { Role } from "@/lib/types";
import { answerReport, reviewAccess, savePolicy } from "./actions";

export const metadata = { title: "Sécurité" };
const TABS = [["urgences", "Accès d'urgence"], ["signalements", "Signalements des patients"], ["journal", "Journal des consultations"], ["comptes", "Comptes"], ["politique", "Politique de sécurité"]] as const;
const RES: Record<string, string> = { dossier: "Dossier patient", sejour: "Séjour", ordonnance: "Ordonnance", consultation: "Consultation", bris_de_glace: "Accès d'urgence", apercu: "Aperçu au survol" };

type L = { id: number; at: string; resource: string; emergency: boolean; reason: string | null; reviewed_at: string | null; user: { full_name: string; role: string } | null; patient: { id: string; first_name: string; last_name: string; file_number: string } | null };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "direction"]);
  const sp = await searchParams;
  const vue = TABS.some(([k]) => k === sp.vue) ? sp.vue : "urgences";
  const supabase = await createClient();
  const sel = "id, at, resource, emergency, reason, reviewed_at, user:profiles!access_log_user_fk(full_name, role), patient:patients(id, first_name, last_name, file_number)";
  const since = new Date(Date.now() - 30 * 86_400_000).toISOString();
  const [{ data: pending }, { count: views30 }, { count: urg30 }, { data: profiles }] = await Promise.all([
    supabase.from("access_log").select(sel).eq("emergency", true).is("reviewed_at", null).order("at", { ascending: false }),
    supabase.from("access_log").select("id", { count: "exact", head: true }).gte("at", since),
    supabase.from("access_log").select("id", { count: "exact", head: true }).eq("emergency", true).gte("at", since),
    supabase.from("profiles").select("id, full_name, email, role, active").order("full_name"),
  ]);
  // statut du second facteur de chaque compte (lecture via la clé de service, réservée au serveur)
  const mfa = new Map<string, boolean>();
  if (vue === "comptes") {
    const admin = createServiceClient();
    await Promise.all((profiles ?? []).map(async (p) => {
      const { data } = await admin.auth.admin.mfa.listFactors({ userId: p.id });
      mfa.set(p.id, (data?.factors ?? []).some((f) => f.status === "verified"));
    }));
  }
  const withMfa = [...mfa.values()].filter(Boolean).length;
  let journal: L[] = [];
  if (vue === "journal") {
    let q = supabase.from("access_log").select(sel).order("at", { ascending: false }).limit(200);
    if (sp.patient) q = q.eq("patient_id", sp.patient);
    if (sp.agent) q = q.eq("user_id", sp.agent);
    journal = ((await q).data ?? []) as unknown as L[];
  }
  const admin = can(staff, ["admin"]);
  type Rep = { id: string; status: string; note: string | null; response: string | null; created_at: string; patient: { id: string; first_name: string; last_name: string; file_number: string } | null; access: { at: string; resource: string; user: { full_name: string; role: string } | null } | null };
  const { data: reps } = await supabase.from("patient_access_reports").select("id, status, note, response, created_at, patient:patients(id, first_name, last_name, file_number), access:access_log(at, resource, user:profiles!access_log_user_fk(full_name, role))").order("status").order("created_at", { ascending: false }).limit(100);
  const openReps = ((reps ?? []) as unknown as Rep[]).filter((r) => r.status === "ouvert").length;

  return (
    <>
      <PageHeader title="Sécurité et conformité" subtitle="Traçabilité des accès, double authentification, accès d'urgence (loi 2008-12, recommandations de la CDP)"
        actions={<><LinkButton variant="secondary" href="/protection-donnees">Tableau de bord</LinkButton><LinkButton variant="secondary" href="/securite/habilitations">Revue des habilitations</LinkButton><LinkButton variant="secondary" href="/securite/cles">Clés</LinkButton><LinkButton href="/securite/preuves">Preuves de sécurité</LinkButton><LinkButton variant="secondary" href="/securite/conformite">Protection des données</LinkButton><LinkButton variant="secondary" href="/securite/registre">Registre d&apos;intégrité des dossiers</LinkButton>{admin && <LinkButton prefetch={false} variant="secondary" href="/parametres/export">Exporter toutes les données</LinkButton>}</>} />
      {sp.ok && <Notice tone="ok">Enregistré.</Notice>}
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      <div className="mb-6 grid gap-4 sm:grid-cols-4">
        <Stat label="Accès d'urgence à revoir" value={(pending ?? []).length} hint={openReps ? `${openReps} signalement(s) de patients à traiter` : undefined} />
        <Stat label="Consultations tracées (30 j)" value={views30 ?? 0} />
        <Stat label="Accès d'urgence (30 j)" value={urg30 ?? 0} />
        <Stat label="Double authentification" value={staff.clinic.require_mfa ? "Obligatoire" : "Facultative"} hint={`déconnexion après ${staff.clinic.idle_minutes ?? 15} min d'inactivité`} />
      </div>
      <nav className="mb-6 flex flex-wrap gap-1 border-b border-line">
        {TABS.map(([k, l]) => <Link key={k} href={`/securite?vue=${k}`} className={`-mb-px border-b-2 px-3 py-2 text-sm ${vue === k ? "border-primary font-semibold text-primary" : "border-transparent text-muted"}`}>{l}</Link>)}
      </nav>

      {vue === "urgences" && (<>
        <p className="mb-3 text-sm text-muted">Chaque accès en bris de glace est signalé à l&apos;administration dès qu&apos;il a lieu, et un rappel hebdomadaire liste ceux qui restent à revoir. Pour chacun, vérifiez que le motif correspond à une situation de soin réelle. Un accès non justifié est signalé à la direction.</p>
        <Table head={["Date", "Agent", "Dossier", "Motif", "Revue"]} empty="Aucun accès d'urgence à revoir.">
          {((pending ?? []) as unknown as L[]).map((l) => (
            <tr key={l.id}>
              <Td className="tabular-nums">{dateTimeFr(l.at)}</Td>
              <Td>{l.user?.full_name}<div className="text-xs text-muted">{ROLE_LABEL[l.user?.role as Role]}</div></Td>
              <Td>{l.patient ? <Link prefetch={false} className="text-primary" href={`/patients/${l.patient.id}`}>{fullName(l.patient)}</Link> : "—"}<div className="text-xs text-muted">{l.patient?.file_number}</div></Td>
              <Td className="max-w-md">{l.reason}</Td>
              <Td>{admin && (
                <div className="flex min-w-56 flex-col gap-1.5" data-review={l.id}>
                  <form action={reviewAccess.bind(null, l.id, "justifie")}><Submit variant="secondary" className="w-full px-3 py-1" pendingText="…">Justifié</Submit></form>
                  <form action={reviewAccess.bind(null, l.id, "non_justifie")} className="flex gap-1">
                    <input name="note" required minLength={5} placeholder="Pourquoi non justifié ?" aria-label="Explication" className="min-w-0 flex-1 rounded-md border border-line-strong px-2 py-1 text-xs" />
                    <Submit variant="secondary" className="px-2 py-1 text-danger" pendingText="…">Non justifié</Submit>
                  </form>
                </div>)}</Td>
            </tr>
          ))}
        </Table></>
      )}

      {vue === "signalements" && (
        <Table head={["Signalé le", "Patient", "Accès contesté", "Remarque du patient", "Réponse"]} empty="Aucun signalement.">
          {((reps ?? []) as unknown as Rep[]).map((r) => (
            <tr key={r.id} data-report={r.status}>
              <Td className="tabular-nums">{dateTimeFr(r.created_at)}</Td>
              <Td>{r.patient ? <Link prefetch={false} className="text-primary" href={`/patients/${r.patient.id}`}>{fullName(r.patient)}</Link> : "—"}<div className="text-xs text-muted">{r.patient?.file_number}</div></Td>
              <Td>{r.access?.user?.full_name}<div className="text-xs text-muted">{ROLE_LABEL[r.access?.user?.role as Role]} · {r.access ? dateTimeFr(r.access.at) : ""} · {r.access?.resource}</div>
                {r.patient && r.access?.user && <Link prefetch={false} className="text-xs text-primary" href={`/securite?vue=journal&patient=${r.patient.id}`}>Voir tout le journal du dossier</Link>}</Td>
              <Td className="max-w-xs text-sm">{r.note ?? "—"}</Td>
              <Td className="min-w-64">{r.status === "ouvert" ? (
                <form action={answerReport.bind(null, r.id)} className="flex flex-col gap-2" data-answer>
                  <select name="status" className="rounded-lg border border-line p-1.5 text-sm"><option value="justifie">Accès justifié (soins, gestion)</option><option value="abusif">Accès injustifié : mesures prises</option></select>
                  <textarea name="response" rows={2} required placeholder="Réponse lisible par le patient" className="rounded-lg border border-line p-1.5 text-sm" />
                  <Submit variant="secondary" className="px-3 py-1">Répondre au patient</Submit>
                </form>) : <span className="text-sm"><Badge tone={r.status === "justifie" ? "ok" : "danger"}>{r.status === "justifie" ? "Justifié" : "Injustifié"}</Badge> {r.response}</span>}</Td>
            </tr>))}
        </Table>
      )}

      {vue === "journal" && (
        <>
          <form className="mb-4 flex flex-wrap gap-2">
            <input type="hidden" name="vue" value="journal" />
            <Select name="agent" defaultValue={sp.agent ?? ""} className="w-auto"><option value="">Tous les agents</option>{(profiles ?? []).map((p) => <option key={p.id} value={p.id}>{p.full_name}</option>)}</Select>
            <Submit variant="secondary">Filtrer</Submit>
          </form>
          <Table head={["Date", "Agent", "Patient", "Ressource"]} empty="Aucune consultation tracée.">
            {journal.map((l) => (
              <tr key={l.id} className={l.emergency ? "bg-danger-soft/40" : ""}>
                <Td className="tabular-nums">{dateTimeFr(l.at)}</Td><Td>{l.user?.full_name}</Td>
                <Td>{l.patient ? <Link prefetch={false} className="text-primary" href={`/securite?vue=journal&patient=${l.patient.id}`}>{fullName(l.patient)}</Link> : "—"}</Td>
                <Td>{RES[l.resource] ?? l.resource}{l.emergency && <> <Badge tone="danger">urgence</Badge></>}</Td>
              </tr>
            ))}
          </Table>
        </>
      )}

      {vue === "comptes" && (
        <Table head={["Agent", "Rôle", "Statut", "Double authentification"]}>
          {(profiles ?? []).map((p) => (
            <tr key={p.id} data-user={p.email}>
              <Td>{p.full_name}<div className="text-xs text-muted">{p.email}</div></Td>
              <Td>{ROLE_LABEL[p.role as Role]}</Td>
              <Td>{p.active ? <Badge tone="ok">Actif</Badge> : <Badge>Désactivé</Badge>}</Td>
              <Td>{mfa.get(p.id) ? <Badge tone="ok">Activée</Badge> : <Badge tone="warn">Non activée</Badge>}</Td>
            </tr>
          ))}
        </Table>
      )}
      {vue === "comptes" && <p className="mt-3 text-sm text-muted">{withMfa} compte(s) sur {(profiles ?? []).length} protégés par un second facteur.</p>}

      {vue === "politique" && (
        <Card title="Politique de l'établissement" className="max-w-xl">
          {admin ? (
            <form action={savePolicy} className="flex flex-col gap-4">
              <label className="flex items-start gap-2 text-sm">
                <input type="checkbox" name="require_mfa" value="1" defaultChecked={staff.clinic.require_mfa} className="mt-1 h-4 w-4" />
                <span><b>Double authentification obligatoire</b> pour tout le personnel. Sans second facteur, la base de données refuse l&apos;accès aux dossiers.</span>
              </label>
              <Field label="Déconnexion automatique après (minutes d'inactivité)"><Input name="idle_minutes" type="number" min={5} max={240} defaultValue={staff.clinic.idle_minutes ?? 15} /></Field>
              <Submit>Enregistrer</Submit>
            </form>
          ) : <p className="text-sm text-muted">Seule l&apos;administration peut modifier la politique.</p>}
        </Card>
      )}
    </>
  );
}
