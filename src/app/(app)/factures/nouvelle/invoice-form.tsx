"use client";
import { useMemo, useState } from "react";
import { Button, Field, Input, Select } from "@/components/ui";
import { fcfa } from "@/lib/format";
import { PAY_METHOD } from "@/lib/labels";

export type CatalogItem = { kind: "consultation" | "service" | "forfait" | "examen"; ref_id: string; label: string; price: number; base?: number };
type Line = { kind: string; ref_id: string | null; label: string; quantity: number; unit_price: number; base_price?: number };

const GROUP: Record<string, string> = { consultation: "Consultations", service: "Actes et services", forfait: "Forfaits", examen: "Examens de laboratoire" };

export function InvoiceForm({ catalog, initial, coverage }: { catalog: CatalogItem[]; initial: Line[]; coverage?: { name: string; rate: number } | null }) {
  const [lines, setLines] = useState<Line[]>(initial);
  const [pick, setPick] = useState("");
  const [discount, setDiscount] = useState(0);
  const [pay, setPay] = useState<number | "">("");
  const subtotal = useMemo(() => lines.reduce((s, l) => s + l.quantity * l.unit_price, 0), [lines]);
  const total = Math.max(0, subtotal - discount);
  const payerPart = coverage ? Math.round((total * coverage.rate) / 100) : 0;
  const due = total - payerPart;

  function add() {
    const c = catalog.find((x) => `${x.kind}:${x.ref_id}` === pick);
    if (c) setLines((ls) => [...ls, { kind: c.kind, ref_id: c.ref_id, label: c.label, quantity: 1, unit_price: c.price, base_price: c.base ?? c.price }]);
    else setLines((ls) => [...ls, { kind: "autre", ref_id: null, label: "", quantity: 1, unit_price: 0 }]);
    setPick("");
  }
  function set(i: number, patch: Partial<Line>) {
    setLines((ls) => ls.map((l, j) => (j === i ? { ...l, ...patch } : l)));
  }

  return (
    <div className="flex flex-col gap-5">
      <input type="hidden" name="lines" value={JSON.stringify(lines)} />
      <div className="flex flex-wrap gap-2">
        <Select aria-label="Prestation à facturer" value={pick} onChange={(e) => setPick(e.target.value)} className="flex-1 basis-48">
          <option value="">Ligne libre…</option>
          {Object.entries(GROUP).map(([k, g]) => {
            const items = catalog.filter((c) => c.kind === k);
            return items.length ? (
              <optgroup key={k} label={g}>
                {items.map((c) => <option key={c.ref_id} value={`${c.kind}:${c.ref_id}`}>{c.label} — {fcfa(c.price)}</option>)}
              </optgroup>
            ) : null;
          })}
        </Select>
        <Button type="button" variant="secondary" onClick={add}>+ Ajouter la ligne</Button>
      </div>

      <div className="overflow-x-auto rounded-lg border border-line">
        <table className="w-full text-sm" data-stack>
          <thead className="bg-bg/60 text-left text-xs uppercase text-muted">
            <tr><th className="px-3 py-2">Désignation</th><th className="px-3 py-2 w-20">Qté</th><th className="px-3 py-2 w-36">Prix unitaire</th><th className="px-3 py-2 w-32 text-right">Montant</th><th className="w-10"></th></tr>
          </thead>
          <tbody className="divide-y divide-line">
            {lines.length === 0 && <tr><td colSpan={5} className="px-3 py-6 text-center text-muted">Ajoutez au moins une ligne.</td></tr>}
            {lines.map((l, i) => (
              <tr key={i}>
                <td className="px-3 py-2"><Input aria-label="Désignation" value={l.label} onChange={(e) => set(i, { label: e.target.value })} required /></td>
                <td className="px-3 py-2" data-label="Quantité"><Input aria-label="Quantité" className="max-sm:w-24" type="number" min={1} value={l.quantity} onChange={(e) => set(i, { quantity: Math.max(1, parseInt(e.target.value) || 1) })} /></td>
                <td className="px-3 py-2" data-label="Prix unitaire"><Input aria-label="Prix unitaire en FCFA" className="max-sm:w-24" type="number" min={0} step={50} value={l.unit_price} onChange={(e) => set(i, { unit_price: Math.max(0, parseInt(e.target.value) || 0) })} /></td>
                <td className="px-3 py-2 text-right tabular-nums" data-label="Montant">{fcfa(l.quantity * l.unit_price)}</td>
                <td className="px-2"><button type="button" aria-label="Supprimer la ligne" className="min-h-10 min-w-10 text-danger" onClick={() => setLines((ls) => ls.filter((_, j) => j !== i))}>✕</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-4 rounded-lg border border-line p-4">
          <div className="text-sm font-semibold">Encaisser maintenant (facultatif)</div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Montant reçu">
              <Input name="pay_amount" type="number" min={0} max={due} value={pay} onChange={(e) => setPay(e.target.value === "" ? "" : Math.max(0, parseInt(e.target.value) || 0))} />
            </Field>
            <Field label="Mode">
              <Select name="pay_method" defaultValue="especes">
                {Object.entries(PAY_METHOD).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </Select>
            </Field>
          </div>
          <Field label="Référence (n° de transaction, IPM…)"><Input name="pay_reference" /></Field>
          <button type="button" className="self-start text-sm font-semibold text-primary" onClick={() => setPay(due)}>Tout encaisser ({fcfa(due)})</button>
        </div>
        <div className="flex flex-col gap-2 rounded-lg bg-bg p-4 text-sm">
          <div className="flex justify-between"><span>Sous-total</span><span className="tabular-nums">{fcfa(subtotal)}</span></div>
          <div className="flex items-center justify-between gap-3">
            <span>Remise</span>
            <Input name="discount" type="number" min={0} max={subtotal} step={50} value={discount} onChange={(e) => setDiscount(Math.min(subtotal, Math.max(0, parseInt(e.target.value) || 0)))} className="w-32 text-right" />
          </div>
          <div className="mt-2 flex justify-between border-t border-line pt-3 text-lg font-bold"><span>Total</span><span className="tabular-nums">{fcfa(total)}</span></div>
          {coverage && <div className="flex justify-between text-info"><span>Part {coverage.name} ({coverage.rate} %)</span><span className="tabular-nums">− {fcfa(payerPart)}</span></div>}
          {coverage && <div className="flex justify-between font-semibold"><span>Part patient</span><span className="tabular-nums">{fcfa(due)}</span></div>}
          {pay !== "" && pay > 0 && <div className="flex justify-between text-muted"><span>Reste à payer</span><span className="tabular-nums">{fcfa(Math.max(0, due - pay))}</span></div>}
        </div>
      </div>
    </div>
  );
}
