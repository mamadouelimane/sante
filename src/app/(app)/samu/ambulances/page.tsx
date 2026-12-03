import Link from "next/link";
import { Badge, Card, Field, Input, Notice, PageHeader, Select, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { GeoButton } from "@/components/geo-button";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { AMB_KIND, AMB_STATUS, minutes, osm } from "@/lib/samu";
import { saveAmbulance, sendPosition } from "../actions";

export const metadata = { title: "Ambulances" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const me = await requireRole(["admin", "medecin", "infirmier", "accueil", "direction", "technique"]);
  const sp = await searchParams;
  const write = can(me, ["admin", "medecin", "infirmier", "accueil", "technique"]);
  const supabase = await createClient();
  const { data } = await supabase.from("ambulances").select("*").order("active", { ascending: false }).order("call_sign");
  return (
    <>
      <PageHeader title="Ambulances" subtitle="Flotte, équipages, disponibilité et position" actions={<><Link href="/samu/disponibilite" className="text-sm font-semibold text-primary">Disponibilité et délais</Link><Link href="/samu" className="text-sm text-primary">← Régulation</Link></>} />
      {sp.ok === "1" && <Notice tone="ok">Ambulance enregistrée.</Notice>}
      {sp.ok === "position" && <Notice tone="ok">Position mise à jour.</Notice>}
      {sp.erreur && <Notice tone="danger"><span data-erreur>{sp.erreur}</span></Notice>}
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <Table head={["Indicatif", "Type", "Équipage", "État", "Position", ""]} empty="Aucune ambulance.">
            {(data ?? []).map((a) => (
              <tr key={a.id} data-ambulance={a.call_sign} className={a.active ? "" : "opacity-60"}>
                <Td><b>{a.call_sign}</b><div className="text-xs text-muted">{a.plate ?? ""}</div></Td>
                <Td className="text-sm">{AMB_KIND[a.kind]}</Td>
                <Td className="text-sm">{a.crew ?? "—"}</Td>
                <Td>{a.active ? <Badge tone={AMB_STATUS[a.status].tone}>{AMB_STATUS[a.status].label}</Badge> : <Badge>Retirée</Badge>}</Td>
                <Td className="text-xs">{a.lat !== null ? <a className="text-primary underline" href={osm(Number(a.lat), Number(a.lng))} target="_blank" rel="noopener noreferrer">il y a {minutes(a.position_at)} min</a> : "—"}
                  {write && a.active && <form action={sendPosition.bind(null, a.id, "/samu/ambulances")} className="mt-1"><GeoButton label="Ma position" /></form>}</Td>
                <Td>{write && a.active && a.status !== "engagee" && (
                  <form action={saveAmbulance}>
                    <input type="hidden" name="id" value={a.id} />
                    <input type="hidden" name="status" value={a.status === "disponible" ? "indisponible" : "disponible"} />
                    <button className="text-sm font-semibold text-primary">{a.status === "disponible" ? "Rendre indisponible" : "Rendre disponible"}</button>
                  </form>
                )}</Td>
              </tr>
            ))}
          </Table>
        </div>
        {write && (
          <Card title="Nouvelle ambulance">
            <form action={saveAmbulance} className="flex flex-col gap-3" data-nouvelle-ambulance>
              <Field label="Indicatif"><Input name="call_sign" required placeholder="AMB-1" /></Field>
              <Field label="Immatriculation"><Input name="plate" /></Field>
              <Field label="Type"><Select name="kind">{Object.entries(AMB_KIND).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Field>
              <Field label="Équipage"><Input name="crew" placeholder="Dr Ba, inf. Sow, chauffeur Ndiaye" /></Field>
              <Submit>Ajouter</Submit>
            </form>
          </Card>
        )}
      </div>
    </>
  );
}
