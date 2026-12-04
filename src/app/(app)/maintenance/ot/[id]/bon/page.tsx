import Link from "next/link";
import { notFound } from "next/navigation";
import { PrintButton } from "@/components/print-button";
import { getStaff } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateTimeFr, fcfa } from "@/lib/format";
import { CRITICALITY, WO_KIND, WO_PRIORITY, WO_STATUS } from "@/lib/labels";

export const metadata = { title: "Bon de travail" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const staff = await getStaff();
  const { id } = await params;
  const supabase = await createClient();
  const { data: w } = await supabase.from("work_orders").select("*, equipment:equipment(name, inventory_number, location, criticality, brand, model, serial_number), reporter:profiles!work_orders_reported_by_fkey(full_name), assignee:profiles!work_orders_assigned_to_fkey(full_name)").eq("id", id).maybeSingle();
  if (!w) notFound();
  const [{ data: parts }, { data: acc }, { data: c }] = await Promise.all([
    supabase.from("work_order_parts").select("quantity, unit_cost, part:spare_parts(name, reference)").eq("work_order_id", id),
    supabase.from("work_order_acceptances").select("signer_name, satisfied, comment, accepted_at").eq("work_order_id", id).maybeSingle(),
    supabase.from("clinics").select("name").eq("id", staff.clinic_id).single(),
  ]);
  const e = w.equipment as { name: string; inventory_number: string | null; location: string | null; criticality: number; brand: string | null; model: string | null; serial_number: string | null } | null;
  const row = (k: string, v: React.ReactNode) => <tr><td className="w-48 border border-line px-2 py-1 font-semibold">{k}</td><td className="border border-line px-2 py-1">{v}</td></tr>;
  return (
    <div className="mx-auto max-w-3xl bg-surface p-8 text-sm print:p-0" data-bon={w.number}>
      <div className="mb-6 flex justify-between print:hidden"><Link className="text-primary" href={`/maintenance/ot/${id}`}>← Ordre de travail</Link><PrintButton /></div>
      <div className="flex justify-between border-b border-ink pb-3"><div className="text-base font-bold">{c?.name}<div className="text-sm font-normal">Services techniques et biomédical</div></div><div className="text-right"><div className="text-lg font-bold">Bon de travail {w.number}</div><div>{WO_STATUS[w.status]?.label}</div></div></div>
      <table className="mt-4 w-full border-collapse">
        <tbody>
          {row("Nature", `${WO_KIND[w.kind]} · priorité ${WO_PRIORITY[w.priority]?.label.toLowerCase()}`)}
          {row("Objet", w.title)}
          {row("Équipement", e ? `${e.name}${e.inventory_number ? ` · n° ${e.inventory_number}` : ""}${e.brand ? ` · ${e.brand} ${e.model ?? ""}` : ""}${e.serial_number ? ` · série ${e.serial_number}` : ""} · ${CRITICALITY[e.criticality]}` : "—")}
          {row("Lieu", e?.location ?? w.location ?? "—")}
          {row("Demandé par", `${(w.reporter as { full_name: string } | null)?.full_name ?? "—"} le ${dateTimeFr(w.reported_at)}`)}
          {row("Description", w.description ?? "")}
          {row("Technicien", (w.assignee as { full_name: string } | null)?.full_name ?? "—")}
          {row("Début / fin", `${w.started_at ? dateTimeFr(w.started_at) : "—"} / ${w.finished_at ? dateTimeFr(w.finished_at) : "—"}`)}
          {row("Diagnostic", w.diagnosis ?? "")}
          {row("Travaux réalisés", w.action_taken ?? "")}
          {row("Main-d'œuvre", `${w.labor_hours ?? 0} h`)}
          {row("Prestataire extérieur", w.external_provider ? `${w.external_provider} · ${fcfa(w.external_cost)}` : "—")}
        </tbody>
      </table>
      <h2 className="mt-4 font-semibold">Pièces utilisées</h2>
      <table className="mt-1 w-full border-collapse">
        <tbody>{((parts ?? []) as unknown as { quantity: number; unit_cost: number; part: { name: string; reference: string | null } }[]).map((p, i) => <tr key={i}><td className="border border-line px-2 py-1">{p.part.name} {p.part.reference ? `(${p.part.reference})` : ""}</td><td className="border border-line px-2 py-1 text-right">{p.quantity}</td><td className="border border-line px-2 py-1 text-right">{fcfa(p.quantity * p.unit_cost)}</td></tr>)}
          {(parts ?? []).length === 0 && <tr><td className="border border-line px-2 py-1 text-muted">Aucune</td></tr>}</tbody>
      </table>
      <div className="mt-8 grid grid-cols-2 gap-6">
        <div className="h-28 border border-line p-2"><div className="font-semibold">Le technicien</div><div className="text-xs text-muted">Nom, date et signature</div></div>
        <div className="h-28 border border-line p-2" data-visa><div className="font-semibold">Réception par le service</div>
          {acc ? <div className="text-xs">{acc.signer_name} le {dateTimeFr(acc.accepted_at)} — {acc.satisfied ? "travaux acceptés" : `réserves : ${acc.comment}`}</div> : <div className="text-xs text-muted">Nom, date et signature</div>}</div>
      </div>
    </div>
  );
}
