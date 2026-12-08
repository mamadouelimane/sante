import Link from "next/link";
import { Card, Field, Input, Notice, PageHeader, Select, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { DSI_AREAS, type DsiArea } from "@/lib/dsi";
import { assignDsi, installDsi, revokeDsi } from "../../dsi/actions";

export const metadata = { title: "Configurer la direction des systèmes d’information" };

type RoleRow = { code: string; label: string; unit: string; areas: string[]; manages: boolean; approves: boolean };
type Assignment = { id: string; profile_id: string; role_code: string; department_id: string | null; ends_at: string | null; profiles: { full_name: string } | null };

export default async function Page({ searchParams }: { searchParams: Promise<{ q?: string; erreur?: string; ok?: string }> }) {
  await requireRole(["admin"]);
  const sp = await searchParams;
  const db = await createClient();
  const [root, catalog, departments, directory, assignments] = await Promise.all([
    db.from("departments").select("id").eq("code", "DSI").eq("active", true).maybeSingle(),
    db.from("dsi_profile_catalog").select("*").order("unit").order("label"),
    db.from("departments").select("id, name").eq("active", true).order("name"),
    db.rpc("clinic_user_directory", { p_search: sp.q ?? "", p_role: "", p_status: "actifs", p_department: null, p_page: 1 }),
    db.from("dsi_assignments").select("id, profile_id, role_code, department_id, ends_at, profiles(full_name)").is("revoked_at", null).order("starts_at", { ascending: false }),
  ]);
  const roles = (catalog.data ?? []) as RoleRow[];
  return (
    <>
      <PageHeader title="Direction des systèmes d’information" subtitle="Organigramme, profils techniques et affectations" />
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      {sp.ok && <Notice tone="ok">Configuration enregistrée.</Notice>}
      {[root, catalog, departments, directory, assignments].some((result) => result.error) &&
        <Notice tone="danger">Une partie de la configuration DSI est indisponible.</Notice>}
      {!root.data && !root.error && <Card title="Installer la DSI">
        <p className="mb-3 text-sm text-muted">Créer la direction et ses six unités dans l’organigramme.</p>
        <form action={installDsi}><Submit>Installer la DSI</Submit></form>
      </Card>}
      {root.data && <Link className="mb-4 inline-block text-primary" href="/dsi">Ouvrir l’espace de travail DSI</Link>}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Catalogue des profils">
          <Table head={["Profil", "Périmètre fonctionnel", "Droits"]} empty="Aucun profil disponible.">
            {roles.map((role) => <tr key={role.code}><Td>{role.label}<div className="text-xs text-muted">{role.unit}</div></Td>
              <Td>{role.areas.map((area) => area === "*" ? "Tous les registres DSI" : DSI_AREAS[area as DsiArea]).join(", ")}</Td>
              <Td>{["Lecture", role.manages && "Traitement", role.approves && "Approbation"].filter(Boolean).join(", ")}</Td></tr>)}
          </Table>
        </Card>
        {root.data && <div className="grid content-start gap-6">
          <Card title="Attribuer un profil">
            <form className="mb-4 flex items-end gap-2">
              <Field label="Rechercher un agent"><Input name="q" defaultValue={sp.q ?? ""} maxLength={100} /></Field>
              <button className="rounded border border-line px-3 py-2">Rechercher</button>
            </form>
            <form action={assignDsi} className="grid gap-3">
              <Field label="Compte actif" hint={directory.data?.total > 50 ? "Affinez la recherche pour afficher un autre agent." : undefined}>
                <Select name="profile" required><option value="">Choisir un agent</option>
                  {((directory.data?.rows ?? []) as { id: string; full_name: string; email: string }[]).map((user) =>
                    <option key={user.id} value={user.id}>{user.full_name} · {user.email}</option>)}</Select>
              </Field>
              <Field label="Profil"><Select name="role" required><option value="">Choisir un profil</option>
                {roles.map((role) => <option key={role.code} value={role.code}>{role.label}</option>)}</Select></Field>
              <Field label="Service couvert"><Select name="department"><option value="">Tous les services</option>
                {(departments.data ?? []).map((department) => <option key={department.id} value={department.id}>{department.name}</option>)}</Select></Field>
              <Field label="Dernier jour autorisé (UTC)" hint="Obligatoire pour un mainteneur externe"><Input type="date" name="end" /></Field>
              <Submit>Attribuer</Submit>
            </form>
          </Card>
          <Card title="Affectations">
            <Table head={["Agent", "Profil et périmètre", "Échéance", ""]} empty="Aucune affectation.">
              {((assignments.data ?? []) as unknown as Assignment[]).map((item) => <tr key={item.id}>
                <Td>{item.profiles?.full_name ?? item.profile_id}</Td>
                <Td>{roles.find((role) => role.code === item.role_code)?.label ?? item.role_code}
                  <div className="text-xs text-muted">{item.department_id ? departments.data?.find((department) => department.id === item.department_id)?.name ?? "Service inactif" : "Tous les services"}</div></Td>
                <Td>{item.ends_at ? new Date(Date.parse(item.ends_at) - 1).toISOString().slice(0, 10) : "Sans échéance"}</Td>
                <Td><form action={revokeDsi}><input type="hidden" name="id" value={item.id} /><Submit variant="ghost">Retirer</Submit></form></Td>
              </tr>)}
            </Table>
          </Card>
        </div>}
      </div>
    </>
  );
}
