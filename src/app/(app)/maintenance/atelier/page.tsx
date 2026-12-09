import Link from "next/link";
import { Badge, Card, Field, Input, Notice, PageHeader, Select, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { MaintenanceNav } from "../nav";
import { saveWorkshop } from "./actions";

export const metadata = { title: "Atelier biomédical" };

export default async function Page({ searchParams }: {
  searchParams: Promise<{ equipement?: string; erreur?: string; ok?: string }>;
}) {
  const staff = await requireRole(["admin", "technique", "direction", "qualite"]);
  const sp = await searchParams;
  const db = await createClient();
  const id = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(sp.equipement ?? "") ? sp.equipement! : "";
  const [equipment, tools, documents, measurements] = await Promise.all([
    id ? db.from("equipment").select("id, name, inventory_number").eq("id", id).maybeSingle() : { data: null, error: null },
    db.from("maintenance_tools").select("*").order("code"),
    id ? db.from("maintenance_documents").select("id, title, revision, recorded_at, sha256").eq("equipment_id", id).order("recorded_at", { ascending: false })
      : { data: [], error: null },
    id ? db.from("maintenance_measurements").select("*").eq("equipment_id", id).order("recorded_at", { ascending: false }).limit(100)
      : db.from("maintenance_measurements").select("*").eq("out_of_range", true).order("recorded_at", { ascending: false }).limit(100),
  ]);
  const write = can(staff, ["admin", "technique"]);
  const today = new Date().toISOString().slice(0, 10);
  const available = (tools.data ?? []).filter((tool) => tool.status === "disponible" && tool.calibration_due && tool.calibration_due >= today);
  return <>
    <PageHeader title="Atelier biomédical" subtitle={equipment.data ? `${equipment.data.inventory_number} · ${equipment.data.name}` : "Instruments de dépannage et anomalies de mesure"}
      actions={<Link className="text-primary" href={equipment.data ? `/maintenance/equipements/${id}` : "/maintenance/equipements"}>{equipment.data ? "Retour à l’équipement" : "Parc des équipements"}</Link>} />
    <MaintenanceNav current="/maintenance/atelier" />
    {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
    {sp.ok && <Notice tone="ok">Enregistrement effectué.</Notice>}
    {[equipment, tools, documents, measurements].some((result) => result.error) && <Notice tone="danger">Une partie de l’atelier est indisponible.</Notice>}
    <div className="grid gap-5">
      {equipment.data && <Card title="Documentation technique">
        <Table head={["Document", "Révision", "Date de dépôt"]} empty="Aucun document technique.">
          {(documents.data ?? []).map((doc) => <tr key={doc.id}>
            <Td><Link className="text-primary underline" href={`/maintenance/atelier/document/${doc.id}`}>{doc.title}</Link></Td>
            <Td>{doc.revision}</Td><Td>{doc.recorded_at.slice(0, 10)}</Td>
          </tr>)}
        </Table>
        {write && <form action={saveWorkshop} className="mt-3 flex flex-wrap items-end gap-3">
          <input type="hidden" name="operation" value="document" /><input type="hidden" name="equipment" value={id} />
          <Field label="Intitulé"><Input name="title" required maxLength={180} /></Field>
          <Field label="Révision"><Input name="revision" required maxLength={40} /></Field>
          <Field label="PDF (800 ko maximum)"><Input name="pdf" type="file" accept="application/pdf" required /></Field>
          <Submit>Déposer</Submit>
        </form>}
      </Card>}
      <Card title={equipment.data ? "Mesures et anomalies" : "Mesures hors limites"}>
        <Table head={["Date", "Mesure", "Limites", "Instrument", "Résultat"]} empty="Aucune mesure dans cette vue.">
          {(measurements.data ?? []).map((row) => <tr key={row.id}>
            <Td>{row.recorded_at.slice(0, 16).replace("T", " ")}</Td>
            <Td><Link className="text-primary underline" href={`/maintenance/atelier?equipement=${row.equipment_id}`}>{row.label}</Link> · {row.value} {row.unit}</Td>
            <Td>{row.lower_limit ?? "—"} / {row.upper_limit ?? "—"}</Td><Td>{row.tool_code}<div className="text-xs">{row.calibration_reference}</div></Td>
            <Td><Badge tone={row.out_of_range ? "danger" : "ok"}>{row.out_of_range ? "Hors limites" : "Dans les limites"}</Badge>
              {row.out_of_range && write && <Link className="ml-2 text-primary underline"
                href={`/maintenance/signaler?eq=${row.equipment_id}`}>Signaler une panne</Link>}</Td>
          </tr>)}
        </Table>
        {equipment.data && write && <form action={saveWorkshop} className="mt-3 flex flex-wrap items-end gap-3">
          <input type="hidden" name="operation" value="measurement" /><input type="hidden" name="equipment" value={id} />
          <Field label="Contrôle"><Input name="label" required /></Field>
          <Field label="Instrument étalonné"><Select name="tool" required><option value="">Choisir</option>
            {available.map((tool) => <option key={tool.id} value={tool.id}>{tool.code} · {tool.name}</option>)}</Select></Field>
          <Field label="Valeur"><Input name="value" type="number" step="any" required /></Field>
          <Field label="Unité"><Input name="unit" required maxLength={24} /></Field>
          <Field label="Limite basse"><Input name="lower" type="number" step="any" /></Field>
          <Field label="Limite haute"><Input name="upper" type="number" step="any" /></Field>
          <Submit>Consigner la mesure</Submit>
        </form>}
      </Card>
      <Card title="Instruments de dépannage et de mesure">
        <Table head={["Instrument", "Série", "État et étalonnage"]} empty="Aucun instrument enregistré.">
          {(tools.data ?? []).map((tool) => <tr key={tool.id}>
            <Td>{tool.code} · {tool.name}</Td><Td>{tool.serial_number ?? "—"}</Td>
            <Td>{tool.status} · {tool.calibration_due ? `Échéance ${tool.calibration_due}` : "Sans échéance renseignée"}
              {tool.calibration_due && tool.calibration_due < today && <Badge tone="warn">Étalonnage expiré</Badge>}
              {write && <details className="mt-1"><summary>Modifier le statut ou l’étalonnage</summary>
                <form action={saveWorkshop} className="mt-2 flex flex-wrap items-end gap-2">
                  <input type="hidden" name="operation" value="calibration" /><input type="hidden" name="tool" value={tool.id} /><input type="hidden" name="equipment" value={id} />
                  <Field label="État"><Select name="status" defaultValue={tool.status}><option value="disponible">Disponible</option><option value="indisponible">Indisponible</option><option value="reforme">Réformé</option></Select></Field>
                  <Field label="Échéance"><Input name="due" type="date" defaultValue={tool.calibration_due ?? ""} /></Field>
                  <Field label="Certificat"><Input name="reference" defaultValue={tool.calibration_reference ?? ""} /></Field>
                  <Submit variant="secondary">Enregistrer</Submit>
                </form>
              </details>}
            </Td>
          </tr>)}
        </Table>
        {write && <form action={saveWorkshop} className="mt-3 flex flex-wrap items-end gap-3">
          <input type="hidden" name="operation" value="tool" /><input type="hidden" name="equipment" value={id} />
          <Field label="Code atelier"><Input name="code" required /></Field>
          <Field label="Instrument"><Input name="name" placeholder="Multimètre, analyseur, simulateur" required /></Field>
          <Field label="Numéro de série"><Input name="serial" /></Field>
          <Field label="Échéance d’étalonnage"><Input name="due" type="date" /></Field>
          <Field label="Référence du certificat"><Input name="reference" /></Field>
          <Submit>Ajouter l’instrument</Submit>
        </form>}
      </Card>
    </div>
  </>;
}
