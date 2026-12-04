import { Badge, Button, Card, Field, Input, Notice, PageHeader, Select, Table, Td } from "@/components/ui";
import { PrintButton } from "@/components/print-button";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateTimeFr } from "@/lib/format";
import { FleetNav } from "../nav";
import { endTrip, startTrip } from "../actions";

export const metadata = { title: "Ordres de mission" };
type T = { id: string; number: string; purpose: string; destination: string | null; departure_at: string; return_at: string | null; odometer_out: number | null; odometer_in: number | null; status: string; vehicle: { plate: string }; driver: { full_name: string } | null };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "direction", "technique", "achats", "comptable", "medecin", "infirmier", "accueil"]);
  const sp = await searchParams;
  const mgr = can(staff, ["admin", "direction", "technique"]);
  const supabase = await createClient();
  const [{ data }, { data: vs }, { data: ds }] = await Promise.all([
    supabase.from("vehicle_trips").select("id, number, purpose, destination, departure_at, return_at, odometer_out, odometer_in, status, vehicle:vehicles(plate), driver:vehicle_drivers(full_name)").order("departure_at", { ascending: false }).limit(100),
    supabase.from("vehicles").select("id, plate, kind, status").eq("status", "disponible").order("plate"),
    supabase.from("vehicle_drivers").select("id, full_name").eq("active", true).order("full_name"),
  ]);
  const ts = (data ?? []) as unknown as T[];
  return (
    <>
      <PageHeader title="Ordres de mission" subtitle="Sortie d'un véhicule : objet, conducteur, kilométrage au départ et au retour" actions={<PrintButton />} />
      <FleetNav current="/parc/missions" />
      {sp.ok && <Notice tone="ok">Enregistré.</Notice>}
      {sp.erreur && <Notice tone="danger"><span data-erreur>{sp.erreur}</span></Notice>}
      {mgr && (
        <Card title="Nouvel ordre de mission" className="mb-6 print:hidden">
          <form action={startTrip} className="grid gap-2 sm:grid-cols-5" data-form-mission>
            <Field label="Véhicule disponible"><Select name="vehicle_id">{(vs ?? []).map((v) => <option key={v.id} value={v.id}>{v.plate}</option>)}</Select></Field>
            <Field label="Conducteur"><Select name="driver_id" defaultValue=""><option value="">—</option>{(ds ?? []).map((d) => <option key={d.id} value={d.id}>{d.full_name}</option>)}</Select></Field>
            <Field label="Objet"><Input name="purpose" required /></Field><Field label="Destination"><Input name="destination" /></Field>
            <Field label="Compteur au départ"><Input name="odometer_out" type="number" min={0} placeholder="compteur connu" /></Field><div><Button>Autoriser la sortie</Button></div>
          </form>
        </Card>)}
      <Table head={["N°", "Véhicule", "Conducteur", "Objet", "Départ", "Retour", "Km", ""]}>
        {ts.map((t) => (
          <tr key={t.id} data-mission={t.number}><Td className="font-mono text-sm">{t.number}</Td><Td className="font-mono text-sm">{t.vehicle.plate}</Td><Td className="text-sm">{t.driver?.full_name ?? "—"}</Td><Td className="text-sm">{t.purpose}{t.destination ? ` → ${t.destination}` : ""}</Td>
            <Td className="text-sm">{dateTimeFr(t.departure_at)}</Td><Td className="text-sm">{t.return_at ? dateTimeFr(t.return_at) : ""}</Td><Td className="tabular-nums">{t.odometer_in != null && t.odometer_out != null ? t.odometer_in - t.odometer_out : ""}</Td>
            <Td>{t.status === "en_cours" ? (mgr ? <form action={endTrip.bind(null, t.id)} className="flex gap-1 print:hidden"><input name="odometer_in" type="number" placeholder={`≥ ${t.odometer_out ?? 0}`} className="w-24 rounded border border-line px-1" aria-label="Compteur au retour" /><button className="text-xs text-primary underline">Retour</button></form> : <Badge tone="info">En cours</Badge>) : t.status === "termine" ? <Badge tone="ok">Terminée</Badge> : "Annulée"}</Td></tr>))}
      </Table>
    </>
  );
}
