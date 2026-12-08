import Link from "next/link";
import { Badge, Card, Field, Input, Notice, Select } from "@/components/ui";
import { Submit } from "@/components/submit";
import { ActivationLink } from "@/components/activation-link";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { ROLE_LABEL } from "@/lib/labels";
import { NAV } from "@/lib/nav";
import { ALL_ROLES, type Role } from "@/lib/types";
import { ACTION_LABEL, since } from "@/lib/platform";
import { dateFr, dateTimeFr } from "@/lib/format";
import { applyTemplate, removeMfa, reissueAccess, saveAccess, saveSecretariatScopes } from "../actions";

export const metadata = { title: "Compte" };
const OK: Record<string, string> = { droits: "Droits enregistrés.", suspendu: "Compte suspendu : la personne ne peut plus se connecter.", profil: "Profil type appliqué.", mfa: "Double authentification retirée : la personne la réactivera à sa prochaine connexion.", secretariat: "Services du secrétariat enregistrés." };
const CAT: Record<string, string> = { direction: "Direction", medical: "Corps médical", soins: "Soins", medico_technique: "Médico-technique", administratif: "Administration", financier: "Finances", technique: "Technique", qualite: "Qualité" };

type U = { id: string; full_name: string; email: string | null; phone: string | null; role: Role; extra_roles: Role[]; department: string | null; department_id: string | null; active: boolean;
  suspended_reason: string | null; created_at: string; last_sign_in_at: string | null; mfa: boolean; specialty: string | null; template_code: string | null; head_of: string | null;
  access_reviewed_at: string | null; license_until: string | null; unit_scope: boolean };

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  const me = await requireRole(["admin"]);
  const { id } = await params;
  const sp = await searchParams;
  const supabase = await createClient();
  const [{ data: users }, { data: tpl }, { data: deps }, { data: log }, { data: clinic }] = await Promise.all([
    supabase.rpc("clinic_users").eq("id", id).maybeSingle(), supabase.from("staff_templates").select("code, label, category").order("sort"),
    supabase.from("departments").select("id, name").eq("active", true).order("name"),
    supabase.from("admin_actions").select("id, at, actor_email, action, details").eq("target_id", id).order("at", { ascending: false }).limit(30),
    supabase.from("clinics").select("mfa_roles, require_mfa, is_demo").eq("id", me.clinic_id).maybeSingle(),
  ]);
  const u = users as U | null;
  const isSec = !!u && (u.role === "secretariat" || u.extra_roles.includes("secretariat"));
  const { data: scopes } = isSec ? await supabase.from("secretariat_scopes").select("department_id, valid_until").eq("profile_id", id) : { data: [] };
  const scoped = new Map((scopes ?? []).map((x) => [x.department_id, x.valid_until]));
  if (!u) return <Notice tone="danger">Compte introuvable dans votre établissement.</Notice>;
  const all = [u.role, ...u.extra_roles];
  const modules = NAV.filter((n) => n.roles.some((r) => all.includes(r)));
  const mfaRequired = !clinic?.is_demo && (clinic?.require_mfa || all.some((r) => (clinic?.mfa_roles ?? []).includes(r)));
  return (
    <div data-person={u.email}>
      <Link href="/parametres/utilisateurs" className="mb-4 inline-block text-sm text-primary">← Tous les comptes</Link>
      {sp.lien && <ActivationLink link={sp.lien} who={sp.pour ?? u.full_name} />}
      {sp.ok && OK[sp.ok] && <Notice tone="ok">{OK[sp.ok]}</Notice>}
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold">{u.full_name}{u.id === me.id && <span className="text-base font-normal text-muted"> (vous)</span>}</h2>
          <div className="text-sm text-muted">{u.email}{u.phone ? ` · ${u.phone}` : ""}{u.specialty ? ` · ${u.specialty}` : ""}</div>
          <div className="mt-2 flex flex-wrap gap-1"><Badge tone={u.role === "admin" ? "primary" : "neutral"}>{ROLE_LABEL[u.role]}</Badge>{u.extra_roles.map((r) => <Badge key={r}>+ {ROLE_LABEL[r]}</Badge>)}
            {u.active ? <Badge tone="ok">Actif</Badge> : <Badge tone="danger">Suspendu</Badge>}{u.mfa ? <Badge tone="ok">Double authentification</Badge> : <Badge tone={mfaRequired ? "danger" : "warn"}>Mot de passe seul{mfaRequired ? " (non conforme)" : ""}</Badge>}</div>
        </div>
        <dl className="grid grid-cols-2 gap-x-6 gap-y-1 text-sm">
          <dt className="text-muted">Service</dt><dd>{u.department ?? "—"}</dd>
          <dt className="text-muted">Responsabilité</dt><dd>{u.head_of ?? "—"}</dd>
          <dt className="text-muted">Dernière connexion</dt><dd>{since(u.last_sign_in_at)}</dd>
          <dt className="text-muted">Compte créé</dt><dd>{dateFr(u.created_at)}</dd>
          <dt className="text-muted">Accès revus</dt><dd>{u.access_reviewed_at ? dateFr(u.access_reviewed_at) : "jamais"}</dd>
          <dt className="text-muted">Autorisation d&apos;exercer</dt><dd className={u.license_until && u.license_until < new Date().toISOString().slice(0, 10) ? "font-semibold text-danger" : ""}>{u.license_until ? `jusqu'au ${dateFr(u.license_until)}` : "—"}</dd>
        </dl>
      </div>
      {!u.active && <Notice tone="danger">Suspendu : {u.suspended_reason}</Notice>}
      <div className="grid gap-6 lg:grid-cols-3">
        <Card title="Rôles et droits" className="lg:col-span-2">
          <form action={saveAccess} className="flex flex-col gap-4" data-access-form>
            <input type="hidden" name="id" value={u.id} />
            <Field label="Rôle principal"><Select name="role" defaultValue={u.role}>{ALL_ROLES.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}</Select></Field>
            <fieldset><legend className="mb-2 text-sm font-semibold">Rôles complémentaires</legend>
              <div className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-3">{ALL_ROLES.map((r) => <label key={r} className="flex items-center gap-2"><input type="checkbox" name="extra_roles" value={r} defaultChecked={u.extra_roles.includes(r)} />{ROLE_LABEL[r]}</label>)}</div>
              <p className="mt-1 text-xs text-muted">Un rôle complémentaire ajoute tous les droits de ce rôle. Le rôle principal coché ici est ignoré.</p></fieldset>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="État du compte"><Select name="active" defaultValue={u.active ? "1" : "0"}><option value="1">Actif</option><option value="0">Suspendu</option></Select></Field>
              <Field label="Motif de la suspension" hint="Obligatoire pour suspendre"><Input name="reason" defaultValue={u.suspended_reason ?? ""} /></Field>
            </div>
            <Submit className="w-fit">Enregistrer les droits</Submit>
          </form>
        </Card>
        <div className="flex flex-col gap-6">
          <Card title="Appliquer un profil type">
            <form action={applyTemplate} className="flex flex-col gap-3" data-template-form>
              <input type="hidden" name="id" value={u.id} />
              <Select name="template" defaultValue={u.template_code ?? ""} required><option value="">— Profil type —</option>
                {Object.entries(CAT).map(([c, l]) => <optgroup key={c} label={l}>{((tpl ?? []) as { code: string; label: string; category: string }[]).filter((t) => t.category === c).map((t) => <option key={t.code} value={t.code}>{t.label}</option>)}</optgroup>)}</Select>
              <Select name="department_id" defaultValue={u.department_id ?? ""}><option value="">— Service —</option>{(deps ?? []).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</Select>
              <Submit variant="secondary">Appliquer</Submit>
            </form>
          </Card>
          {isSec && (
            <Card title="Services du secrétariat">
              <form action={saveSecretariatScopes} className="flex flex-col gap-3" data-scope-form>
                <input type="hidden" name="id" value={u.id} />
                <p className="text-xs text-muted">Le service de rattachement est toujours inclus. Cochez les autres services dont cette personne tient le secrétariat. Une échéance vide donne une délégation sans date de fin.</p>
                <div className="flex flex-col gap-2 text-sm">
                  {(deps ?? []).map((d) => <div key={d.id} className="grid grid-cols-2 items-center gap-2">
                    <label className="flex items-center gap-2">
                      <input type="checkbox" name="dept" value={d.id} defaultChecked={scoped.has(d.id) || d.id === u.department_id} disabled={d.id === u.department_id} />
                      {d.name}
                    </label>
                    {d.id !== u.department_id && <Input type="date" aria-label={`Fin de délégation pour ${d.name}`} name={`until_${d.id}`} defaultValue={scoped.get(d.id) ?? ""} />}
                  </div>)}
                </div>
                <Submit variant="secondary">Enregistrer les services</Submit>
              </form>
            </Card>)}
          <Card title="Accès au compte">
            {u.id === me.id ? <p className="text-sm text-muted">Pour votre propre compte : <Link className="text-primary" href="/compte/securite">sécurité du compte</Link>.</p> : (
              <div className="flex flex-col gap-3">
                <form action={reissueAccess}><input type="hidden" name="id" value={u.id} /><Submit variant="secondary" className="w-full" data-reissue>Nouveau lien d&apos;accès (mot de passe oublié)</Submit></form>
                <p className="text-xs text-muted">L&apos;ancien mot de passe cesse aussitôt de fonctionner ; la personne en choisit un nouveau avec le lien.</p>
                {u.mfa && (
                  <form action={removeMfa} className="flex flex-col gap-2"><input type="hidden" name="id" value={u.id} />
                    <Input name="reason" required placeholder="Motif (ex. téléphone perdu)" /><Submit variant="ghost">Retirer la double authentification</Submit></form>)}
              </div>
            )}
          </Card>
        </div>
      </div>
      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card title={`Modules accessibles (${modules.length})`}>
          <div className="flex flex-wrap gap-1.5" data-modules>{modules.map((n) => <span key={n.href} className="rounded-full border border-line px-2.5 py-1 text-xs">{n.label}</span>)}</div>
        </Card>
        <Card title="Historique d'administration de ce compte">
          <ul className="space-y-2 text-sm">
            {(log ?? []).length === 0 && <li className="text-muted">Aucune action enregistrée.</li>}
            {(log ?? []).map((a) => <li key={a.id}><span className="font-medium">{ACTION_LABEL[a.action] ?? a.action}</span><div className="text-xs text-muted">{dateTimeFr(a.at)} · {a.actor_email ?? "système"}{(a.details as { motif?: string })?.motif ? ` · ${(a.details as { motif?: string }).motif}` : ""}</div></li>)}
          </ul>
        </Card>
      </div>
    </div>
  );
}
