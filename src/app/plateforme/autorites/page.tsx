import { Badge, Card, Field, Input, Notice, PageHeader, Select, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { createClient } from "@/lib/supabase/server";
import { dateFr } from "@/lib/format";
import { REGIONS } from "@/lib/national-view";
import { setGrant } from "./actions";

export const metadata = { title: "Autorités sanitaires" };
const SCOPE: Record<string, string> = { national: "National (ministère)", region: "Région médicale", district: "District sanitaire" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const sp = await searchParams;
  const supabase = await createClient();
  const [{ data: grants }, { data: clinics }] = await Promise.all([supabase.rpc("platform_authority_grants"), supabase.rpc("platform_clinics")]);
  const G = (grants ?? []) as { clinic_id: string; clinic: string; scope: string | null; region: string | null; district: string | null; label: string | null; granted_at: string | null }[];
  const C = (clinics ?? []) as { id: string; name: string }[];
  return (
    <>
      <PageHeader title="Autorités sanitaires" subtitle="Ministère, régions médicales et districts : périmètre de la vue multi-établissements (indicateurs agrégés des structures qui acceptent de les partager)" />
      {sp.ok && <Notice tone="ok">Périmètre enregistré.</Notice>}
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      <Table head={["Compte d'autorité", "Périmètre", "Depuis", ""]} empty="Aucune autorité sanitaire.">
        {G.map((g) => (
          <tr key={g.clinic_id} data-grant={g.clinic}>
            <Td><b>{g.clinic}</b>{g.label && <div className="text-xs text-muted">{g.label}</div>}</Td>
            <Td>{g.scope ? <Badge tone="ok">{SCOPE[g.scope]}{g.region ? ` · ${g.region}` : ""}{g.district ? ` · ${g.district}` : ""}</Badge> : <Badge>Aucun</Badge>}</Td>
            <Td className="text-sm">{g.granted_at ? dateFr(g.granted_at) : "—"}</Td>
            <Td>{g.scope && <form action={setGrant}><input type="hidden" name="clinic" value={g.clinic_id} /><input type="hidden" name="scope" value="" /><Submit variant="ghost" className="text-xs text-danger">Retirer</Submit></form>}</Td>
          </tr>))}
      </Table>
      <Card title="Attribuer un périmètre" className="mt-6 max-w-3xl">
        <p className="mb-3 text-sm text-muted">Le compte devient un compte d&apos;autorité : il ne gère pas de patients et ne voit que des indicateurs agrégés. Créez d&apos;abord l&apos;établissement (par exemple « District sanitaire de Kédougou ») dans l&apos;onglet Établissements.</p>
        <form action={setGrant} className="grid gap-3 sm:grid-cols-2" data-grant-form>
          <Field label="Compte"><Select name="clinic" required>{C.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select></Field>
          <Field label="Périmètre"><Select name="scope" defaultValue="district">{Object.entries(SCOPE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
          <Field label="Région"><Select name="region"><option value="">—</option>{REGIONS.map((r) => <option key={r}>{r}</option>)}</Select></Field>
          <Field label="District (pour un district)"><Input name="district" placeholder="Kédougou" /></Field>
          <Field label="Libellé" className="sm:col-span-2"><Input name="label" placeholder="Équipe cadre du district sanitaire de Kédougou" /></Field>
          <Submit className="w-fit">Attribuer</Submit>
        </form>
      </Card>
    </>
  );
}
