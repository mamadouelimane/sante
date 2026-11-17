import { Button, Card, Field, Input, Notice, PageHeader, Table, Td } from "@/components/ui";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { fcfa } from "@/lib/format";
import { PURCHASING, PURCHASING_VIEW } from "@/lib/types";
import { PurchasingNav } from "../nav";
import { addSupplier, saveSettings } from "../actions";

export const metadata = { title: "Fournisseurs" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(PURCHASING_VIEW);
  const sp = await searchParams;
  const supabase = await createClient();
  const [{ data: sups }, { data: orders }, { data: set }] = await Promise.all([
    supabase.from("suppliers").select("id, name, ninea, phone, email").order("name"),
    supabase.from("purchase_orders").select("supplier_id, total, status").neq("status", "annule"),
    supabase.from("purchase_settings").select("approval_threshold, invoice_tolerance").maybeSingle(),
  ]);
  const vol = (id: string) => (orders ?? []).filter((o) => o.supplier_id === id);
  return (
    <>
      <PageHeader title="Fournisseurs" subtitle="Référentiel partagé avec la comptabilité" />
      <PurchasingNav current="/achats/fournisseurs" full />
      {sp.ok && <Notice tone="ok">{sp.ok === "parametres" ? "Paramètres enregistrés." : "Fournisseur ajouté."}</Notice>}
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <Table head={["Fournisseur", "NINEA", "Contact", "Commandes", "Montant commandé"]} empty="Aucun fournisseur.">
            {(sups ?? []).map((s) => (
              <tr key={s.id} data-supplier={s.name}><Td className="font-semibold">{s.name}</Td><Td>{s.ninea ?? "—"}</Td><Td className="text-sm">{[s.phone, s.email].filter(Boolean).join(" · ") || "—"}</Td>
                <Td>{vol(s.id).length}</Td><Td className="tabular-nums">{fcfa(vol(s.id).reduce((t, o) => t + Number(o.total), 0))}</Td></tr>))}
          </Table>
        </div>
        <div className="space-y-6">
          {can(staff, PURCHASING) && (
            <Card title="Ajouter un fournisseur">
              <form action={addSupplier} className="grid gap-3">
                <Field label="Raison sociale"><Input name="name" required /></Field>
                <Field label="NINEA"><Input name="ninea" /></Field>
                <Field label="Téléphone"><Input name="phone" /></Field>
                <Field label="Courriel"><Input name="email" type="email" /></Field>
                <Field label="Adresse"><Input name="address" /></Field>
                <Button data-add-supplier>Ajouter</Button>
              </form>
            </Card>)}
          {can(staff, ["admin"]) && (
            <Card title="Règles d'achat">
              <form action={saveSettings} className="grid gap-3">
                <Field label="Visa de la direction au-delà de (FCFA)"><Input name="approval_threshold" inputMode="numeric" defaultValue={set?.approval_threshold ?? 1000000} /></Field>
                <Field label="Écart toléré facture / réception (%)"><Input name="invoice_tolerance" inputMode="decimal" defaultValue={set?.invoice_tolerance ?? 1} /></Field>
                <Button variant="secondary" data-save-settings>Enregistrer</Button>
              </form>
            </Card>)}
        </div>
      </div>
    </>
  );
}
