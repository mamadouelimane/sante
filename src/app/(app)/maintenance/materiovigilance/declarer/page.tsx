import Link from "next/link";
import { Button, Card, Field, Input, Notice, PageHeader, Select, Textarea } from "@/components/ui";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { CONSEQUENCE } from "@/lib/materiovigilance";
import { declareIncident } from "../../vigilance-actions";

export const metadata = { title: "Déclarer un incident de matériovigilance" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "technique", "qualite", "medecin", "infirmier", "pharmacie", "labo", "imagerie"]);
  const sp = await searchParams;
  const supabase = await createClient();
  const { data: eqs } = await supabase.from("equipment").select("id, name, inventory_number, location").neq("status", "reforme").order("name");
  return (
    <>
      <PageHeader title="Déclarer un incident de matériovigilance" subtitle="Un dispositif médical (appareil, consommable, implant) a causé ou failli causer un incident : déclarez-le, même sans conséquence. La qualité et l'équipe technique sont prévenues."
        actions={can(staff, ["admin", "technique", "qualite", "direction"]) ? <Link className="text-sm text-primary" href="/maintenance/materiovigilance">← Matériovigilance</Link> : null} />
      {sp.ok && <Notice tone="ok"><span data-declare>Incident {sp.ok} déclaré. Merci : la qualité et l&apos;équipe technique vont l&apos;analyser.</span></Notice>}
      {sp.erreur && <Notice tone="danger"><span data-erreur>{sp.erreur}</span></Notice>}
      <Card>
        <form action={declareIncident} className="grid gap-3 sm:grid-cols-2" data-form-incident>
          <Field label="Équipement du parc"><Select name="equipment_id" defaultValue=""><option value="">— (consommable ou dispositif non inventorié)</option>{(eqs ?? []).map((e) => <option key={e.id} value={e.id}>{e.name}{e.inventory_number ? ` (${e.inventory_number})` : ""}{e.location ? ` — ${e.location}` : ""}</option>)}</Select></Field>
          <Field label="ou dispositif"><Input name="device_name" placeholder="Cathéter, seringue, implant…" /></Field>
          <Field label="Fabricant"><Input name="manufacturer" /></Field>
          <Field label="N° de lot"><Input name="lot_number" /></Field>
          <Field label="Date et heure"><Input name="occurred_at" type="datetime-local" /></Field>
          <Field label="Lieu"><Input name="location" /></Field>
          <Field label="Description de l'incident" className="sm:col-span-2"><Textarea name="description" rows={4} required /></Field>
          <Field label="Conséquence"><Select name="consequence" defaultValue="aucune">{Object.entries(CONSEQUENCE).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</Select></Field>
          <div className="flex flex-col justify-end gap-2 text-sm">
            <label className="flex items-center gap-2"><input type="checkbox" name="patient_involved" /> Un patient était concerné</label>
            <label className="flex items-center gap-2"><input type="checkbox" name="device_withdrawn" /> Équipement retiré du service (mis hors service)</label>
          </div>
          <div><Button>Déclarer</Button></div>
        </form>
      </Card>
    </>
  );
}
