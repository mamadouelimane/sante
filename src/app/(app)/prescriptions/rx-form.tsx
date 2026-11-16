"use client";
import { useMemo, useState } from "react";
import { Button, Field, Input, Select, Textarea } from "@/components/ui";
import { Submit } from "@/components/submit";
import { checkPrescription, type DrugRef } from "@/lib/drug-safety";

export type DrugOpt = DrugRef & { form: string; strength: string | null; unit: string; stock: number; price: number };
type Line = { drugId: string; dose: string; route: string; frequency: string; duration: number; quantity: number; instructions: string };
const EMPTY: Line = { drugId: "", dose: "", route: "orale", frequency: "", duration: 5, quantity: 1, instructions: "" };
const ROUTES = ["orale", "intraveineuse", "intramusculaire", "sous-cutanée", "rectale", "cutanée", "inhalée", "vaginale"];
const FREQ = ["1 fois par jour", "2 fois par jour", "3 fois par jour", "4 fois par jour", "toutes les 8 h", "toutes les 6 h", "si douleur ou fièvre", "dose unique"];

export function RxForm({ drugs, allergies, current, action, hidden }: {
  drugs: DrugOpt[]; allergies: string[]; current: DrugRef[];
  action: (f: FormData) => Promise<void>; hidden: Record<string, string>;
}) {
  const [lines, setLines] = useState<Line[]>([{ ...EMPTY }]);
  const [q, setQ] = useState("");
  const byId = useMemo(() => new Map(drugs.map((d) => [d.id, d])), [drugs]);
  const chosen = lines.map((l) => byId.get(l.drugId)).filter(Boolean) as DrugOpt[];
  const alerts = checkPrescription(allergies, chosen, current);
  const blocking = alerts.some((a) => a.level === "danger");
  const set = (i: number, patch: Partial<Line>) => setLines((ls) => ls.map((l, j) => (j === i ? { ...l, ...patch } : l)));
  const filtered = q ? drugs.filter((d) => `${d.dci} ${d.name ?? ""} ${d.form}`.toLowerCase().includes(q.toLowerCase())) : drugs;

  return (
    <form action={action} className="flex flex-col gap-5">
      {Object.entries(hidden).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      <input type="hidden" name="lines" value={JSON.stringify(lines)} />
      <Input placeholder="Filtrer le catalogue : amoxicilline, paracétamol…" value={q} onChange={(e) => setQ(e.target.value)} />
      {lines.map((l, i) => {
        const d = byId.get(l.drugId);
        const lineAlerts = alerts.filter((a) => a.drugId === l.drugId && l.drugId);
        return (
          <fieldset key={i} data-line={i} className="grid gap-3 rounded-lg border border-line p-4 sm:grid-cols-6">
            <Field label={`Médicament ${i + 1}`} className="sm:col-span-3">
              <Select name={`drug_${i}`} value={l.drugId} onChange={(e) => {
                const nd = byId.get(e.target.value);
                set(i, { drugId: e.target.value, dose: nd ? `1 ${nd.unit}` : "", route: nd?.form === "injectable" ? "intraveineuse" : nd?.form === "perfusion" ? "intraveineuse" : "orale" });
              }}>
                <option value="">— Choisir —</option>
                {(l.drugId && !filtered.some((x) => x.id === l.drugId) ? [byId.get(l.drugId)!, ...filtered] : filtered).map((x) => (
                  <option key={x.id} value={x.id}>{x.dci} · {x.form} {x.strength ?? ""} — stock {x.stock}</option>
                ))}
              </Select>
            </Field>
            <Field label="Dose par prise"><Input name={`dose_${i}`} value={l.dose} onChange={(e) => set(i, { dose: e.target.value })} placeholder="1 comprimé" /></Field>
            <Field label="Voie"><Select value={l.route} onChange={(e) => set(i, { route: e.target.value })}>{ROUTES.map((r) => <option key={r}>{r}</option>)}</Select></Field>
            <Field label="Fréquence">
              <Input list="freq" name={`freq_${i}`} value={l.frequency} onChange={(e) => set(i, { frequency: e.target.value })} placeholder="3 fois par jour" />
            </Field>
            <Field label="Durée (jours)"><Input type="number" min={1} value={l.duration} onChange={(e) => set(i, { duration: Number(e.target.value) })} /></Field>
            <Field label={`Quantité à délivrer${d ? ` (${d.unit})` : ""}`}><Input name={`qty_${i}`} type="number" min={1} value={l.quantity} onChange={(e) => set(i, { quantity: Number(e.target.value) })} /></Field>
            <Field label="Consignes" className="sm:col-span-2"><Input value={l.instructions} onChange={(e) => set(i, { instructions: e.target.value })} placeholder="Après le repas" /></Field>
            <div className="flex items-end justify-end">
              {lines.length > 1 && <Button type="button" variant="ghost" onClick={() => setLines((ls) => ls.filter((_, j) => j !== i))}>Retirer</Button>}
            </div>
            {d && d.stock < l.quantity && <p className="text-xs text-warn sm:col-span-6">Stock insuffisant à la pharmacie ({d.stock}) : le patient devra compléter en officine.</p>}
            {lineAlerts.map((a, k) => <p key={k} className={`text-sm font-semibold sm:col-span-6 ${a.level === "danger" ? "text-danger" : "text-warn"}`}>⚠ {a.text}</p>)}
          </fieldset>
        );
      })}
      <datalist id="freq">{FREQ.map((x) => <option key={x} value={x} />)}</datalist>
      <div><Button type="button" variant="secondary" onClick={() => setLines((ls) => [...ls, { ...EMPTY }])}>+ Ajouter un médicament</Button></div>
      {alerts.filter((a) => !a.drugId || !lines.some((l) => l.drugId === a.drugId)).map((a, k) => <p key={k} className="text-sm text-danger">⚠ {a.text}</p>)}
      <Field label="Remarques pour le patient ou la pharmacie"><Textarea name="notes" className="min-h-16" /></Field>
      {blocking && (
        <Field label="Justification obligatoire pour passer outre l'alerte" hint="Elle sera conservée dans l'ordonnance et le journal">
          <Textarea name="override" required className="min-h-16" placeholder="Ex. allergie ancienne non confirmée, bénéfice supérieur au risque…" />
        </Field>
      )}
      <div><Submit>Enregistrer l&apos;ordonnance</Submit></div>
    </form>
  );
}
