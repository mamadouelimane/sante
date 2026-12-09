import { Card, Field, Input, LinkButton, Notice, PageHeader, Select, Stat } from "@/components/ui";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { WARD_ROLES } from "@/lib/types";

export const metadata = { title: "Simulation de capacité" };

function countInput(value: string | undefined) {
  if (value === undefined || value === "") return 0;
  return /^\d{1,5}$/.test(value) ? Number(value) : null;
}

export default async function Page({ searchParams }: {
  searchParams: Promise<{ unite?: string; sorties?: string; arrivees?: string; fermetures?: string }>;
}) {
  await requireRole([...WARD_ROLES, "direction"]);
  const params = await searchParams;
  const db = await createClient();
  const { data: wards, error } = await db.from("wards")
    .select("id, name").eq("active", true).order("name");
  const selected = wards?.find((ward) => ward.id === params.unite) ?? wards?.[0];
  const departures = countInput(params.sorties);
  const arrivals = countInput(params.arrivees);
  const closures = countInput(params.fermetures);

  return <>
    <PageHeader title="Simulation de capacité"
      actions={<LinkButton href="/lits" variant="secondary">Tableau des lits</LinkButton>} />
    {error ? <Notice tone="danger">Unités indisponibles.</Notice> : !selected
      ? <Notice>Aucune unité active.</Notice>
      : <>
        <Card title="Hypothèses pour l’unité" className="mb-5">
          <form method="get" className="flex flex-wrap items-end gap-3">
            <Field label="Unité"><Select name="unite" defaultValue={selected.id}>
              {wards?.map((ward) => <option key={ward.id} value={ward.id}>{ward.name}</option>)}
            </Select></Field>
            <Field label="Sorties avec nettoyage terminé"><Input name="sorties" type="number" min={0} max={99999} defaultValue={params.sorties ?? 0} /></Field>
            <Field label="Arrivées prévues"><Input name="arrivees" type="number" min={0} max={99999} defaultValue={params.arrivees ?? 0} /></Field>
            <Field label="Lits libres à fermer"><Input name="fermetures" type="number" min={0} max={99999} defaultValue={params.fermetures ?? 0} /></Field>
            <button className="rounded-lg bg-primary px-4 py-2 font-semibold text-white">Simuler</button>
          </form>
        </Card>
        <Projection wardId={selected.id} name={selected.name} departures={departures} arrivals={arrivals} closures={closures} />
      </>}
  </>;
}

async function Projection({ wardId, name, departures, arrivals, closures }: {
  wardId: string; name: string; departures: number | null; arrivals: number | null; closures: number | null;
}) {
  const db = await createClient();
  const statuses = ["libre", "occupe", "nettoyage", "bloque"];
  const [free, occupied, cleaning, blocked] = await Promise.all(statuses.map((status) =>
    db.from("beds").select("id", { count: "exact", head: true }).eq("ward_id", wardId).eq("status", status)
  ));
  if ([free, occupied, cleaning, blocked].some((result) => result.error || result.count === null)) {
    return <Notice tone="danger">Capacité indisponible pour cette unité.</Notice>;
  }

  const available = free.count ?? 0;
  const inUse = occupied.count ?? 0;
  if (departures === null || arrivals === null || closures === null
    || departures > inUse || closures > available) {
    return <Notice tone="danger">Vérifiez les hypothèses. L’unité compte {inUse} lits occupés et {available} lits libres.</Notice>;
  }

  const capacity = available + departures - closures;
  const unmet = Math.max(0, arrivals - capacity);
  return <Card title={name}>
    <p className="mb-3 text-sm text-muted">
      Situation actuelle · {inUse} occupés, {available} libres, {cleaning.count} en nettoyage, {blocked.count} bloqués.
    </p>
    <div className="grid gap-3 sm:grid-cols-3">
      <Stat label="Lits disponibles avant arrivées" value={capacity} />
      <Stat label="Lits libres après arrivées" value={Math.max(0, capacity - arrivals)} />
      <Stat label="Arrivées sans place" value={unmet} />
    </div>
    <p className="mt-3 text-sm text-muted">Les sorties simulées libèrent une place après nettoyage. Les lits actuellement en nettoyage ou bloqués restent indisponibles dans ce scénario.</p>
    {unmet > 0 && <LinkButton href="/lits/transferts" variant="secondary" className="mt-3">Consulter les transferts</LinkButton>}
  </Card>;
}
