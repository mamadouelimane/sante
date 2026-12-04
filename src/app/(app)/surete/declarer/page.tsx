import { Button, Card, Field, Input, Notice, PageHeader, Select, Textarea } from "@/components/ui";
import { can, getStaff } from "@/lib/session";
import { SEC_KIND, SEVERITY } from "@/lib/surete";
import { SureteNav } from "../nav";
import { declareIncident } from "../actions";

export const metadata = { title: "Déclarer un incident de sûreté" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await getStaff();
  const sp = await searchParams;
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="Déclarer un incident de sûreté" subtitle="Agression, vol, intrusion, dégradation, fugue, objet suspect : tout agent peut déclarer" />
      {can(staff, ["admin", "direction", "technique", "accueil"]) && <SureteNav current="/surete/declarer" />}
      {sp.numero && <Notice tone="ok"><span data-numero>Incident {sp.numero} enregistré.</span> La direction et la sécurité en sont informées par le registre.</Notice>}
      {sp.erreur && <Notice tone="danger"><span data-erreur>{sp.erreur}</span></Notice>}
      <Notice tone="info">En cas de danger immédiat, alertez d&apos;abord le poste de garde et, si besoin, la police (17) ou les sapeurs-pompiers (18).</Notice>
      <Card>
        <form action={declareIncident} className="flex flex-col gap-3" data-form-incident>
          <div className="grid gap-2 sm:grid-cols-3">
            <Field label="Nature"><Select name="kind" defaultValue="agression_verbale">{Object.entries(SEC_KIND).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
            <Field label="Gravité"><Select name="severity" defaultValue="mineur">{Object.entries(SEVERITY).map(([k, [v]]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
            <Field label="Date et heure"><Input name="occurred_at" type="datetime-local" /></Field>
          </div>
          <Field label="Lieu"><Input name="location" required /></Field>
          <Field label="Description des faits"><Textarea name="description" rows={4} required /></Field>
          <Field label="Personnes impliquées (sans données de santé)"><Input name="persons" /></Field>
          <div className="flex flex-wrap gap-4 text-sm"><label><input type="checkbox" name="staff_victim" /> Un agent de l&apos;hôpital est victime</label><label><input type="checkbox" name="injured" /> Il y a des blessés</label><label><input type="checkbox" name="police_called" /> La police a été appelée</label></div>
          <div><Button>Déclarer</Button></div>
        </form>
      </Card>
    </div>
  );
}
