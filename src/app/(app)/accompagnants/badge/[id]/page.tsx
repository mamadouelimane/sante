import Link from "next/link";
import { notFound } from "next/navigation";
import { PrintButton } from "@/components/print-button";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, fullName } from "@/lib/format";

export const metadata = { title: "Badge d'accompagnant" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const staff = await requireRole(["admin", "accueil", "infirmier", "medecin", "direction", "caisse"]);
  const { id } = await params;
  const supabase = await createClient();
  const { data: c } = await supabase.from("companions").select("full_name, relationship, badge, meals, lodging, started_at, admission:admissions(patient:patients(first_name, last_name), ward:wards(name, id), bed:beds(number))").eq("id", id).maybeSingle();
  if (!c) notFound();
  const a = c.admission as unknown as { patient: { first_name: string; last_name: string }; ward: { name: string; id: string }; bed: { number: string } | null };
  const [{ data: cl }, { data: r }] = await Promise.all([supabase.from("clinics").select("name").eq("id", staff.clinic_id).single(), supabase.from("ward_visit_rules").select("visit_from, visit_to").eq("ward_id", a.ward.id).maybeSingle()]);
  return (
    <div className="mx-auto max-w-sm p-6">
      <div className="mb-4 flex justify-between print:hidden"><Link className="text-sm text-primary" href="/accompagnants">← Accompagnants</Link><PrintButton /></div>
      <div className="rounded-xl border-2 border-ink p-4 text-sm" data-badge={c.badge}>
        <div className="text-xs uppercase text-muted">{cl?.name}</div>
        <div className="mt-1 text-lg font-bold">ACCOMPAGNANT</div>
        <div className="mt-2 text-base font-semibold">{c.full_name}</div>
        <div>{c.relationship ? `${c.relationship} de ` : "Accompagne "}{fullName(a.patient)}</div>
        <div>{a.ward.name}{a.bed ? `, lit ${a.bed.number}` : ""}</div>
        <div className="mt-2 text-xs">{c.meals ? "Repas · " : ""}{c.lodging ? "Hébergement · " : ""}depuis le {dateFr(c.started_at)}{r?.visit_from ? ` · visites ${String(r.visit_from).slice(0, 5)}–${String(r.visit_to).slice(0, 5)}` : ""}</div>
        <div className="mt-3 font-mono text-lg tracking-widest">{c.badge}</div>
        <div className="mt-1 text-[10px] text-muted">Badge à porter de façon visible ; à rendre à la sortie du patient.</div>
      </div>
    </div>
  );
}
