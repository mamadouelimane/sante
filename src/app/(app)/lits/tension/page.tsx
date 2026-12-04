import Link from "next/link";
import { Badge, Button, Card, Field, Input, Notice, PageHeader, Stat, Table, Td, Textarea } from "@/components/ui";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateTimeFr } from "@/lib/format";
import { LEVELS, MEASURES, tensionLevel, type TensionSettings } from "@/lib/tension";
import { declareTension, saveTensionSettings } from "./actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Tension hospitalière" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "medecin", "infirmier", "accueil", "direction"]);
  const sp = await searchParams;
  const supabase = await createClient();
  const [{ data: beds }, { count: waiting }, { data: set }, { data: log }, { count: out }] = await Promise.all([
    supabase.from("beds").select("status, ward:wards!inner(active)").eq("ward.active", true),
    supabase.from("bed_requests").select("id", { count: "exact", head: true }).eq("status", "en_attente"),
    supabase.from("hospital_tension_settings").select("enabled, vigilance_pct, tension_pct, crisis_pct, waiting_tension").maybeSingle(),
    supabase.from("hospital_tension_log").select("id, at, level, occupancy_pct, free_beds, waiting, measures, notes, by:profiles(full_name)").order("at", { ascending: false }).limit(30),
    supabase.from("external_transfers").select("id", { count: "exact", head: true }).in("status", ["recherche", "accepte"]),
  ]);
  const bs = beds ?? [];
  const usable = bs.filter((b) => b.status !== "bloque").length;
  const occ = bs.filter((b) => b.status === "occupe").length;
  const free = bs.filter((b) => b.status === "libre").length;
  const pct = usable ? Math.round((100 * occ) / usable) : 0;
  const s = set as TensionSettings | null;
  const level = tensionLevel(s, pct, waiting ?? 0);
  const last = (log ?? [])[0];
  const dir = can(staff, ["admin", "direction"]);
  return (
    <>
      <PageHeader title="Tension hospitalière" subtitle="Niveau calculé selon les seuils de l'établissement, mesures décidées et historique" actions={<Link className="text-sm text-primary" href="/lits">← Tableau des lits</Link>} />
      {sp.ok && <Notice tone="ok">Enregistré.</Notice>}
      {sp.erreur && <Notice tone="danger"><span data-erreur>{sp.erreur}</span></Notice>}
      {level === null && <Notice tone="info"><span data-seuils-absents>Les seuils de tension ne sont pas encore fixés : la direction les saisit ci-dessous. Aucun seuil n&apos;est imposé par défaut.</span></Notice>}
      <div className="mb-6 grid gap-4 sm:grid-cols-5" data-tension>
        <Stat label="Niveau calculé" value={level ? LEVELS[level][0] : "—"} />
        <Stat label="Taux d'occupation" value={`${pct} %`} hint={`${occ} lits occupés sur ${usable} utilisables`} />
        <Stat label="Lits libres" value={String(free)} />
        <Stat label="Demandes de lit en attente" value={String(waiting ?? 0)} />
        <Stat label="Transferts externes en cours" value={String(out ?? 0)} hint="voir la liste" />
      </div>
      {last && <p className="mb-4 text-sm" data-dernier-niveau>Dernier niveau déclaré : <Badge tone={LEVELS[last.level][1]}>{LEVELS[last.level][0]}</Badge> le {dateTimeFr(last.at)}{last.measures.length ? ` — ${last.measures.join(", ")}` : ""}</p>}
      {can(staff, ["admin", "direction", "medecin", "infirmier"]) && (
        <Card title="Déclarer le niveau et les mesures" className="mb-6">
          <form action={declareTension} className="flex flex-col gap-3" data-form-tension>
            <input type="hidden" name="occupancy_pct" value={pct} /><input type="hidden" name="free_beds" value={free} /><input type="hidden" name="waiting" value={waiting ?? 0} />
            <div className="flex flex-wrap gap-3 text-sm">{Object.entries(LEVELS).map(([k, [v]]) => <label key={k}><input type="radio" name="level" value={k} required defaultChecked={k === (level ?? "normal")} /> {v}</label>)}</div>
            <fieldset className="grid gap-1 text-sm sm:grid-cols-2"><legend className="mb-1 font-semibold">Mesures décidées</legend>{MEASURES.map((m) => <label key={m}><input type="checkbox" name="measures" value={m} /> {m}</label>)}</fieldset>
            <Field label="Observations"><Textarea name="notes" rows={2} /></Field><div><Button>Déclarer</Button></div>
          </form>
        </Card>)}
      <Card title="Historique" className="mb-6">
        <Table head={["Date", "Niveau", "Occupation", "Lits libres", "En attente", "Mesures", "Par"]}>
          {((log ?? []) as unknown as { id: string; at: string; level: string; occupancy_pct: number | null; free_beds: number | null; waiting: number | null; measures: string[]; notes: string | null; by: { full_name: string } | null }[]).map((l) => (
            <tr key={l.id} data-historique={l.level}><Td className="text-sm">{dateTimeFr(l.at)}</Td><Td><Badge tone={LEVELS[l.level][1]}>{LEVELS[l.level][0]}</Badge></Td><Td className="tabular-nums">{l.occupancy_pct ?? "—"} %</Td><Td className="tabular-nums">{l.free_beds}</Td><Td className="tabular-nums">{l.waiting}</Td><Td className="text-xs">{l.measures.join(", ")}{l.notes ? ` — ${l.notes}` : ""}</Td><Td className="text-sm">{l.by?.full_name}</Td></tr>))}
        </Table>
      </Card>
      {dir && (
        <Card title="Seuils de l'établissement">
          <form action={saveTensionSettings} className="grid gap-2 sm:grid-cols-5" data-form-seuils>
            <Field label="Vigilance dès (%)"><Input name="vigilance_pct" type="number" min={1} max={200} defaultValue={s?.vigilance_pct ?? ""} /></Field>
            <Field label="Tension dès (%)"><Input name="tension_pct" type="number" min={1} max={200} defaultValue={s?.tension_pct ?? ""} /></Field>
            <Field label="Crise dès (%)"><Input name="crisis_pct" type="number" min={1} max={200} defaultValue={s?.crisis_pct ?? ""} /></Field>
            <Field label="Tension si demandes en attente ≥"><Input name="waiting_tension" type="number" min={0} defaultValue={s?.waiting_tension ?? ""} /></Field>
            <label className="flex items-end gap-2 text-sm"><input type="checkbox" name="enabled" defaultChecked={s?.enabled ?? false} /> Calcul activé</label>
            <div><Button variant="secondary">Enregistrer les seuils</Button></div>
          </form>
        </Card>)}
    </>
  );
}
