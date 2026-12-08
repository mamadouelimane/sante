import { notFound } from "next/navigation";
import { Badge, Card, Field, Input, LinkButton, Notice, PageHeader, Select, Table, Td, Textarea } from "@/components/ui";
import { Submit } from "@/components/submit";
import { dateFr, dateTimeFr, todayISO } from "@/lib/format";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { PURCHASING_VIEW } from "@/lib/types";
import { recordQualification } from "../actions";

const FAMILIES: Record<string, string> = {
  medicaments: "Médicaments", dispositifs: "Dispositifs médicaux", equipements: "Équipements",
  services: "Services", autres: "Autres fournitures",
};
const DECISIONS: Record<string, string> = {
  qualifie: "Qualifié", conditionnel: "Sous conditions", suspendu: "Suspendu", refuse: "Refusé",
};

export default async function Page({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ erreur?: string }>;
}) {
  const [staff, { id }, filters] = await Promise.all([requireRole(PURCHASING_VIEW), params, searchParams]);
  const db = await createClient();
  const [{ data: supplier, error: supplierError }, { data, error }] = await Promise.all([
    db.from("suppliers").select("name,ninea").eq("clinic_id", staff.clinic_id).eq("id", id).maybeSingle(),
    db.from("supplier_qualifications").select("id,family,decision,valid_until,evidence,decided_at")
      .eq("clinic_id", staff.clinic_id).eq("supplier_id", id).order("id", { ascending: false }).limit(100),
  ]);
  if (supplierError) throw new Error("Impossible de charger le fournisseur.");
  if (!supplier) notFound();
  const records = data ?? [];
  const today = todayISO();
  const latest = new Set<string>();

  return (
    <>
      <PageHeader title={supplier.name} subtitle="Décisions de qualification par famille"
        actions={<LinkButton href="/achats/fournisseurs" variant="secondary">Fournisseurs</LinkButton>} />
      {filters.erreur && <Notice tone="danger">{filters.erreur}</Notice>}
      {error ? <Notice tone="danger">L’historique des qualifications est indisponible.</Notice> : (
        <Table head={["Famille", "Décision", "Validité", "Justificatifs et motif", "Date"]} empty="Aucune décision enregistrée.">
          {records.map((row) => {
            const current = !latest.has(row.family);
            latest.add(row.family);
            const expired = current && row.valid_until && row.valid_until < today;
            return (
              <tr key={row.id}>
                <Td>{FAMILIES[row.family]}</Td>
                <Td><Badge tone={expired ? "warn" : "neutral"}>{DECISIONS[row.decision]}{expired ? " — expiré" : ""}</Badge>
                  <div className="text-xs text-muted">{current ? "Dernière décision" : "Historique"}</div></Td>
                <Td>{row.valid_until ? dateFr(row.valid_until) : "—"}</Td>
                <Td>{row.evidence}</Td><Td>{dateTimeFr(row.decided_at)}</Td>
              </tr>
            );
          })}
        </Table>
      )}
      {!error && can(staff, ["admin", "direction"]) && (
        <Card title="Enregistrer une décision" className="mt-6">
          <form action={recordQualification.bind(null, id)} className="grid gap-3 sm:grid-cols-2">
            <Field label="Famille"><Select name="family" required>{Object.entries(FAMILIES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
            <Field label="Décision"><Select name="decision" required>{Object.entries(DECISIONS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
            <Field label="Date de validité (qualification ou conditions)"><Input type="date" name="until" min={today} /></Field>
            <Field label="Références des justificatifs et motif" className="sm:col-span-2"><Textarea name="evidence" minLength={5} maxLength={500} required /></Field>
            <div><Submit>Enregistrer</Submit></div>
          </form>
        </Card>
      )}
    </>
  );
}
