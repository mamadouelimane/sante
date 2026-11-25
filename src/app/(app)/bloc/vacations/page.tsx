import { Badge, Card, Field, Input, LinkButton, Notice, PageHeader, Select, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr } from "@/lib/format";
import { WEEKDAY } from "@/lib/theatre";
import { removeBlock, saveBlock } from "../safety-actions";

export const metadata = { title: "Vacations du bloc" };
export const dynamic = "force-dynamic";
type D = { block_id: string; day: string; theatre: string; specialty: string; start_at: string; end_at: string; block_min: number; booked_min: number; released: boolean };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "medecin", "infirmier", "direction"]);
  const sp = await searchParams;
  const supabase = await createClient();
  const from = new Date().toISOString().slice(0, 10), to = new Date(Date.now() + 13 * 864e5).toISOString().slice(0, 10);
  const [{ data: blocks }, { data: theatres }, { data: surgeons }, { data: days }] = await Promise.all([
    supabase.from("theatre_blocks").select("id, weekday, start_time, end_time, specialty, release_hours, theatre:theatres(name), surgeon:profiles(full_name)").eq("active", true).order("weekday").order("start_time"),
    supabase.from("theatres").select("id, name").eq("active", true).order("name"),
    supabase.from("profiles").select("id, full_name").eq("role", "medecin").eq("active", true).order("full_name"),
    supabase.rpc("theatre_block_days", { p_from: from, p_to: to }),
  ]);
  const manage = can(staff, ["admin", "direction", "medecin"]);
  return (
    <>
      <PageHeader title="Vacations du bloc opératoire" subtitle="Créneaux réservés par spécialité ; une vacation sans intervention programmée est libérée 48 h avant pour les autres équipes" actions={<LinkButton variant="secondary" href="/bloc">Programme</LinkButton>} />
      {sp.ok && <Notice tone="ok">{sp.ok === "vacation" ? "Vacation ajoutée." : "Vacation retirée."}</Notice>}
      {sp.erreur && <Notice tone="danger"><span data-erreur>{sp.erreur}</span></Notice>}
      <Card title="Occupation des 14 prochains jours" className="mb-6">
        <Table head={["Jour", "Salle", "Spécialité", "Horaire", "Programmé", "État"]} empty="Aucune vacation.">
          {((days ?? []) as D[]).sort((a, b) => a.start_at.localeCompare(b.start_at)).map((d) => { const pct = Math.round((d.booked_min / d.block_min) * 100); return (
            <tr key={`${d.block_id}-${d.day}`} data-block-day={d.specialty}><Td className="text-sm">{dateFr(d.day)}</Td><Td className="text-sm">{d.theatre}</Td><Td className="text-sm">{d.specialty}</Td>
              <Td className="text-sm">{d.start_at.slice(11, 16)}–{d.end_at.slice(11, 16)}</Td>
              <Td><div className="h-2 w-32 overflow-hidden rounded bg-line"><div className={`h-2 ${pct > 100 ? "bg-danger" : "bg-primary"}`} style={{ width: `${Math.min(100, pct)}%` }} /></div><span className="text-xs">{pct} %</span></Td>
              <Td>{d.released ? <Badge tone="info">Libérée : ouverte à tous</Badge> : d.booked_min === 0 ? <Badge tone="warn">Vide</Badge> : <Badge tone="ok">Réservée</Badge>}</Td></tr>); })}
        </Table>
      </Card>
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <Card title="Planning type">
          <Table head={["Jour", "Salle", "Horaire", "Spécialité", "Chirurgien", ""]}>
            {((blocks ?? []) as unknown as { id: string; weekday: number; start_time: string; end_time: string; specialty: string; theatre: { name: string } | null; surgeon: { full_name: string } | null }[]).map((b) => (
              <tr key={b.id} data-block={b.specialty}><Td>{WEEKDAY[b.weekday]}</Td><Td>{b.theatre?.name}</Td><Td className="text-sm">{b.start_time.slice(0, 5)}–{b.end_time.slice(0, 5)}</Td><Td className="text-sm">{b.specialty}</Td><Td className="text-sm">{b.surgeon?.full_name ?? "—"}</Td>
                <Td>{can(staff, ["admin", "direction"]) && <form action={removeBlock.bind(null, b.id)}><Submit variant="ghost" className="h-8 px-2 py-0 text-xs">Retirer</Submit></form>}</Td></tr>))}
          </Table>
        </Card>
        {manage && (
          <Card title="Ajouter une vacation">
            <form action={saveBlock} className="grid gap-2 sm:grid-cols-2" data-block-form>
              <Field label="Salle"><Select name="theatre_id" required defaultValue="">{[<option key="" value="">—</option>, ...(theatres ?? []).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)]}</Select></Field>
              <Field label="Jour"><Select name="weekday" defaultValue="1">{Object.entries(WEEKDAY).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
              <Field label="Début"><Input type="time" name="start_time" defaultValue="08:00" /></Field>
              <Field label="Fin"><Input type="time" name="end_time" defaultValue="14:00" /></Field>
              <Field label="Spécialité"><Input name="specialty" required /></Field>
              <Field label="Chirurgien (facultatif)"><Select name="surgeon_id" defaultValue="">{[<option key="" value="">Toute l&apos;équipe</option>, ...(surgeons ?? []).map((s) => <option key={s.id} value={s.id}>{s.full_name}</option>)]}</Select></Field>
              <Field label="Libération si vide (heures avant)"><Input name="release_hours" type="number" min={0} defaultValue={48} /></Field>
              <div className="self-end"><Submit variant="secondary">Ajouter</Submit></div>
            </form>
          </Card>)}
      </div>
    </>
  );
}
