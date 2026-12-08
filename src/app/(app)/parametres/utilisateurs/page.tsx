import Link from "next/link";
import { Badge, Card, Field, Input, Notice, Select, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { ActivationLink } from "@/components/activation-link";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { ROLE_LABEL } from "@/lib/labels";
import { NAV } from "@/lib/nav";
import { ALL_ROLES, type Role } from "@/lib/types";
import { ACTION_LABEL, since } from "@/lib/platform";
import { dateTimeFr } from "@/lib/format";
import { inviteUser, markReviewed, savePolicy } from "./actions";

export const metadata = { title: "Utilisateurs et droits" };

const VUES = [["comptes", "Comptes"], ["inviter", "Inviter une personne"], ["droits", "Rôles et droits"], ["profils", "Profils types"], ["revue", "Revue des accès"], ["securite", "Politique de sécurité"], ["journal", "Journal"]] as const;
const ROLE_DESC: Record<Role, string> = {
  admin: "Paramètres, comptes et sécurité de l'établissement ; accès à tous les modules.", medecin: "Dossier médical, consultations, prescriptions, hospitalisation, bloc.",
  infirmier: "Soins, surveillance, administration des traitements, lits.", accueil: "Accueil, rendez-vous, admissions, identité des patients.",
  labo: "Laboratoire : prélèvements, résultats, validation.", caisse: "Encaissements, factures, tiers payant.", pharmacie: "Pharmacie, stocks, dispensation.",
  direction: "Pilotage : tableaux de bord, rapports, qualité. Pas d'accès au dossier médical.", imagerie: "Imagerie : examens et comptes rendus.",
  technique: "Équipements, maintenance, hygiène.", comptable: "Comptabilité, trésorerie, coûts, recouvrement.", rh: "Personnel, paie, planning, formations.",
  achats: "Commandes, fournisseurs, marchés, inventaires.", qualite: "Événements indésirables, audits, satisfaction.",
  secretariat: "Secrétariat d'un ou plusieurs services : agenda, comptes rendus à mettre en forme et à envoyer, courriers, relances.",
  archives: "Archives de l'établissement : plan de classement, versements, prêts de dossiers, éliminations, archivage électronique.",
  communication: "Communication interne et externe : notes et informations, courrier, réunions, communiqués et publications.",
};
const CAT: Record<string, string> = { direction: "Direction", medical: "Corps médical", soins: "Soins", medico_technique: "Médico-technique", administratif: "Administration", financier: "Finances", technique: "Technique", qualite: "Qualité" };
const OK: Record<string, string> = { droits: "Droits enregistrés.", suspendu: "Compte suspendu : la personne ne peut plus se connecter.", profil: "Profil type appliqué.", mfa: "Double authentification retirée : la personne la réactivera à sa prochaine connexion.", revu: "Accès marqués comme revus.", politique: "Politique de sécurité enregistrée." };

type U = { id: string; full_name: string; email: string | null; phone: string | null; role: Role; extra_roles: Role[]; department: string | null; department_id: string | null; active: boolean;
  suspended_reason: string | null; created_at: string; last_sign_in_at: string | null; mfa: boolean; specialty: string | null; profession: string | null; template_code: string | null;
  head_of: string | null; access_reviewed_at: string | null; license_until: string | null; unit_scope: boolean };
type T = { code: string; label: string; category: string; role: Role; extra_roles: Role[]; head_of_department: boolean; nurse_manager: boolean; unit_scope: boolean; description: string };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const me = await requireRole(["admin"]);
  const sp = await searchParams;
  const vue = VUES.some(([k]) => k === sp.vue) ? sp.vue! : "comptes";
  const supabase = await createClient();
  const requestedPage = Number(sp.page ?? "1");
  const page = Number.isSafeInteger(requestedPage) ? Math.max(1, Math.min(requestedPage, 1000000)) : 1;
  const department = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(sp.service ?? "") ? sp.service : null;
  const pageLink = (number: number) => `?${new URLSearchParams({
    vue: "comptes", page: String(number), q: sp.q ?? "", role: sp.role ?? "", statut: sp.statut ?? "", service: department ?? "",
  })}`;
  const [{ data: directory, error: directoryError }, { data: tpl }, { data: deps }, { data: review }, { data: clinic }, { data: journal }] = await Promise.all([
    vue === "comptes" || vue === "profils" ? supabase.rpc("clinic_user_directory", { p_search: sp.q ?? "", p_role: sp.role ?? "", p_status: sp.statut ?? "", p_department: department, p_page: page }) : Promise.resolve({ data: null, error: null }), supabase.from("staff_templates").select("*").order("sort"),
    supabase.from("departments").select("id, name, pole").eq("active", true).order("name"),
    vue === "revue" ? supabase.rpc("access_review") : Promise.resolve({ data: [] }),
    supabase.from("clinics").select("mfa_roles, require_mfa, idle_minutes, is_demo").eq("id", me.clinic_id).maybeSingle(),
    vue === "journal" ? supabase.from("admin_actions").select("id, at, actor_email, action, target_label, details").order("at", { ascending: false }).limit(200) : Promise.resolve({ data: [] }),
  ]);
  const TP = (tpl ?? []) as T[];
  const tplLabel = new Map(TP.map((t) => [t.code, t.label]));
  const filt = (directory?.rows ?? []) as U[];
  const pages = Math.max(1, Math.ceil((directory?.total ?? 0) / 50));
  const DepSelect = ({ name = "department_id", value }: { name?: string; value?: string | null }) => (
    <Select name={name} defaultValue={value ?? ""}><option value="">— Service —</option>{(deps ?? []).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</Select>);
  const TplSelect = ({ value }: { value?: string | null }) => (
    <Select name="template" defaultValue={value ?? ""} required><option value="">— Profil type —</option>
      {Object.entries(CAT).map(([c, l]) => <optgroup key={c} label={l}>{TP.filter((t) => t.category === c).map((t) => <option key={t.code} value={t.code}>{t.label}</option>)}</optgroup>)}</Select>);
  const mfaRoles = (clinic?.mfa_roles ?? []) as Role[];

  return (
    <div>
      <nav className="mb-5 flex flex-wrap gap-2" data-user-tabs>
        {VUES.map(([k, l]) => <Link key={k} href={`?vue=${k}`} className={`rounded-full px-3 py-1.5 text-sm ${vue === k ? "bg-primary font-semibold text-white" : "border border-line bg-surface text-muted hover:text-ink"}`}>{l}</Link>)}
      </nav>
      {sp.lien && <ActivationLink link={sp.lien} who={sp.pour ?? "ce compte"} />}
      {sp.ok && OK[sp.ok] && <Notice tone="ok">{OK[sp.ok]}</Notice>}
      {directoryError && <Notice tone="danger">Impossible de charger l’annuaire.</Notice>}
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}

      {vue === "comptes" && (
        <>
          <div className="mb-4 grid gap-3 sm:grid-cols-4">
            <Card><div className="text-2xl font-bold">{directory?.active ?? "—"}</div><div className="text-xs text-muted">comptes actifs</div></Card>
            <Card><div className="text-2xl font-bold">{directory?.suspended ?? "—"}</div><div className="text-xs text-muted">suspendus</div></Card>
            <Card><div className="text-2xl font-bold">{directory?.mfa ?? "—"}</div><div className="text-xs text-muted">avec double authentification</div></Card>
            <Card><div className="text-2xl font-bold">{directory?.extra ?? "—"}</div><div className="text-xs text-muted">avec des rôles complémentaires</div></Card>
          </div>
          <form className="mb-4 flex flex-wrap items-end gap-3">
            <input type="hidden" name="vue" value="comptes" />
            <Field label="Rechercher"><Input name="q" defaultValue={sp.q ?? ""} maxLength={100} placeholder="Nom, e-mail ou téléphone" /></Field>
            <Field label="Service"><DepSelect name="service" value={department} /></Field>
            <label className="flex flex-col gap-1 text-sm font-medium">Rôle<Select name="role" defaultValue={sp.role ?? ""}><option value="">Tous</option>{ALL_ROLES.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}</Select></label>
            <label className="flex flex-col gap-1 text-sm font-medium">Statut<Select name="statut" defaultValue={sp.statut ?? ""}><option value="">Tous</option><option value="actifs">Actifs</option><option value="suspendus">Suspendus</option><option value="sans2fa">Sans double authentification</option></Select></label>
            <button className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-white">Filtrer</button>
            <Link href="/parametres/personnel" className="ml-auto text-sm text-primary">Registre des professionnels et unités →</Link>
          </form>
          <Table head={["Personne", "Rôle et droits", "Service", "Dernière connexion", "Sécurité", "Gérer"]} empty="Aucun compte.">
            {filt.map((u) => (
              <tr key={u.id} className={u.active ? "" : "opacity-60"} data-account={u.email}>
                <Td><div className="font-medium">{u.full_name}{u.id === me.id && <span className="text-muted"> (vous)</span>}</div><div className="text-xs text-muted">{u.email}</div>
                  {u.template_code && <div className="text-xs text-primary">{tplLabel.get(u.template_code)}</div>}{u.specialty && <div className="text-xs text-muted">{u.specialty}</div>}</Td>
                <Td><Badge tone={u.role === "admin" ? "primary" : "neutral"}>{ROLE_LABEL[u.role]}</Badge>
                  {u.extra_roles.length > 0 && <div className="mt-1 text-xs" data-extra>+ {u.extra_roles.map((r) => ROLE_LABEL[r]).join(", ")}</div>}</Td>
                <Td className="text-sm">{u.department ?? "—"}{u.head_of && <div className="text-xs font-semibold text-primary">Responsable : {u.head_of}</div>}{u.unit_scope && <div className="text-xs text-warn">Accès limité à ses unités</div>}</Td>
                <Td className="text-sm">{since(u.last_sign_in_at)}</Td>
                <Td>{u.mfa ? <Badge tone="ok">2 facteurs</Badge> : <Badge tone={!clinic?.is_demo && (mfaRoles.includes(u.role) || u.extra_roles.some((r) => mfaRoles.includes(r))) ? "danger" : "warn"}>1 facteur</Badge>}
                  {!u.active && <div className="mt-1 max-w-[12rem] text-xs text-danger">Suspendu : {u.suspended_reason}</div>}</Td>
                <Td><Link href={`/parametres/utilisateurs/${u.id}`} className="text-sm font-semibold text-primary" data-manage>Gérer</Link></Td>
              </tr>
            ))}
          </Table>
          {directory && <nav aria-label="Pages de l’annuaire" className="mt-4 flex items-center gap-4 text-sm">
            <span>{directory.total} compte(s) · Page {page} sur {pages}</span>
            {page > 1 && <Link href={pageLink(Math.min(page - 1, pages))} className="text-primary">Précédente</Link>}
            {page < pages && <Link href={pageLink(page + 1)} className="text-primary">Suivante</Link>}
          </nav>}
        </>
      )}

      {vue === "inviter" && (
        <div className="grid gap-6 lg:grid-cols-3">
          <Card title="Inviter une personne" className="lg:col-span-1">
            <form action={inviteUser} className="flex flex-col gap-3" data-invite-form>
              <Field label="Profil type"><TplSelect /></Field>
              <Field label="Nom complet"><Input name="full_name" required placeholder="Dr Aïssatou Ndiaye" /></Field>
              <Field label="Adresse e-mail (identifiant)"><Input name="email" type="email" required /></Field>
              <Field label="Service" hint="Obligatoire pour un chef de service ou un major"><DepSelect /></Field>
              <Field label="Spécialité"><Input name="specialty" placeholder="Cardiologie" /></Field>
              <Field label="Téléphone"><Input name="phone" type="tel" /></Field>
              <Submit>Créer le compte et le lien d&apos;activation</Submit>
            </form>
          </Card>
          <Card title="Comment se passe l'invitation" className="lg:col-span-2">
            <ol className="list-decimal space-y-2 pl-5 text-sm">
              <li>Le compte est créé avec les droits du profil type choisi ; vous pourrez les ajuster ensuite personne par personne.</li>
              <li>Un lien personnel, valable 72 heures et à usage unique, s&apos;affiche : transmettez-le par WhatsApp, SMS ou e-mail.</li>
              <li>La personne choisit elle-même son mot de passe : ni vous ni personne d&apos;autre ne le connaît.</li>
              <li>Si sa fonction l&apos;exige (voir « Politique de sécurité »), elle active la double authentification à sa première connexion.</li>
              <li>Chaque étape est inscrite au journal d&apos;administration.</li>
            </ol>
          </Card>
        </div>
      )}

      {vue === "droits" && (
        <>
          <Card title="Ce que chaque rôle permet" className="mb-6">
            <div className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">{ALL_ROLES.map((r) => <div key={r}><b>{ROLE_LABEL[r]}</b> : <span className="text-muted">{ROLE_DESC[r]}</span></div>)}</div>
            <p className="mt-3 text-xs text-muted">Un rôle complémentaire donne exactement les droits du rôle correspondant, en plus du rôle principal (ex. un médecin avec « Direction » accède aussi au pilotage). Les règles d&apos;accès aux données sont appliquées par la base elle-même, pas seulement par les menus.</p>
          </Card>
          <Card title="Matrice des accès aux modules">
            <div className="overflow-x-auto">
              <table className="w-full text-xs" data-matrix>
                <thead><tr className="border-b border-line"><th className="sticky left-0 bg-surface py-2 pr-3 text-left font-semibold">Module</th>{ALL_ROLES.map((r) => <th key={r} className="px-1 font-semibold [writing-mode:vertical-rl]">{ROLE_LABEL[r]}</th>)}</tr></thead>
                <tbody className="divide-y divide-line">
                  {NAV.map((n) => (
                    <tr key={n.href}><td className="sticky left-0 bg-surface py-1 pr-3">{n.label}</td>
                      {ALL_ROLES.map((r) => <td key={r} className="text-center">{n.roles.includes(r) ? <span className="text-ok" aria-label="accès">●</span> : <span className="text-line">·</span>}</td>)}</tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </>
      )}

      {vue === "profils" && (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3" data-templates>
          {TP.map((t) => (
            <Card key={t.code} title={t.label}>
              <div className="mb-2 text-xs text-muted">{CAT[t.category]}</div>
              <p className="text-sm">{t.description}</p>
              <div className="mt-3 flex flex-wrap gap-1"><Badge tone="primary">{ROLE_LABEL[t.role]}</Badge>{t.extra_roles.map((r) => <Badge key={r}>+ {ROLE_LABEL[r]}</Badge>)}
                {t.head_of_department && <Badge tone="ok">Chef de service</Badge>}{t.nurse_manager && <Badge tone="ok">Major</Badge>}{t.unit_scope && <Badge tone="warn">Limité à ses unités</Badge>}</div>
              <div className="mt-2 text-xs text-muted">{directory?.templates?.[t.code] ?? 0} compte(s)</div>
            </Card>
          ))}
        </div>
      )}

      {vue === "revue" && (
        <Card title="Revue des accès" actions={<span className="text-xs text-muted">À faire au moins tous les 6 mois</span>}>
          <Table head={["Personne", "Rôle", "Point à vérifier", "Dernière connexion", ""]} empty="Rien à signaler.">
            {((review ?? []) as { id: string; full_name: string; email: string; role: Role; extra_roles: Role[]; motif: string; gravite: number; last_sign_in_at: string | null }[]).map((r, i) => (
              <tr key={r.id + i} data-review={r.motif}>
                <Td><div className="font-medium">{r.full_name}</div><div className="text-xs text-muted">{r.email}</div></Td>
                <Td className="text-sm">{ROLE_LABEL[r.role]}{r.extra_roles.length ? ` + ${r.extra_roles.map((x) => ROLE_LABEL[x]).join(", ")}` : ""}</Td>
                <Td><Badge tone={r.gravite >= 3 ? "danger" : r.gravite === 2 ? "warn" : "neutral"}>{r.motif}</Badge></Td>
                <Td className="text-sm">{since(r.last_sign_in_at)}</Td>
                <Td>{r.motif.startsWith("Accès non revus") && <form action={markReviewed}><input type="hidden" name="id" value={r.id} /><Submit variant="ghost" className="py-1">Droits vérifiés</Submit></form>}</Td>
              </tr>
            ))}
          </Table>
        </Card>
      )}

      {vue === "securite" && (
        <Card title="Politique de sécurité de l'établissement">
          {clinic?.is_demo && <Notice tone="warn">Établissement de démonstration : la double authentification n&apos;y est jamais imposée, pour que les comptes de présentation restent utilisables.</Notice>}
          <form action={savePolicy} className="flex flex-col gap-4" data-policy-form>
            <fieldset><legend className="mb-2 text-sm font-semibold">Double authentification obligatoire pour ces rôles</legend>
              <div className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">{ALL_ROLES.map((r) => <label key={r} className="flex items-center gap-2"><input type="checkbox" name="mfa_roles" value={r} defaultChecked={mfaRoles.includes(r)} />{ROLE_LABEL[r]}</label>)}</div>
              <p className="mt-1 text-xs text-muted">Recommandée pour les administrateurs et la direction.</p></fieldset>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="require_all" value="1" defaultChecked={clinic?.require_mfa ?? false} />L&apos;exiger pour tout le personnel</label>
            <Field label="Déconnexion après inactivité (minutes)"><Input name="idle" type="number" min={5} max={240} defaultValue={clinic?.idle_minutes ?? 15} className="w-32" /></Field>
            <p className="text-xs text-muted">Déjà en place : mot de passe de 10 caractères avec lettres et chiffres, blocage après 5 échecs en 15 minutes, appareils autorisés (<Link className="text-primary" href="/parametres/appareils">réglage</Link>), journal des accès aux dossiers (<Link className="text-primary" href="/securite">sécurité</Link>).</p>
            <Submit className="w-fit">Enregistrer la politique</Submit>
          </form>
        </Card>
      )}

      {vue === "journal" && (
        <Table head={["Date", "Par", "Action", "Cible"]} empty="Aucune action enregistrée.">
          {((journal ?? []) as { id: number; at: string; actor_email: string | null; action: string; target_label: string | null }[]).map((a) => (
            <tr key={a.id} data-journal={a.action}><Td className="whitespace-nowrap text-sm">{dateTimeFr(a.at)}</Td><Td className="text-sm">{a.actor_email ?? "système"}</Td>
              <Td><Badge>{ACTION_LABEL[a.action] ?? a.action}</Badge></Td><Td className="text-sm">{a.target_label}</Td></tr>
          ))}
        </Table>
      )}
    </div>
  );
}
