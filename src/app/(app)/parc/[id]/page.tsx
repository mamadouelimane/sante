import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, Button, Card, Field, Input, Notice, PageHeader, Select, Stat, Table, Td } from "@/components/ui";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, dateTimeFr, fcfa, todayISO } from "@/lib/format";
import { SERVICE_KIND, VKIND, VSTATUS, consumption, vehicleAlerts } from "@/lib/fleet";
import { addFuel, addService, updateVehicle } from "../actions";

export const metadata = { title: "Fiche véhicule" };

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "direction", "technique", "achats", "comptable", "medecin", "infirmier", "accueil"]);
  const { id } = await params;
  const sp = await searchParams;
  const supabase = await createClient();
  const { data: v } = await supabase.from("vehicles").select("*, ambulance:ambulances(call_sign)").eq("id", id).maybeSingle();
  if (!v) notFound();
  const [{ data: fuel }, { data: serv }, { data: trips }] = await Promise.all([
    supabase.from("vehicle_fuel").select("id, filled_on, liters, amount, odometer, station").eq("vehicle_id", id).order("filled_on", { ascending: false }).limit(50),
    supabase.from("vehicle_services").select("id, service_on, kind, odometer, cost, garage, description").eq("vehicle_id", id).order("service_on", { ascending: false }).limit(50),
    supabase.from("vehicle_trips").select("id, number, purpose, destination, departure_at, odometer_out, odometer_in, status, driver:vehicle_drivers(full_name)").eq("vehicle_id", id).order("departure_at", { ascending: false }).limit(30),
  ]);
  const mgr = can(staff, ["admin", "direction", "technique"]);
  const al = vehicleAlerts(v, todayISO());
  const cons = consumption((fuel ?? []).map((x) => ({ liters: Number(x.liters), odometer: x.odometer })));
  const ts = (trips ?? []) as unknown as { id: string; number: string; purpose: string; destination: string | null; departure_at: string; odometer_out: number | null; odometer_in: number | null; status: string; driver: { full_name: string } | null }[];
  return (
    <>
      <PageHeader title={`${v.plate} — ${[v.brand, v.model].filter(Boolean).join(" ")}`} subtitle={`${VKIND[v.kind]}${(v.ambulance as { call_sign: string } | null)?.call_sign ? ` · indicatif ${(v.ambulance as { call_sign: string }).call_sign}` : ""} · ${v.odometer.toLocaleString("fr-FR")} km`} actions={<Link className="text-sm text-primary" href="/parc">← Parc</Link>} />
      {sp.ok && <Notice tone="ok">Enregistré.</Notice>}
      {sp.erreur && <Notice tone="danger"><span data-erreur>{sp.erreur}</span></Notice>}
      <div className="mb-4 flex flex-wrap gap-2" data-fiche-alertes><Badge tone={VSTATUS[v.status][1]}>{VSTATUS[v.status][0]}</Badge>{al.map((a) => <Badge key={a} tone="warn">{a}</Badge>)}</div>
      <div className="mb-6 grid gap-4 sm:grid-cols-4" data-fiche-stats>
        <Stat label="Consommation moyenne" value={cons === null ? "—" : `${String(cons).replace(".", ",")} L/100 km`} />
        <Stat label="Carburant (50 derniers pleins)" value={fcfa((fuel ?? []).reduce((s, x) => s + x.amount, 0))} />
        <Stat label="Entretiens et réparations" value={fcfa((serv ?? []).reduce((s, x) => s + x.cost, 0))} />
        <Stat label="Prochain entretien" value={v.service_every_km && v.last_service_km != null ? `${(v.last_service_km + v.service_every_km).toLocaleString("fr-FR")} km` : "—"} />
      </div>
      {mgr && (
        <Card title="État et échéances" className="mb-6">
          <form action={updateVehicle.bind(null, id)} className="grid gap-2 sm:grid-cols-5" data-form-etat-vehicule>
            <Field label="État"><Select name="status" defaultValue={v.status}>{Object.entries(VSTATUS).map(([k, [l]]) => <option key={k} value={k}>{l}</option>)}</Select></Field>
            <Field label="Assurance jusqu'au"><Input name="insurance_until" type="date" defaultValue={v.insurance_until ?? ""} /></Field>
            <Field label="Visite technique jusqu'au"><Input name="inspection_until" type="date" defaultValue={v.inspection_until ?? ""} /></Field>
            <Field label="Entretien tous les (km)"><Input name="service_every_km" type="number" defaultValue={v.service_every_km ?? ""} /></Field>
            <Field label="Observations"><Input name="notes" defaultValue={v.notes ?? ""} /></Field><div><Button variant="secondary">Enregistrer</Button></div>
          </form>
        </Card>)}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Carburant">
          {mgr && <form action={addFuel.bind(null, id)} className="mb-3 grid gap-2 sm:grid-cols-3" data-form-carburant>
            <Field label="Date"><Input name="filled_on" type="date" defaultValue={todayISO()} /></Field><Field label="Litres"><Input name="liters" required /></Field><Field label="Montant (FCFA)"><Input name="amount" type="number" min={0} required /></Field>
            <Field label="Compteur"><Input name="odometer" type="number" min={0} /></Field><Field label="Station"><Input name="station" /></Field><Field label="Bon ou carte"><Input name="voucher" /></Field><div><Button variant="secondary">Ajouter le plein</Button></div></form>}
          <Table head={["Date", "Litres", "Montant", "Compteur"]}>{(fuel ?? []).map((x) => <tr key={x.id}><Td className="text-sm">{dateFr(x.filled_on)}</Td><Td className="tabular-nums">{String(x.liters).replace(".", ",")}</Td><Td className="tabular-nums">{fcfa(x.amount)}</Td><Td className="tabular-nums">{x.odometer ?? ""}</Td></tr>)}</Table>
        </Card>
        <Card title="Entretiens et réparations">
          {mgr && <form action={addService.bind(null, id)} className="mb-3 grid gap-2 sm:grid-cols-3" data-form-entretien>
            <Field label="Date"><Input name="service_on" type="date" defaultValue={todayISO()} /></Field><Field label="Nature"><Select name="kind">{Object.entries(SERVICE_KIND).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Field><Field label="Compteur"><Input name="odometer" type="number" min={0} /></Field>
            <Field label="Coût (FCFA)"><Input name="cost" type="number" min={0} /></Field><Field label="Garage"><Input name="garage" /></Field><Field label="Détail"><Input name="description" /></Field><div><Button variant="secondary">Ajouter</Button></div></form>}
          <Table head={["Date", "Nature", "Compteur", "Coût", "Garage"]}>{(serv ?? []).map((x) => <tr key={x.id} data-entretien={x.kind}><Td className="text-sm">{dateFr(x.service_on)}</Td><Td className="text-sm">{SERVICE_KIND[x.kind]}</Td><Td className="tabular-nums">{x.odometer ?? ""}</Td><Td className="tabular-nums">{fcfa(x.cost)}</Td><Td className="text-sm">{x.garage}</Td></tr>)}</Table>
        </Card>
      </div>
      <Card title="Missions" className="mt-6">
        <Table head={["N°", "Départ", "Objet", "Conducteur", "Km", "État"]}>{ts.map((t) => <tr key={t.id}><Td className="font-mono text-sm">{t.number}</Td><Td className="text-sm">{dateTimeFr(t.departure_at)}</Td><Td className="text-sm">{t.purpose}{t.destination ? ` → ${t.destination}` : ""}</Td><Td className="text-sm">{t.driver?.full_name}</Td><Td className="tabular-nums">{t.odometer_in != null && t.odometer_out != null ? t.odometer_in - t.odometer_out : ""}</Td><Td>{t.status === "en_cours" ? <Badge tone="info">En cours</Badge> : t.status === "termine" ? "Terminée" : "Annulée"}</Td></tr>)}</Table>
      </Card>
    </>
  );
}
