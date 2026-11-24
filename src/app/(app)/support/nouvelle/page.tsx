import { Card, Field, Input, Notice, PageHeader, Select, Textarea } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, getStaff } from "@/lib/session";
import { CATEGORY, PRIORITY } from "@/lib/support";
import { openTicket } from "../actions";

export const metadata = { title: "Nouvelle demande d'assistance" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await getStaff();
  const sp = await searchParams;
  return (
    <>
      <PageHeader title="Nouvelle demande d'assistance" />
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      <Card className="max-w-2xl">
        <form action={openTicket} className="flex flex-col gap-4" data-ticket-form>
          <input type="hidden" name="page" value={sp.page ?? ""} />
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Catégorie"><Select name="category" defaultValue="erreur">{Object.entries(CATEGORY).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
            <Field label="Priorité" hint="Critique : activité de soins bloquée (administrateur ou direction)">
              <Select name="priority" defaultValue="normale">{Object.entries(PRIORITY).filter(([k]) => k !== "critique" || can(staff, ["admin", "direction"])).map(([k, p]) => <option key={k} value={k}>{p.label} — {p.sla}</option>)}</Select></Field>
          </div>
          <Field label="Objet"><Input name="subject" required minLength={3} maxLength={200} placeholder="Impossible d'imprimer la facture" /></Field>
          <Field label="Description" hint="Ce que vous faisiez, ce qui s'est passé, le message affiché. Ne mettez pas d'informations médicales sur un patient."><Textarea name="description" required rows={6} /></Field>
          {sp.page && <p className="text-xs text-muted">Page concernée : {sp.page}</p>}
          <Submit className="w-fit">Envoyer la demande</Submit>
        </form>
      </Card>
    </>
  );
}
