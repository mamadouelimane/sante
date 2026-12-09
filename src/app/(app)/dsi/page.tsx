import Link from "next/link";
import { Card, Field, Input, Notice, PageHeader, Select, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, getStaff } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { DSI_AREAS, DSI_STATUS, type DsiArea } from "@/lib/dsi";
import { createDsiRecord } from "./actions";

export const metadata = { title: "Espace DSI" };
type RecordRow = { id: string; title: string; area: DsiArea; status: keyof typeof DSI_STATUS; updated_at: string };
type AssignmentRow = { department_id: string | null; dsi_profile_catalog: { areas: string[]; manages: boolean } | null };

export default async function Page({ searchParams }: { searchParams: Promise<{ erreur?: string; area?: string }> }) {
  const staff = await getStaff();
  const sp = await searchParams;
  const db = await createClient();
  const admin = can(staff, ["admin"]);
  let recordsQuery = db.from("dsi_records").select("id, title, area, status, updated_at");
  if (sp.area && Object.hasOwn(DSI_AREAS, sp.area)) recordsQuery = recordsQuery.eq("area", sp.area);
  const [root, departments, assignments, records] = await Promise.all([
    db.from("departments").select("id").eq("code", "DSI").eq("active", true).maybeSingle(),
    db.from("departments").select("id, name").eq("active", true).order("name"),
    db.from("dsi_assignments").select("department_id, dsi_profile_catalog(areas, manages)")
      .eq("profile_id", staff.id).is("revoked_at", null).lte("starts_at", new Date().toISOString())
      .or(`ends_at.is.null,ends_at.gt.${new Date().toISOString()}`),
    recordsQuery.order("updated_at", { ascending: false }).order("id").limit(100),
  ]);
  const grants = (assignments.data ?? []) as unknown as AssignmentRow[];
  const editable = Object.entries(DSI_AREAS).filter(([key]) => key === "incident" || admin ||
    grants.some(({ dsi_profile_catalog: role }) => role?.manages && (role.areas.includes("*") || role.areas.includes(key))));
  const allDepartments = admin || grants.some((grant) => !grant.department_id && grant.dsi_profile_catalog?.manages);
  const selectable = (departments.data ?? []).filter((department) => allDepartments ||
    department.id === staff.department_id || grants.some((grant) => grant.department_id === department.id && grant.dsi_profile_catalog?.manages));

  return (
    <>
      <PageHeader title="Systèmes d’information" subtitle="Demandes, infrastructure et interventions hospitalières" />
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      {[root, departments, assignments, records].some((result) => result.error) &&
        <Notice tone="danger">Une partie de l’espace DSI est indisponible.</Notice>}
      {!root.error && !root.data && <Notice tone="warn">La DSI n’est pas encore installée dans cet établissement.</Notice>}
      {admin && <nav className="mb-5 flex flex-wrap gap-4 text-sm text-primary">
        <Link href="/parametres/dsi">Configurer la DSI</Link>
        <Link href="/maintenance/equipements">Parc et maintenance</Link>
        <Link href="/parametres/interoperabilite">Interopérabilité</Link>
        <Link href="/parametres/sauvegardes">Sauvegardes</Link>
        <Link href="/securite/preuves">Preuves de sécurité</Link>
      </nav>}
      {root.data && <div className="grid gap-6 lg:grid-cols-3">
        <Card title="Dossiers DSI" className="lg:col-span-2">
          <form className="mb-3 flex items-end gap-2">
            <Field label="Registre"><Select name="area" defaultValue={sp.area ?? ""}><option value="">Tous</option>
              {Object.entries(DSI_AREAS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</Select></Field>
            <button className="rounded border border-line px-3 py-2">Filtrer</button>
          </form>
          <p className="mb-3 text-sm text-muted">Jusqu’à 100 dossiers récents dans votre périmètre.</p>
          <Table head={["Dossier", "Registre", "État"]} empty="Aucun dossier accessible.">
            {((records.data ?? []) as RecordRow[]).map((row) => <tr key={row.id}>
              <Td><Link className="text-primary underline" href={`/dsi/${row.id}`}>{row.title}</Link></Td>
              <Td>{DSI_AREAS[row.area]}</Td><Td>{DSI_STATUS[row.status]}</Td>
            </tr>)}
          </Table>
        </Card>
        <Card title="Nouveau dossier">
          <form action={createDsiRecord} className="grid gap-3">
            <Field label="Registre"><Select name="area">{editable.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</Select></Field>
            <Field label="Service"><Select name="department" defaultValue={staff.department_id ?? ""}>
              <option value="">Service de rattachement par défaut</option>
              {selectable.map((department) => <option key={department.id} value={department.id}>{department.name}</option>)}</Select></Field>
            <Field label="Titre"><Input name="title" required minLength={3} maxLength={180} /></Field>
            <Field label="Description" hint="Indiquez le contexte technique sans inclure de secret ni de donnée médicale.">
              <textarea className="w-full rounded border border-line p-2" rows={5} name="details" required minLength={3} maxLength={6000} />
            </Field>
            <Submit>Enregistrer</Submit>
          </form>
        </Card>
      </div>}
    </>
  );
}
