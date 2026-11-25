import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, Card, Field, Input, Notice, PageHeader, Select, Textarea } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { logAccess } from "@/lib/refs";
import { dateFr, fullName } from "@/lib/format";
import { BASIS, CANCER_STATUS, CYCLE_STATUS, MODALITIES } from "@/lib/specialties";
import { addBoard, addToxicity, cycleStep, prescribeCycle, setCaseStatus } from "../actions";
import { CTCAE_TERMS } from "@/lib/onco-safety";

export const metadata = { title: "Dossier de cancérologie" };
const OK: Record<string, string> = { toxicite: "Toxicité enregistrée.", cree: "Dossier créé.", rcp: "Décision de RCP enregistrée.", prescrit: "Cycle prescrit : en attente de validation par la pharmacie.", reporte: "Cure reportée : prérequis biologiques non atteints.", valider: "Préparation validée par la pharmacie.", administrer: "Administration enregistrée.", statut: "État mis à jour." };

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "medecin", "infirmier", "pharmacie", "direction", "qualite"]);
  const { id } = await params; const sp = await searchParams;
  const supabase = await createClient();
  const [{ data: c }, { data: boards }, { data: cycles }, { data: prots }] = await Promise.all([
    supabase.from("cancer_cases").select("*, patient:patients(id, first_name, last_name, file_number, sex, birth_date, allergies)").eq("id", id).maybeSingle(),
    supabase.from("tumor_boards").select("id, held_on, participants, decision, modalities, by:profiles(full_name)").eq("case_id", id).order("held_on", { ascending: false }),
    supabase.from("chemo_cycles").select("id, cycle_no, planned_on, bsa, weight_kg, height_cm, reduction_pct, doses, neutrophils, platelets, status, note, protocol:chemo_protocols(name, cycles), pres:profiles!chemo_cycles_prescribed_by_fkey(full_name), val:profiles!chemo_cycles_validated_by_fkey(full_name), adm:profiles!chemo_cycles_administered_by_fkey(full_name)").eq("case_id", id).order("cycle_no"),
    supabase.from("chemo_protocols").select("id, name, cycles, cycle_days").eq("active", true).order("name"),
  ]);
  if (!c) notFound();
  const p = c.patient as { id: string; first_name: string; last_name: string; file_number: string; sex: string | null; allergies: string[] | null };
  await logAccess(p.id, "cancerologie", id);
  const doc = can(staff, ["admin", "medecin"]);
  const { data: tox } = await supabase.from("chemo_toxicities").select("id, cycle_id, term, grade, action, febrile_neutropenia, recorded_at").eq("case_id", id).order("recorded_at");
  const nextCycle = Math.max(0, ...(cycles ?? []).filter((x) => x.status === "administre").map((x) => x.cycle_no)) + 1;
  type Dose = { dci: string; dose_mg: number; base: string; route: string; day: number; note?: string | null; capped?: boolean };
  return (
    <>
      <PageHeader title={`${fullName(p)} — ${c.site}`} subtitle={`${p.file_number} · ${c.icd_code}${c.histology ? ` · ${c.histology}` : ""} · ${BASIS[c.basis]} · diagnostic le ${dateFr(c.diagnosed_on)}${c.tnm ? ` · ${c.tnm}` : ""}${c.stage ? ` · stade ${c.stage}` : ""}`}
        actions={<Link className="text-sm text-primary" href="/oncologie">← Cancérologie</Link>} />
      {sp.ok && <div data-ok={sp.ok}><Notice tone={sp.ok === "reporte" ? "warn" : "ok"}>{OK[sp.ok] ?? "Enregistré."}</Notice></div>}
      {sp.erreur && <div data-erreur><Notice tone="danger">{sp.erreur}</Notice></div>}
      {(p.allergies ?? []).length > 0 && <Notice tone="danger">Allergies : {p.allergies!.join(", ")}</Notice>}
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="flex flex-col gap-6 lg:col-span-2">
          <Card title="Chimiothérapie">
            {(cycles ?? []).length === 0 && <p className="text-sm text-muted">Aucun cycle prescrit.</p>}
            <ol className="flex flex-col gap-3">
              {(cycles ?? []).map((cy) => { const pr = cy.protocol as unknown as { name: string; cycles: number }; return (
                <li key={cy.id} className="rounded-lg border border-line p-3 text-sm" data-cycle={cy.cycle_no} data-cycle-status={cy.status}>
                  <div className="flex flex-wrap items-center justify-between gap-2"><b>{pr.name} · cycle {cy.cycle_no}/{pr.cycles} · {dateFr(cy.planned_on)}</b><Badge tone={CYCLE_STATUS[cy.status][1]}>{CYCLE_STATUS[cy.status][0]}</Badge></div>
                  <p className="text-xs text-muted">{cy.weight_kg} kg · {cy.height_cm} cm · surface corporelle {cy.bsa} m²{cy.reduction_pct ? ` · réduction de dose ${cy.reduction_pct} %` : ""} · neutrophiles {cy.neutrophils} G/L · plaquettes {cy.platelets} G/L</p>
                  <table className="mt-2 w-full text-sm" data-doses><tbody>{((cy.doses ?? []) as Dose[]).map((d) => (
                    <tr key={d.dci} className="border-t border-line"><td className="py-1">{d.dci}</td><td className="font-semibold tabular-nums" data-dose={d.dci}>{d.dose_mg} mg</td><td className="text-xs text-muted">{d.base} · {d.route} · J{d.day}{d.note ? ` · ${d.note}` : ""}{d.capped ? " · dose plafonnée" : ""}</td></tr>))}</tbody></table>
                  {cy.note && <p className="mt-1 text-xs">{cy.note}</p>}
                  {(tox ?? []).filter((t) => t.cycle_id === cy.id).map((t) => <p key={t.id} className="mt-1 text-xs" data-tox={t.grade}><Badge tone={t.grade >= 3 ? "danger" : "warn"}>Grade {t.grade}</Badge> {t.term}{t.febrile_neutropenia ? " · neutropénie fébrile" : ""}{t.action ? ` · ${t.action}` : ""}</p>)}
                  {cy.status === "administre" && can(staff, ["admin", "medecin", "infirmier"]) && (
                    <form action={addToxicity.bind(null, id, cy.id)} className="mt-2 flex flex-wrap items-end gap-2" data-tox-form>
                      <input name="term" list="ctcae" placeholder="Toxicité (CTCAE)" className="rounded border border-line px-2 py-1 text-xs" />
                      <select name="grade" className="rounded border border-line px-2 py-1 text-xs">{[1, 2, 3, 4, 5].map((g) => <option key={g} value={g}>Grade {g}</option>)}</select>
                      <input name="action" placeholder="Conduite (obligatoire si grade ≥ 3)" className="w-56 rounded border border-line px-2 py-1 text-xs" />
                      <label className="flex items-center gap-1 text-xs"><input type="checkbox" name="fn" />Neutropénie fébrile</label>
                      <Submit variant="ghost" className="px-2 py-1 text-xs">Déclarer</Submit>
                    </form>
                  )}
                  <p className="mt-1 text-xs text-muted">Prescrit par {(cy.pres as unknown as { full_name: string } | null)?.full_name}{cy.val ? ` · validé par ${(cy.val as unknown as { full_name: string }).full_name}` : ""}{cy.adm ? ` · administré par ${(cy.adm as unknown as { full_name: string }).full_name}` : ""}</p>
                  <div className="mt-2 flex gap-2">
                    {cy.status === "prescrit" && can(staff, ["admin", "pharmacie"]) && <form action={cycleStep.bind(null, id, cy.id, "valider")}><Submit variant="secondary" data-validate-cycle>Valider la préparation (pharmacie)</Submit></form>}
                    {cy.status === "valide_pharmacie" && can(staff, ["admin", "infirmier", "medecin"]) && <form action={cycleStep.bind(null, id, cy.id, "administrer")}><Submit data-administer>Administration faite</Submit></form>}
                  </div>
                </li>); })}
            </ol>
            {doc && (prots ?? []).length > 0 && (
              <form action={prescribeCycle.bind(null, id)} className="mt-4 grid gap-3 border-t border-line pt-4 sm:grid-cols-4" data-prescribe>
                <div className="sm:col-span-2"><Field label="Protocole"><Select name="protocol_id">{(prots ?? []).map((x) => <option key={x.id} value={x.id}>{x.name} ({x.cycles} × {x.cycle_days} j)</option>)}</Select></Field></div>
                <Field label="Cycle n°"><Input name="cycle" type="number" min={1} defaultValue={nextCycle} /></Field>
                <Field label="Date"><Input name="date" type="date" defaultValue={new Date().toISOString().slice(0, 10)} /></Field>
                <Field label="Poids (kg)"><Input name="weight" inputMode="decimal" required /></Field>
                <Field label="Taille (cm)"><Input name="height" inputMode="decimal" required /></Field>
                <Field label="Neutrophiles (G/L)"><Input name="neutro" inputMode="decimal" required /></Field>
                <Field label="Plaquettes (G/L)"><Input name="platelets" inputMode="numeric" required /></Field>
                <Field label="Réduction de dose (%)"><Input name="reduction" type="number" min={0} max={50} defaultValue={0} /></Field>
                <div className="sm:col-span-3"><Field label="Observation"><Input name="note" /></Field></div>
                <div className="sm:col-span-4"><Field label="Si toxicité de grade ≥ 3 antérieure et dose pleine maintenue : justification"><Input name="override" /></Field></div>
                <datalist id="ctcae">{CTCAE_TERMS.map((t) => <option key={t} value={t} />)}</datalist>
                <div className="sm:col-span-4"><Submit>Prescrire le cycle</Submit> <span className="text-xs text-muted">Doses calculées sur la surface corporelle, à valider par la pharmacie ; administration par un autre soignant.</span></div>
              </form>)}
          </Card>
        </div>
        <div className="flex flex-col gap-6">
          <Card title="État du dossier">
            <p className="mb-2"><Badge tone={CANCER_STATUS[c.status][1]}>{CANCER_STATUS[c.status][0]}</Badge></p>
            {doc && <form action={setCaseStatus.bind(null, id)} className="flex gap-2"><Select name="status" defaultValue={c.status}>{Object.entries(CANCER_STATUS).map(([k, v]) => <option key={k} value={k}>{v[0]}</option>)}</Select><Submit variant="secondary">Mettre à jour</Submit></form>}
          </Card>
          <Card title="Réunions de concertation (RCP)">
            <ul className="mb-3 flex flex-col gap-2 text-sm">{(boards ?? []).map((b) => (
              <li key={b.id} className="rounded-lg border border-line p-2" data-board><b>{dateFr(b.held_on)}</b> · {(b.modalities ?? []).join(", ")}<p>{b.decision}</p><p className="text-xs text-muted">{b.participants}</p></li>))}</ul>
            {doc && (
              <form action={addBoard.bind(null, id)} className="flex flex-col gap-2" data-add-board>
                <Field label="Date"><Input name="date" type="date" defaultValue={new Date().toISOString().slice(0, 10)} /></Field>
                <Field label="Participants (un par ligne ou séparés par des virgules)"><Textarea name="participants" rows={2} required /></Field>
                <div className="flex flex-wrap gap-2 text-sm">{MODALITIES.map((m) => <label key={m} className="flex items-center gap-1"><input type="checkbox" name="modality" value={m} />{m}</label>)}</div>
                <Field label="Décision"><Textarea name="decision" rows={3} required /></Field>
                <Submit variant="secondary">Enregistrer la décision</Submit>
              </form>)}
          </Card>
        </div>
      </div>
    </>
  );
}
