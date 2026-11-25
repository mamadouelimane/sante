import { Input, Select } from "@/components/ui";
import { ITEM_KIND } from "@/lib/purchasing";

export type Catalog = { drugs: { id: string; label: string }[]; parts: { id: string; label: string }[]; arts?: { id: string; label: string }[] };

/** Lignes d'articles : choix au catalogue (médicament, pièce) ou libellé libre. */
export function LinesEditor({ catalog, rows = 6, priceLabel }: { catalog: Catalog; rows?: number; priceLabel: string }) {
  return (
    <div>
      <div className="hidden gap-2 text-xs font-semibold uppercase text-muted md:grid md:grid-cols-[2fr_2fr_1.2fr_0.8fr_1fr]">
        <span>Article du catalogue</span><span>ou désignation libre</span><span>Nature</span><span>Quantité</span><span>{priceLabel}</span>
      </div>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="mt-2 grid gap-2 md:grid-cols-[2fr_2fr_1.2fr_0.8fr_1fr]">
          <Select name={`cat_${i}`} defaultValue="" aria-label={`Catalogue ligne ${i + 1}`}>
            <option value="">—</option>
            <optgroup label="Médicaments">{catalog.drugs.map((d) => <option key={d.id} value={`drug|${d.id}|${d.label}`}>{d.label}</option>)}</optgroup>
            {(catalog.arts ?? []).length > 0 && <optgroup label="Articles du magasin central">{catalog.arts!.map((a) => <option key={a.id} value={`art|${a.id}|${a.label}`}>{a.label}</option>)}</optgroup>}
            <optgroup label="Pièces détachées">{catalog.parts.map((p) => <option key={p.id} value={`part|${p.id}|${p.label}`}>{p.label}</option>)}</optgroup>
          </Select>
          <Input name={`label_${i}`} aria-label={`Désignation ligne ${i + 1}`} />
          <Select name={`kind_${i}`} defaultValue="consommable" aria-label={`Nature ligne ${i + 1}`}>{Object.entries(ITEM_KIND).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select>
          <Input name={`qty_${i}`} inputMode="numeric" aria-label={`Quantité ligne ${i + 1}`} />
          <Input name={`price_${i}`} inputMode="numeric" aria-label={`Prix ligne ${i + 1}`} />
        </div>))}
    </div>
  );
}

export async function loadCatalog(supabase: Awaited<ReturnType<typeof import("@/lib/supabase/server").createClient>>): Promise<Catalog> {
  const [{ data: drugs }, { data: parts }, { data: arts }] = await Promise.all([
    supabase.from("drugs").select("id, dci, form, strength").eq("active", true).order("dci").limit(1000),
    supabase.from("spare_parts").select("id, name, reference").order("name").limit(500),
    supabase.from("articles").select("id, code, name").eq("active", true).order("name").limit(1000),
  ]);
  return {
    drugs: (drugs ?? []).map((d) => ({ id: d.id, label: [d.dci, d.strength, d.form].filter(Boolean).join(" ") })),
    parts: (parts ?? []).map((p) => ({ id: p.id, label: `${p.name}${p.reference ? ` (${p.reference})` : ""}` })),
    arts: (arts ?? []).map((a) => ({ id: a.id, label: `${a.name} (${a.code})` })),
  };
}
