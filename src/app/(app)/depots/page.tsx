import Link from "next/link";
import { Badge, Button, Card, Field, Input, Notice, PageHeader, Select, Table, Td } from "@/components/ui";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, fcfa, fullName } from "@/lib/format";
import { addDeposit } from "./actions";

export const metadata = { title: "Dépôts de valeurs et objets" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requireRole(["admin", "accueil", "infirmier", "medecin", "direction", "caisse"]);
  const sp = await searchParams;
  const supabase = await createClient();
  const { data } = await supabase.from("patient_valuables").select("id, number, kind, items, cash_amount, location, deposited_at, returned_at, patient:patients(first_name, last_name, file_number, deceased_at), admission:admissions(status)")
    .order("deposited_at", { ascending: false }).limit(300);
  type D = { id: string; number: string; kind: string; items: string; cash_amount: number; location: string | null; deposited_at: string; returned_at: string | null; patient: { first_name: string; last_name: string; file_number: string; deceased_at: string | null } | null; admission: { status: string } | null };
  const ds = (data ?? []) as unknown as D[];
  const open = ds.filter((d) => !d.returned_at);
  const toReturn = open.filter((d) => d.admission && d.admission.status !== "en_cours");
  return (
    <>
      <PageHeader title="Dépôts de valeurs et objets" subtitle="Valeurs confiées à l'admission avec reçu, objets trouvés, restitution signée" actions={<Link className="text-sm text-primary" href="/accompagnants">Accompagnants et visiteurs</Link>} />
      {sp.erreur && <Notice tone="danger"><span data-erreur>{sp.erreur}</span></Notice>}
      {toReturn.length > 0 && <Notice tone="warn"><span data-a-restituer>{toReturn.length} dépôt(s) de patients sortis ou décédés restent à restituer.</span></Notice>}
      <Card title="Nouveau dépôt" className="mb-6">
        <form action={addDeposit} className="grid gap-2 sm:grid-cols-3" data-form-depot>
          <Field label="N° de dossier du patient"><Input name="file_number" required /></Field>
          <Field label="Nature"><Select name="kind" defaultValue="valeurs"><option value="valeurs">Valeurs confiées par le patient</option><option value="objet_trouve">Objet trouvé</option></Select></Field>
          <Field label="Somme en espèces (FCFA)"><Input name="cash_amount" inputMode="numeric" defaultValue="0" /></Field>
          <Field label="Inventaire des objets" className="sm:col-span-3"><Input name="items" required placeholder="Téléphone, montre, bague, pièce d'identité…" /></Field>
          <Field label="Lieu de conservation"><Input name="location" placeholder="Coffre de l'accueil" /></Field>
          <Field label="Témoin"><Input name="witness" /></Field>
          <div className="flex items-end"><Button>Enregistrer et imprimer le reçu</Button></div>
        </form>
      </Card>
      <Table head={["N°", "Date", "Patient", "Objets", "Espèces", "État"]} empty="Aucun dépôt.">
        {ds.map((d) => (
          <tr key={d.id} data-depot={d.number}><Td><Link className="font-semibold text-primary" href={`/depots/${d.id}`}>{d.number}</Link></Td><Td>{dateFr(d.deposited_at)}</Td><Td>{d.patient ? fullName(d.patient) : ""}</Td><Td className="text-sm">{d.kind === "objet_trouve" ? "Objet trouvé : " : ""}{d.items}</Td><Td>{d.cash_amount ? fcfa(d.cash_amount) : ""}</Td>
            <Td>{d.returned_at ? <Badge tone="ok">Restitué le {dateFr(d.returned_at)}</Badge> : <Badge tone={d.admission && d.admission.status !== "en_cours" ? "warn" : "info"}>En dépôt</Badge>}</Td></tr>))}
      </Table>
    </>
  );
}
