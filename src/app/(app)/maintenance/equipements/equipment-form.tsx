import { Field, Input, Select, Textarea } from "@/components/ui";
import { CRITICALITY, EQ_CATEGORY } from "@/lib/labels";

type E = Record<string, string | number | null | undefined>;
export function EquipmentFields({ e = {}, wards, contracts, departments = [] }: { e?: E; wards: { id: string; name: string }[]; contracts: { id: string; provider: string; ends_on: string }[]; departments?: { id: string; name: string }[] }) {
  const v = (k: string) => (e[k] ?? "") as string;
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <Field label="Nom *"><Input name="name" required defaultValue={v("name")} placeholder="Ex. : Concentrateur d'oxygène 10 L" /></Field>
      <Field label="N° d'inventaire" hint="Laissez vide pour une numérotation automatique."><Input name="inventory_number" defaultValue={v("inventory_number")} /></Field>
      <Field label="Catégorie"><Select name="category" defaultValue={v("category") || "biomedical"}>{Object.entries(EQ_CATEGORY).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Field>
      <Field label="Criticité" hint="Vital : sa panne met un patient en danger (respirateur, oxygène, défibrillateur…)."><Select name="criticality" defaultValue={String(e.criticality ?? 2)}>{[1, 2, 3].map((n) => <option key={n} value={n}>{CRITICALITY[n]}</option>)}</Select></Field>
      <Field label="Marque"><Input name="brand" defaultValue={v("brand")} /></Field>
      <Field label="Modèle"><Input name="model" defaultValue={v("model")} /></Field>
      <Field label="N° de série"><Input name="serial_number" defaultValue={v("serial_number")} /></Field>
      <Field label="Fournisseur"><Input name="supplier" defaultValue={v("supplier")} /></Field>
      <Field label="Service rattaché (centre de coûts)"><Select name="department_id" defaultValue={v("department_id")}><option value="">—</option>{departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</Select></Field>
      <Field label="Unité"><Select name="ward_id" defaultValue={v("ward_id")}><option value="">—</option>{wards.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}</Select></Field>
      <Field label="Emplacement"><Input name="location" defaultValue={v("location")} placeholder="Ex. : Réanimation, box 2" /></Field>
      <Field label="Mise en service"><Input name="acquired_on" type="date" defaultValue={v("acquired_on")} /></Field>
      <Field label="Prix d'achat (FCFA)"><Input name="purchase_price" type="number" min={0} defaultValue={v("purchase_price")} /></Field>
      <Field label="Garantie jusqu'au"><Input name="warranty_until" type="date" defaultValue={v("warranty_until")} /></Field>
      <Field label="Durée de vie (années)"><Input name="lifetime_years" type="number" min={1} max={50} defaultValue={v("lifetime_years")} /></Field>
      <Field label="Contrat de maintenance"><Select name="contract_id" defaultValue={v("contract_id")}><option value="">Aucun</option>{contracts.map((c) => <option key={c.id} value={c.id}>{c.provider} (jusqu&apos;au {c.ends_on})</option>)}</Select></Field>
      <Field label="Remarques" className="sm:col-span-2"><Textarea name="notes" rows={2} defaultValue={v("notes")} /></Field>
    </div>
  );
}
