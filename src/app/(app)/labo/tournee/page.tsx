import { Badge, Card, Field, Notice, PageHeader, Select } from "@/components/ui";
import { Submit } from "@/components/submit";
import { PrintButton } from "@/components/print-button";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { fullName } from "@/lib/format";
import { collectTubes } from "./actions";

type Tube = { id: string; barcode: string | null; tube: string | null; items: string[]; created_at: string;
  order: { id: string; urgency: string; patient: { id: string; first_name: string; last_name: string; file_number: string } | null } | null };
const OUT = "Consultations externes";
const since = (d: string) => { const m = Math.round((Date.now() - +new Date(d)) / 60_000); return m < 60 ? `${m} min` : m < 1440 ? `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")}` : `${Math.floor(m / 1440)} j`; };

/**
 * Tournée de prélèvements : les tubes à prélever, regroupés par unité de soins (lit du patient hospitalisé) puis
 * consultations externes, urgences en tête. On coche les tubes prélevés et on les marque en une fois ; imprimable.
 */
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requireRole(["admin", "labo", "infirmier", "medecin"]);
  const sp = await searchParams;
  const supabase = await createClient();
  const { data: raw } = await supabase.from("lab_specimens")
    .select("id, barcode, tube, items, created_at, order:lab_orders!inner(id, urgency, status, patient:patients(id, first_name, last_name, file_number))")
    .eq("status", "a_prelever").not("order.status", "in", "(annulee,validee)").order("created_at").limit(500);
  const tubes = (raw ?? []) as unknown as Tube[];
  const pids = [...new Set(tubes.map((t) => t.order?.patient?.id).filter((x): x is string => !!x))];
  const itemIds = [...new Set(tubes.flatMap((t) => t.items ?? []))];
  const [{ data: adms }, { data: its }] = await Promise.all([
    pids.length ? supabase.from("admissions").select("patient_id, ward:wards(id, name), bed:beds(room, number)").in("patient_id", pids).eq("status", "en_cours") : Promise.resolve({ data: [] }),
    itemIds.length ? supabase.from("lab_order_items").select("id, test_name").in("id", itemIds) : Promise.resolve({ data: [] }),
  ]);
  const where = new Map(((adms ?? []) as unknown as { patient_id: string; ward: { id: string; name: string } | null; bed: { room: string | null; number: string | null } | null }[])
    .map((a) => [a.patient_id, { ward: a.ward, bed: a.bed ? [a.bed.room, a.bed.number].filter(Boolean).join("-") : "" }]));
  const testName = new Map(((its ?? []) as { id: string; test_name: string }[]).map((i) => [i.id, i.test_name]));
  const wards = new Map<string, string>();
  for (const w of where.values()) if (w.ward) wards.set(w.ward.id, w.ward.name);
  const shown = tubes.filter((t) => !sp.unite || (sp.unite === "externe" ? !where.get(t.order?.patient?.id ?? "")?.ward : where.get(t.order?.patient?.id ?? "")?.ward?.id === sp.unite));
  const groups = new Map<string, Tube[]>();
  for (const t of shown) { const k = where.get(t.order?.patient?.id ?? "")?.ward?.name ?? OUT; groups.set(k, [...(groups.get(k) ?? []), t]); }
  const ordered = [...groups].sort(([a], [b]) => (a === OUT ? 1 : b === OUT ? -1 : a.localeCompare(b)))
    .map(([k, list]) => [k, list.sort((x, y) => Number(y.order?.urgency === "urgent") - Number(x.order?.urgency === "urgent") || x.created_at.localeCompare(y.created_at))] as const);
  return (
    <>
      <PageHeader title="Tournée de prélèvements" subtitle={`${shown.length} tube(s) à prélever${sp.unite ? "" : " dans l'établissement"}`} actions={<PrintButton label="Imprimer la tournée" />} />
      <form className="flex flex-wrap items-end gap-3 print:hidden">
        <Field label="Unité"><Select name="unite" defaultValue={sp.unite ?? ""}><option value="">Toutes</option>{[...wards].sort((a, b) => a[1].localeCompare(b[1])).map(([id, n]) => <option key={id} value={id}>{n}</option>)}<option value="externe">{OUT}</option></Select></Field>
        <button className="rounded-lg border border-line-strong px-3 py-2 text-sm font-semibold">Filtrer</button>
      </form>
      {sp.ok && <Notice tone="ok">{sp.ok} tube(s) marqué(s) prélevé(s).</Notice>}
      {sp.erreur && <Notice tone="danger"><span data-erreur>{sp.erreur}</span></Notice>}
      {!shown.length ? <Notice tone="ok">Aucun tube à prélever.</Notice> : (
        <form action={collectTubes} className="flex flex-col gap-4" data-tournee>
          {sp.unite && <input type="hidden" name="unite" value={sp.unite} />}
          {ordered.map(([k, list]) => (
            <Card key={k} title={`${k} · ${list.length} tube(s)`}>
              <ul className="divide-y divide-line" data-unite={k}>
                {list.map((t) => {
                  const w = where.get(t.order?.patient?.id ?? "");
                  return (
                    <li key={t.id} className="flex flex-wrap items-center gap-3 py-2" data-tube={t.barcode ?? t.id}>
                      <input type="checkbox" name="tube" value={t.id} aria-label={`Prélevé : ${t.barcode ?? ""} ${t.order?.patient ? fullName(t.order.patient) : ""}`} className="size-5 print:hidden" />
                      <span className="hidden size-4 border border-ink print:inline-block" aria-hidden />
                      <span className="min-w-48 font-medium">{t.order?.patient ? fullName(t.order.patient) : "Patient"} <span className="text-xs text-muted">{t.order?.patient?.file_number}</span></span>
                      {w?.bed && <span className="text-sm">lit {w.bed}</span>}
                      <span className="text-sm"><b>{t.tube ?? "Tube"}</b> · <span className="font-mono">{t.barcode}</span></span>
                      <span className="flex-1 text-sm text-ink-2">{(t.items ?? []).map((i) => testName.get(i)).filter(Boolean).join(", ")}</span>
                      {t.order?.urgency === "urgent" && <Badge tone="danger">urgent</Badge>}
                      <span className="text-xs text-muted">demandé il y a {since(t.created_at)}</span>
                    </li>);
                })}
              </ul>
            </Card>))}
          <div className="print:hidden"><Submit pendingText="Enregistrement…">Marquer les tubes cochés comme prélevés</Submit></div>
        </form>)}
    </>
  );
}
