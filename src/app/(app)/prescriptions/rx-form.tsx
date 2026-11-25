"use client";
import { useMemo, useState } from "react";
import { Button, Field, Input, Select, Textarea } from "@/components/ui";
import { Submit } from "@/components/submit";
import { checkPrescription, type DrugRef } from "@/lib/drug-safety";
import { checkPediatricDoses, type Child, type DoseRule } from "@/lib/pediatric-dose";
import { AWARE, aware, INDICATIONS, isAntibiotic } from "@/lib/antibiotics";

export type RxTemplate = { id: string; name: string; description: string | null; lines: Partial<Line>[] };

export type DrugOpt = DrugRef & { form: string; strength: string | null; unit: string; stock: number; price: number };
export type Line = { drugId: string; dose: string; route: string; frequency: string; duration: number; quantity: number; instructions: string; indication: string };
const EMPTY: Line = { drugId: "", dose: "", route: "orale", frequency: "", duration: 5, quantity: 1, instructions: "", indication: "" };
const ROUTES = ["orale", "intraveineuse", "intramusculaire", "sous-cutanée", "rectale", "cutanée", "inhalée", "vaginale"];
const FREQ = ["1 fois par jour", "2 fois par jour", "3 fois par jour", "4 fois par jour", "toutes les 8 h", "toutes les 6 h", "si douleur ou fièvre", "dose unique"];

export function RxForm({ drugs, allergies, current, action, hidden, templates = [], initial, child, doseRules = [], forceOverride = false }: {
  drugs: DrugOpt[]; allergies: string[]; current: DrugRef[]; child?: Child; doseRules?: DoseRule[]; forceOverride?: boolean;
  action: (f: FormData) => Promise<void>; hidden: Record<string, string>; templates?: RxTemplate[]; initial?: Partial<Line>[];
}) {
  const [lines, setLines] = useState<Line[]>(initial?.length ? initial.map((l) => ({ ...EMPTY, ...l })) : [{ ...EMPTY }]);
  const [tplNote, setTplNote] = useState("");
  const [q, setQ] = useState("");
  const byId = useMemo(() => new Map(drugs.map((d) => [d.id, d])), [drugs]);
  const chosen = lines.map((l) => byId.get(l.drugId)).filter(Boolean) as DrugOpt[];
  const peds = child ? checkPediatricDoses(child, lines.filter((l) => byId.has(l.drugId)).map((l) => {
    const d = byId.get(l.drugId)!;
    return { drugId: l.drugId, dci: d.dci, strength: d.strength, form: d.form, dose: l.dose, frequency: l.frequency, route: l.route };
  }), doseRules) : { alerts: [], infos: [] };
  const alerts = [...checkPrescription(allergies, chosen, current), ...peds.alerts];
  const blocking = alerts.some((a) => a.level === "danger");
  const set = (i: number, patch: Partial<Line>) => setLines((ls) => ls.map((l, j) => (j === i ? { ...l, ...patch } : l)));
  const applyTemplate = (id: string) => {
    const t = templates.find((x) => x.id === id);
    if (!t) return;
    const ok = t.lines.filter((l) => l.drugId && byId.has(l.drugId)).map((l) => ({ ...EMPTY, ...l }) as Line);
    const missing = t.lines.length - ok.length;
    const keep = lines.filter((l) => l.drugId);
    setLines([...keep, ...ok].length ? [...keep, ...ok] : [{ ...EMPTY }]);
    setTplNote(`« ${t.name} » ajoutée : vérifiez les doses pour ce patient${missing ? ` (${missing} médicament(s) retiré(s) du catalogue ignoré(s))` : ""}.`);
  };
  const filtered = q ? drugs.filter((d) => `${d.dci} ${d.name ?? ""} ${d.form}`.toLowerCase().includes(q.toLowerCase())) : drugs;

  return (
    <form action={action} className="flex flex-col gap-5">
      {Object.entries(hidden).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      <input type="hidden" name="lines" value={JSON.stringify(lines)} />
      {templates.length > 0 && (
        <div className="flex flex-wrap items-end gap-2" data-templates>
          <Field label="Ordonnance type" className="min-w-72 flex-1">
            <Select value="" onChange={(e) => applyTemplate(e.target.value)} name="template_pick">
              <option value="">— Partir d&apos;un modèle —</option>
              {templates.map((t) => <option key={t.id} value={t.id}>{t.name}{t.description ? ` · ${t.description}` : ""}</option>)}
            </Select>
          </Field>
          {tplNote && <p className="pb-2 text-sm text-info" data-tpl-note>{tplNote}</p>}
        </div>
      )}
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
            {d && isAntibiotic(d.atc) && (
              <div className="flex flex-wrap items-end gap-2 sm:col-span-6" data-abx={aware(d.atc)}>
                <Field label="Indication de l'antibiotique *" hint={AWARE[aware(d.atc)!].hint} className="min-w-72 flex-1">
                  <Input list="indications" name={`indication_${i}`} value={l.indication} onChange={(e) => set(i, { indication: e.target.value })} placeholder="Infection urinaire, pneumopathie…" />
                </Field>
                <span className="pb-2 text-sm font-semibold">AWaRe : <span className={AWARE[aware(d.atc)!].tone === "ok" ? "text-ok" : AWARE[aware(d.atc)!].tone === "warn" ? "text-warn" : "text-danger"}>{AWARE[aware(d.atc)!].label}</span></span>
                {l.duration > 7 && <span className="pb-2 text-xs text-warn">Durée supérieure à 7 jours : la justifier dans les consignes.</span>}
              </div>
            )}
            <Field label="Consignes" className="sm:col-span-2"><Input value={l.instructions} onChange={(e) => set(i, { instructions: e.target.value })} placeholder="Après le repas" /></Field>
            <div className="flex items-end justify-end">
              {lines.length > 1 && <Button type="button" variant="ghost" onClick={() => setLines((ls) => ls.filter((_, j) => j !== i))}>Retirer</Button>}
            </div>
            {d && d.stock < l.quantity && <p className="text-xs text-warn sm:col-span-6">Stock insuffisant à la pharmacie ({d.stock}) : le patient devra compléter en officine.</p>}
            {peds.infos.filter((x) => x.drugId === l.drugId && l.drugId).map((x, k) => <p key={`i${k}`} className="text-sm text-info sm:col-span-6" data-dose-ref>ⓘ {x.text}</p>)}
            {lineAlerts.map((a, k) => <p key={k} className={`text-sm font-semibold sm:col-span-6 ${a.level === "danger" ? "text-danger" : "text-warn"}`}>⚠ {a.text}</p>)}
          </fieldset>
        );
      })}
      <datalist id="freq">{FREQ.map((x) => <option key={x} value={x} />)}</datalist>
      <datalist id="indications">{INDICATIONS.map((x) => <option key={x} value={x} />)}</datalist>
      <div><Button type="button" variant="secondary" onClick={() => setLines((ls) => [...ls, { ...EMPTY }])}>+ Ajouter un médicament</Button></div>
      {alerts.filter((a) => !a.drugId || !lines.some((l) => l.drugId === a.drugId)).map((a, k) => <p key={k} className="text-sm text-danger">⚠ {a.text}</p>)}
      <Field label="Remarques pour le patient ou la pharmacie"><Textarea name="notes" className="min-h-16" /></Field>
      {(blocking || forceOverride) && (
        <Field label={blocking ? "Justification obligatoire pour passer outre l'alerte" : "Justification si vous maintenez la dose signalée par le contrôle"} hint="Elle sera conservée dans l'ordonnance et le journal">
          <Textarea name="override" required={blocking} className="min-h-16" placeholder="Ex. allergie ancienne non confirmée, bénéfice supérieur au risque…" />
        </Field>
      )}
      <details className="rounded-lg border border-dashed border-line p-3 text-sm">
        <summary className="cursor-pointer font-semibold text-primary">Enregistrer aussi comme ordonnance type</summary>
        <div className="mt-3 flex flex-wrap items-end gap-3">
          <Field label="Nom du modèle" className="min-w-64 flex-1"><Input name="template_name" placeholder="Paludisme simple de l'adulte" /></Field>
          <label className="flex items-center gap-2 pb-2"><input type="checkbox" name="template_shared" value="1" defaultChecked /> Partager avec les médecins de l&apos;établissement</label>
        </div>
      </details>
      <div><Submit>Enregistrer l&apos;ordonnance</Submit></div>
    </form>
  );
}
