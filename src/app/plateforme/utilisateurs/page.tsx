import { Badge, Input, Notice, PageHeader, Select, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { ActivationLink } from "@/components/activation-link";
import { createClient } from "@/lib/supabase/server";
import { ROLE_LABEL } from "@/lib/labels";
import type { Role } from "@/lib/types";
import { since } from "@/lib/platform";
import { reissueUserAccess, resetUserMfa, setUserActive } from "../actions";

export const metadata = { title: "Utilisateurs" };
type U = { id: string; full_name: string; email: string | null; role: Role; extra_roles: Role[]; clinic_id: string; clinic: string; active: boolean; suspended_reason: string | null;
  created_at: string; last_sign_in_at: string | null; mfa: boolean; operator: boolean };
const OK: Record<string, string> = { suspendu: "Compte suspendu : connexion et renouvellement de session bloqués.", reactive: "Compte réactivé.", mfa: "Double authentification retirée : la personne devra la réactiver à sa prochaine connexion." };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const sp = await searchParams;
  const supabase = await createClient();
  const [{ data, error }, { data: clinics }] = await Promise.all([
    supabase.rpc("platform_users", { p_search: sp.q || null, p_clinic: sp.etablissement || null }),
    supabase.rpc("platform_clinics"),
  ]);
  const list = (data ?? []) as U[];
  const hidden = (<><input type="hidden" name="q" value={sp.q ?? ""} /></>);
  return (
    <>
      <PageHeader title="Utilisateurs de tous les établissements" subtitle="Recherche, suspension, réémission d'un lien d'accès, retrait de la double authentification (téléphone perdu)" />
      {sp.lien && <ActivationLink link={sp.lien} who={sp.pour ?? "ce compte"} />}
      {sp.ok && OK[sp.ok] && <Notice tone="ok">{OK[sp.ok]}</Notice>}
      {(sp.erreur || error) && <Notice tone="danger">{sp.erreur ?? error?.message}</Notice>}
      <form className="mb-4 flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1 text-sm font-medium">Nom ou e-mail<Input name="q" defaultValue={sp.q ?? ""} placeholder="ex. Diallo" /></label>
        <label className="flex flex-col gap-1 text-sm font-medium">Établissement
          <Select name="etablissement" defaultValue={sp.etablissement ?? ""}><option value="">Tous</option>{((clinics ?? []) as { id: string; name: string }[]).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select></label>
        <button className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-white">Rechercher</button>
        <span className="text-sm text-muted">{list.length} compte(s){list.length === 500 ? " (500 premiers)" : ""}</span>
      </form>
      <Table head={["Personne", "Établissement", "Rôle", "Dernière connexion", "Sécurité", "Actions"]}>
        {list.map((u) => (
          <tr key={u.id} className={u.active ? "" : "opacity-60"} data-user={u.email ?? u.full_name}>
            <Td><div className="font-medium">{u.full_name}</div><div className="text-xs text-muted">{u.email}</div>{u.operator && <Badge tone="primary">Opérateur</Badge>}</Td>
            <Td className="text-sm">{u.clinic}</Td>
            <Td><Badge tone={u.role === "admin" ? "primary" : "neutral"}>{ROLE_LABEL[u.role]}</Badge>
              {u.extra_roles.length > 0 && <div className="mt-1 text-xs text-muted">+ {u.extra_roles.map((r) => ROLE_LABEL[r]).join(", ")}</div>}</Td>
            <Td className="text-sm">{since(u.last_sign_in_at)}</Td>
            <Td>{u.mfa ? <Badge tone="ok">2 facteurs</Badge> : <Badge tone="warn">Mot de passe seul</Badge>}
              {!u.active && <div className="mt-1 text-xs text-danger">Suspendu : {u.suspended_reason}</div>}</Td>
            <Td>
              <details>
                <summary className="cursor-pointer text-sm text-primary">Gérer</summary>
                <div className="mt-2 flex w-64 flex-col gap-3">
                  <form action={setUserActive} className="flex flex-col gap-1">
                    <input type="hidden" name="id" value={u.id} /><input type="hidden" name="active" value={u.active ? "0" : "1"} />{hidden}
                    {u.active && <Input name="reason" required placeholder="Motif de la suspension" />}
                    <Submit variant={u.active ? "danger" : "primary"} className="py-1">{u.active ? "Suspendre le compte" : "Réactiver le compte"}</Submit>
                  </form>
                  <form action={reissueUserAccess}><input type="hidden" name="id" value={u.id} />{hidden}<Submit variant="secondary" className="w-full py-1">Nouveau lien d&apos;accès</Submit></form>
                  {u.mfa && (
                    <form action={resetUserMfa} className="flex flex-col gap-1"><input type="hidden" name="id" value={u.id} />{hidden}
                      <Input name="reason" required placeholder="Motif (ex. téléphone perdu)" /><Submit variant="secondary" className="py-1">Retirer la double authentification</Submit></form>
                  )}
                </div>
              </details>
            </Td>
          </tr>
        ))}
      </Table>
    </>
  );
}
