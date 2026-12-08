import Link from "next/link";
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
  const [{ data: sups }, { data: performance, error: performanceError }, { data: set }] = await Promise.all([
    supabase.from("suppliers").select("id, name, ninea, phone, email").order("name"),
    supabase.rpc("supplier_purchase_performance"),
    supabase.from("purchase_settings").select("approval_threshold, invoice_tolerance").maybeSingle(),
  ]);
  type Performance = { supplier_id: string; orders: number; ordered_amount: number; due_orders: number; on_time_orders: number; overdue_open: number };
  const bySupplier = new Map(((performance ?? []) as Performance[]).map((row) => [row.supplier_id, row]));
  return (
    <>
      <PageHeader title="Fournisseurs" subtitle="Référentiel partagé avec la comptabilité" />
      <PurchasingNav current="/achats/fournisseurs" full />
      {sp.ok && <Notice tone="ok">{sp.ok === "parametres" ? "Paramètres enregistrés." : "Fournisseur ajouté."}</Notice>}
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          {performanceError && <Notice tone="danger">Les indicateurs fournisseurs sont indisponibles.</Notice>}
          <p className="mb-3 text-sm text-muted">
            Historique des commandes transmises. La ponctualité mesure les commandes livrées intégralement à la date promise sur les commandes datées déjà échues ou intégralement livrées.
          </p>
          <Table head={["Fournisseur", "NINEA", "Contact", "Commandes", "Montant commandé", "Livrées à temps", "En retard et ouvertes"]} empty="Aucun fournisseur.">
            {(sups ?? []).map((supplier) => {
              const metrics = bySupplier.get(supplier.id);
              const punctuality = metrics && Number(metrics.due_orders) > 0
                ? `${metrics.on_time_orders}/${metrics.due_orders} (${Math.round(100 * metrics.on_time_orders / metrics.due_orders)} %)`
                : "—";
              return (
                <tr key={supplier.id} data-supplier={supplier.name}>
                  <Td><Link className="font-semibold text-primary" href={`/achats/fournisseurs/${supplier.id}`}>{supplier.name}</Link></Td>
                  <Td>{supplier.ninea ?? "—"}</Td>
                  <Td className="text-sm">{[supplier.phone, supplier.email].filter(Boolean).join(" · ") || "—"}</Td>
                  <Td>{performanceError ? "—" : metrics?.orders ?? 0}</Td>
                  <Td className="tabular-nums">{performanceError ? "—" : fcfa(metrics?.ordered_amount ?? 0)}</Td>
                  <Td>{punctuality}</Td>
                  <Td>{performanceError ? "—" : metrics?.overdue_open ?? 0}</Td>
                </tr>
              );
            })}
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
