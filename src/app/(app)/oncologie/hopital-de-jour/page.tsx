import Link from "next/link";
import { Badge, Card, Field, Input, Notice, PageHeader, Select } from "@/components/ui";
import { Submit } from "@/components/submit";
import { AutoRefresh } from "@/components/auto-refresh";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, dateTimeFr, fullName, timeFr, todayISO } from "@/lib/format";
import { addChair, dayStep, recordProductCheck } from "./actions";

export const dynamic = "force-dynamic";
const OK: Record<string, string> = { produits: "Disponibilité des produits consignée.", fauteuil: "Fauteuil attribué.", arrivee: "Arrivée notée.", feu_vert: "Feu vert donné : la pharmacie peut préparer.", report: "Cure reportée.", preparee: "Préparation terminée et validée.", debut: "Perfusion commencée.", fin: "Administration terminée.", fauteuil_ajoute: "Fauteuil ajouté." };
const AVAILABILITY: Record<string, string> = { disponible: "Produits disponibles", a_confirmer: "Disponibilité à confirmer", indisponible: "Produit indisponible" };
type Cy = { id: string; cycle_no: number; status: string; planned_on: string; note: string | null; protocol: { name: string; min_neutrophils: number | null; min_platelets: number | null } | null;
  case: { id: string; patient: { first_name: string; last_name: string; file_number: string } | null } | null };
type Dc = { cycle_id: string; chair_id: string | null; arrived_at: string | null; go_status: string; anc: number | null; platelets: number | null; go_note: string | null; prepared_at: string | null; started_at: string | null; ended_at: string | null };
const STAGES = [["attente", "Feu vert attendu"], ["preparation", "En préparation"], ["pret", "Prêt à perfuser"], ["perfusion", "En perfusion"], ["termine", "Terminé"]] as const;
const addDays = (d: string, n: number) => { const x = new Date(`${d}T00:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };

function stage(c: Cy, d: Dc | undefined) {
  if (d?.go_status === "report" || c.status === "reporte") return "reporte";
  if (d?.ended_at || c.status === "administre") return "termine";
  if (d?.started_at) return "perfusion";
  if (d?.prepared_at) return "pret";
  if (d?.go_status === "feu_vert") return "preparation";
  return "attente";
}

/**
 * Hôpital de jour de chimiothérapie : cures prévues du jour, fauteuils, arrivée, feu vert du médecin sur le bilan du jour
 * (seuils du protocole), préparation par la pharmacie après le feu vert, perfusion tracée (début, fin, administrateur).
 */
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "medecin", "infirmier", "pharmacie", "direction"]);
  const sp = await searchParams;
  const day = /^\d{4}-\d{2}-\d{2}$/.test(sp.date ?? "") ? sp.date : todayISO();
  const supabase = await createClient();
  const [{ data: cy }, { data: ch }] = await Promise.all([
    supabase.from("chemo_cycles").select("id, cycle_no, status, planned_on, note, protocol:chemo_protocols(name, min_neutrophils, min_platelets), case:cancer_cases(id, patient:patients(first_name, last_name, file_number))")
      .eq("planned_on", day).in("status", ["prescrit", "valide_pharmacie", "administre", "reporte"]).order("created_at"),
    supabase.from("chemo_chairs").select("id, code").eq("active", true).order("code"),
  ]);
  const C = (cy ?? []) as unknown as Cy[], chairs = ch ?? [];
  const { data: dd } = C.length ? await supabase.from("chemo_day_cases").select("cycle_id, chair_id, arrived_at, go_status, anc, platelets, go_note, prepared_at, started_at, ended_at").in("cycle_id", C.map((c) => c.id)) : { data: [] };
  const D = new Map(((dd ?? []) as Dc[]).map((d) => [d.cycle_id, d]));
  const doc = can(staff, ["admin", "medecin"]), ph = can(staff, ["admin", "pharmacie"]), nurse = can(staff, ["admin", "medecin", "infirmier"]);
  const showChecks = nurse || ph;
  const checks = showChecks && C.length ? await supabase.from("chemo_product_checks")
    .select("id, cycle_id, status, note, checked_at").in("cycle_id", C.map((c) => c.id))
    .order("checked_at", { ascending: false }).order("id") : null;
  const latestChecks = new Map<string, { status: string; note: string | null; checked_at: string }>();
  for (const check of checks?.data ?? []) {
    if (!latestChecks.has(check.cycle_id)) latestChecks.set(check.cycle_id, check);
  }
  const chairName = (id: string | null) => chairs.find((c) => c.id === id)?.code;
  const busy = new Set(C.filter((c) => !["termine", "reporte"].includes(stage(c, D.get(c.id)))).map((c) => D.get(c.id)?.chair_id).filter(Boolean));
  const card = (c: Cy) => {
    const d = D.get(c.id), st = stage(c, d), p = c.case?.patient;
    const check = latestChecks.get(c.id);
    const low = d && ((c.protocol?.min_neutrophils != null && d.anc != null && d.anc < c.protocol.min_neutrophils) || (c.protocol?.min_platelets != null && d.platelets != null && d.platelets < c.protocol.min_platelets));
    return (
      <li key={c.id} className="rounded-lg border border-line bg-surface p-2 text-sm" data-cure={c.id}>
        <p className="font-medium">{p ? fullName(p) : "Patient"}</p>
        <p className="text-xs text-muted">{c.protocol?.name} · cure {c.cycle_no}{d?.chair_id ? ` · fauteuil ${chairName(d.chair_id)}` : ""}{d?.arrived_at ? ` · arrivé ${timeFr(d.arrived_at)}` : ""}</p>
        {showChecks && !checks?.error && <div className="my-2 space-y-1 text-xs">
          <Badge tone={check?.status === "disponible" ? "ok" : "warn"}>
            {check ? AVAILABILITY[check.status] : "Disponibilité non renseignée"}
          </Badge>
          {check && <p>{dateTimeFr(check.checked_at)}{check.note && ` · ${check.note}`}</p>}
          {ph && (st === "attente" || st === "preparation") && (
            <form action={recordProductCheck.bind(null, day, c.id)} className="grid gap-1">
              <Field label="Disponibilité des produits"><Select name="status" defaultValue={check?.status ?? "a_confirmer"}>
                {Object.entries(AVAILABILITY).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
              </Select></Field>
              <Field label="Précision logistique"><Input name="note" maxLength={500} /></Field>
              <Submit variant="secondary">Consigner la vérification</Submit>
            </form>
          )}
        </div>}
        {d?.anc != null && <p className={`text-xs ${low ? "font-semibold text-danger" : ""}`}>PNN {String(d.anc).replace(".", ",")} G/L · plaquettes {d.platelets} G/L{d.go_note ? ` · ${d.go_note}` : ""}</p>}
        {nurse && st === "attente" && (d?.anc == null || d?.platelets == null) &&
          <p className="text-xs text-warn">Bilan du jour à renseigner pour le feu vert.</p>}
        {d?.started_at && <p className="text-xs">Perfusion {timeFr(d.started_at)}{d.ended_at ? `–${timeFr(d.ended_at)}` : ""}</p>}
        {st === "attente" && nurse && (
          <div className="mt-1 flex flex-wrap gap-1">
            <form action={dayStep.bind(null, day, c.id, "fauteuil")} className="flex gap-1"><Select name="chair_id" defaultValue={d?.chair_id ?? ""} className="w-24 py-0.5 text-xs"><option value="">Fauteuil</option>{chairs.map((x) => <option key={x.id} value={x.id} disabled={busy.has(x.id) && x.id !== d?.chair_id}>{x.code}</option>)}</Select><Submit variant="ghost" className="px-1 py-0.5 text-xs" pendingText="…">OK</Submit></form>
            {!d?.arrived_at && <form action={dayStep.bind(null, day, c.id, "arrivee")}><Submit variant="ghost" className="px-1 py-0.5 text-xs" pendingText="…">Arrivé</Submit></form>}
          </div>)}
        {st === "attente" && doc && (
          <form action={dayStep.bind(null, day, c.id, "feu_vert")} className="mt-1 grid grid-cols-2 gap-1" data-feu-vert>
            <Input name="anc" placeholder="PNN (G/L)" inputMode="decimal" className="py-0.5 text-xs" /><Input name="platelets" placeholder="Plaquettes (G/L)" inputMode="numeric" className="py-0.5 text-xs" />
            <Input name="note" placeholder="Justification / motif" className="col-span-2 py-0.5 text-xs" />
            <Submit className="px-1 py-0.5 text-xs" pendingText="…">Feu vert</Submit>
            <Submit variant="ghost" className="px-1 py-0.5 text-xs" formAction={dayStep.bind(null, day, c.id, "report")}>Reporter</Submit>
          </form>)}
        {st === "preparation" && ph && <form action={dayStep.bind(null, day, c.id, "preparee")} className="mt-1"><Submit variant="secondary" className="px-1 py-0.5 text-xs" pendingText="…">Préparation terminée</Submit></form>}
        {st === "pret" && nurse && <form action={dayStep.bind(null, day, c.id, "debut")} className="mt-1"><Submit variant="secondary" className="px-1 py-0.5 text-xs" pendingText="…">Commencer la perfusion</Submit></form>}
        {st === "perfusion" && nurse && <form action={dayStep.bind(null, day, c.id, "fin")} className="mt-1"><Submit variant="secondary" className="px-1 py-0.5 text-xs" pendingText="…">Fin d&apos;administration</Submit></form>}
        <Link className="mt-1 block text-xs text-primary" href={`/oncologie/${c.case?.id}`}>Dossier de cancérologie</Link>
      </li>);
  };
  const reported = C.filter((c) => stage(c, D.get(c.id)) === "reporte");
  return (
    <>
      <AutoRefresh seconds={60} />
      <PageHeader title="Hôpital de jour de chimiothérapie" subtitle={`${dateFr(day)} · ${C.length} cure(s) prévue(s) · ${chairs.length - busy.size}/${chairs.length} fauteuil(s) libre(s)`}
        actions={<div className="flex gap-3 text-sm"><Link className="text-primary" href={`?date=${addDays(day, -1)}`}>← Veille</Link><Link className="text-primary" href="?">Aujourd&apos;hui</Link><Link className="text-primary" href={`?date=${addDays(day, 1)}`}>Lendemain →</Link></div>} />
      {sp.ok && OK[sp.ok] && <Notice tone="ok">{OK[sp.ok]}</Notice>}
      {sp.erreur && <Notice tone="danger"><span data-erreur>{sp.erreur}</span></Notice>}
      {checks?.error && <Notice tone="danger">Vérifications de disponibilité indisponibles.</Notice>}
      {!chairs.length && <Notice tone="info">Déclarez les fauteuils de l&apos;hôpital de jour pour les attribuer aux patients.</Notice>}
      {!C.length ? <Notice tone="info">Aucune cure prévue ce jour.</Notice> : (
        <div className="grid gap-3 md:grid-cols-3 xl:grid-cols-5">
          {STAGES.map(([k, l]) => { const list = C.filter((c) => stage(c, D.get(c.id)) === k);
            return <div key={k} className="rounded-[var(--radius-card)] bg-bg p-2" data-etape={k}><p className="mb-2 text-xs font-semibold text-muted">{l} ({list.length})</p><ul className="grid gap-2">{list.map(card)}</ul></div>; })}
        </div>)}
      {reported.length > 0 && <Card title="Cures reportées" className="mt-4"><ul className="text-sm" data-reportees>{reported.map((c) => <li key={c.id}>{c.case?.patient ? fullName(c.case.patient) : ""} · {c.protocol?.name} · {D.get(c.id)?.go_note ?? c.note ?? "Motif non renseigné"}</li>)}</ul></Card>}
      {nurse && (
        <Card title="Ajouter un fauteuil" className="mt-4 max-w-md">
          <form action={addChair.bind(null, day)} className="flex gap-2" data-form-fauteuil><Input name="code" placeholder="Code (ex. F1)" required /><Submit variant="secondary">Ajouter</Submit></form>
          {chairs.length > 0 && <p className="mt-2 text-xs text-muted">Fauteuils : {chairs.map((c) => <span key={c.id} className="mr-1"><Badge tone={busy.has(c.id) ? "warn" : "ok"}>{c.code}</Badge></span>)}</p>}
        </Card>)}
    </>
  );
}
