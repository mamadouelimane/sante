import Link from "next/link";
import { Badge, Button, Card, Field, Input, Notice, PageHeader, Select, Stat, Table, Td } from "@/components/ui";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { fcfa, todayISO } from "@/lib/format";
import { VKIND, VSTATUS, vehicleAlerts } from "@/lib/fleet";
import { FleetNav } from "./nav";
import { addVehicle } from "./actions";

export const metadata = { title: "Parc automobile" };
type V = { id: string; plate: string; kind: string; brand: string | null; model: string | null; year: number | null; odometer: number; insurance_until: string | null; inspection_until: string | null; service_every_km: number | null; last_service_km: number | null; status: string; ambulance: { call_sign: string } | null };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "direction", "technique", "achats", "comptable", "medecin", "infirmier", "accueil"]);
  const sp = await searchParams;
  const supabase = await createClient();
  const today = todayISO();
  const year = today.slice(0, 4);
  const [{ data }, { data: fuel }, { data: serv }] = await Promise.all([
    supabase.from("vehicles").select("id, plate, kind, brand, model, year, odometer, insurance_until, inspection_until, service_every_km, last_service_km, status, ambulance:ambulances(call_sign)").order("kind").order("plate"),
    supabase.from("vehicle_fuel").select("amount").gte("filled_on", `${year}-01-01`),
    supabase.from("vehicle_services").select("cost").gte("service_on", `${year}-01-01`),
  ]);
  const vs = (data ?? []) as unknown as V[];
  const alerts = vs.filter((v) => vehicleAlerts(v, today).length);
  return (
    <>
      <PageHeader title="Parc automobile" subtitle="Ambulances et véhicules de l'établissement : disponibilité, échéances, carburant et entretien" />
      <FleetNav current="/parc" />
      {sp.ok && <Notice tone="ok">Enregistré.</Notice>}
      {sp.erreur && <Notice tone="danger"><span data-erreur>{sp.erreur}</span></Notice>}
      <div className="mb-6 grid gap-4 sm:grid-cols-4" data-parc-stats>
        <Stat label="Véhicules en service" value={String(vs.filter((v) => v.status !== "reforme").length)} hint={`${vs.filter((v) => v.status === "disponible").length} disponibles · ${vs.filter((v) => v.status === "en_panne").length} en panne`} />
        <Stat label="Véhicules avec échéance" value={String(alerts.length)} />
        <Stat label={`Carburant ${year}`} value={fcfa((fuel ?? []).reduce((s, x) => s + x.amount, 0))} />
        <Stat label={`Entretien ${year}`} value={fcfa((serv ?? []).reduce((s, x) => s + x.cost, 0))} />
      </div>
      <Table head={["Immatriculation", "Type", "Véhicule", "Compteur", "État", "Échéances"]}>
        {vs.map((v) => { const al = vehicleAlerts(v, today); return (
          <tr key={v.id} data-vehicule={v.plate}><Td><Link className="font-mono font-semibold text-primary" href={`/parc/${v.id}`}>{v.plate}</Link></Td><Td className="text-sm">{VKIND[v.kind]}{v.ambulance ? ` · ${v.ambulance.call_sign}` : ""}</Td>
            <Td className="text-sm">{[v.brand, v.model, v.year].filter(Boolean).join(" ")}</Td><Td className="tabular-nums">{v.odometer.toLocaleString("fr-FR")} km</Td>
            <Td><Badge tone={VSTATUS[v.status][1]}>{VSTATUS[v.status][0]}</Badge></Td><Td>{al.map((a) => <Badge key={a} tone={/expir|dépass/.test(a) ? "danger" : "warn"}>{a}</Badge>)}</Td></tr>); })}
      </Table>
      {can(staff, ["admin", "direction", "technique"]) && (
        <Card title="Ajouter un véhicule" className="mt-6">
          <form action={addVehicle} className="grid gap-2 sm:grid-cols-5" data-form-vehicule>
            <Field label="Immatriculation"><Input name="plate" required /></Field>
            <Field label="Type"><Select name="kind" defaultValue="service">{Object.entries(VKIND).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
            <Field label="Marque"><Input name="brand" /></Field><Field label="Modèle"><Input name="model" /></Field><Field label="Année"><Input name="year" type="number" /></Field>
            <Field label="Carburant"><Select name="fuel"><option value="gasoil">Gasoil</option><option value="essence">Essence</option><option value="hybride">Hybride</option><option value="electrique">Électrique</option></Select></Field>
            <Field label="Compteur (km)"><Input name="odometer" type="number" min={0} /></Field><Field label="Assurance jusqu'au"><Input name="insurance_until" type="date" /></Field>
            <Field label="Visite technique jusqu'au"><Input name="inspection_until" type="date" /></Field><Field label="Entretien tous les (km)"><Input name="service_every_km" type="number" min={1} /></Field>
            <div><Button>Ajouter</Button></div>
          </form>
        </Card>)}
    </>
  );
}
