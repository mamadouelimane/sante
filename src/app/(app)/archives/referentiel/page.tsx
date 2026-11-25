import { Card, Field, Input, Notice, PageHeader, Select, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, getStaff } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { ARCHIVISTS, CATEGORY, FINAL_ACTION, TRIGGER } from "@/lib/archives";
import { ArchivesNav } from "../nav";
import { saveLocation, saveSeries, seedSeries } from "../actions";

export const metadata = { title: "Plan de classement" };
const OK: Record<string, string> = { referentiel: "Référentiel de conservation chargé.", serie: "Série ajoutée.", emplacement: "Emplacement ajouté." };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await getStaff();
  const archivist = can(staff, ARCHIVISTS);
  const sp = await searchParams;
  const supabase = await createClient();
  const [{ data: series }, { data: locs }] = await Promise.all([
    supabase.from("archive_series").select("id, code, title, category, retention_years, trigger, final_action, legal_basis").eq("active", true).order("code"),
    supabase.from("archive_locations").select("id, code, label, capacity").eq("active", true).order("code"),
  ]);
  return (
    <>
      <PageHeader title="Plan de classement et durées de conservation" subtitle="Chaque série fixe la durée d'utilité administrative et le sort final de ses dossiers" />
      <ArchivesNav current="/archives/referentiel" archivist={archivist} />
      {sp.ok && OK[sp.ok] && <Notice tone="ok">{OK[sp.ok]}</Notice>}
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      {archivist && (series ?? []).length === 0 && <Card className="mb-6"><form action={seedSeries} className="flex items-center gap-3"><p className="text-sm">Le plan est vide. Chargez le référentiel type d&apos;un établissement de santé (15 séries), puis adaptez-le.</p><Submit>Charger le référentiel</Submit></form></Card>}
      <Card title={`Séries (${(series ?? []).length})`}>
        <Table head={["Code", "Série", "Catégorie", "Durée", "Sort final", "Fondement"]} empty="Aucune série.">
          {(series ?? []).map((s) => <tr key={s.id} data-series={s.code}><Td className="font-semibold">{s.code}</Td><Td className="text-sm">{s.title}</Td><Td className="text-sm">{CATEGORY[s.category]}</Td>
            <Td className="text-sm">{s.final_action === "conservation" ? "—" : `${s.retention_years} ans ${TRIGGER[s.trigger]}`}</Td><Td className="text-sm">{FINAL_ACTION[s.final_action]}</Td><Td className="text-xs text-muted">{s.legal_basis}</Td></tr>)}
        </Table>
        {archivist && (
          <form action={saveSeries} className="mt-4 grid gap-2 sm:grid-cols-6" data-series-form>
            <Field label="Code"><Input name="code" required /></Field>
            <Field label="Intitulé" className="sm:col-span-2"><Input name="title" required /></Field>
            <Field label="Catégorie"><Select name="category">{Object.entries(CATEGORY).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
            <Field label="Durée (ans)"><Input type="number" name="retention_years" min={0} max={200} defaultValue={10} /></Field>
            <Field label="Point de départ"><Select name="trigger">{Object.entries(TRIGGER).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
            <Field label="Sort final"><Select name="final_action">{Object.entries(FINAL_ACTION).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
            <Field label="Fondement" className="sm:col-span-4"><Input name="legal_basis" /></Field>
            <div className="self-end"><Submit variant="secondary">Ajouter la série</Submit></div>
          </form>)}
      </Card>
      <Card title={`Emplacements (${(locs ?? []).length})`} className="mt-6">
        <Table head={["Code", "Emplacement", "Capacité"]} empty="Aucun emplacement.">
          {(locs ?? []).map((l) => <tr key={l.id}><Td className="font-semibold">{l.code}</Td><Td className="text-sm">{l.label}</Td><Td className="text-sm">{l.capacity ?? "—"}</Td></tr>)}
        </Table>
        {archivist && (
          <form action={saveLocation} className="mt-4 flex flex-wrap items-end gap-2">
            <Field label="Code"><Input name="code" required placeholder="A-2-R04" /></Field>
            <Field label="Libellé"><Input name="label" required placeholder="Bâtiment A · Salle 2 · Rayon 4" className="w-72" /></Field>
            <Field label="Capacité (boîtes)"><Input type="number" name="capacity" min={1} className="w-28" /></Field>
            <Submit variant="secondary">Ajouter</Submit>
          </form>)}
      </Card>
    </>
  );
}
