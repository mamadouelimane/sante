import { notFound } from "next/navigation";
import { PrintButton } from "@/components/print-button";
import { getStaff } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, dateTimeFr } from "@/lib/format";

export const metadata = { title: "Procès-verbal d'élimination" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const staff = await getStaff();
  const { id } = await params;
  const supabase = await createClient();
  const { data: e } = await supabase.from("archive_eliminations").select("*, executor:profiles!archive_eliminations_executed_by_fkey(full_name)").eq("id", id).maybeSingle();
  if (!e || e.status !== "executee") notFound();
  const [{ data: units }, { data: steps }, { data: clinic }] = await Promise.all([
    supabase.from("archive_elimination_units").select("unit:archive_units(id, number, title, date_from, date_to, medium, series:archive_series(code, title, retention_years, legal_basis))").eq("elimination_id", id),
    supabase.from("approvals").select("label, status, decided_at, decider:profiles!approvals_decided_by_fkey(full_name)").eq("object_type", "elimination_archives").eq("object_id", id).eq("status", "approuve").order("position"),
    supabase.from("clinics").select("name").eq("id", staff.clinic_id).maybeSingle(),
  ]);
  const rows = ((units ?? []) as unknown as { unit: { id: string; number: string; title: string; date_from: string | null; date_to: string | null; medium: string; series: { code: string; title: string; retention_years: number; legal_basis: string | null } | null } }[]).map((r) => r.unit).sort((a, b) => a.number.localeCompare(b.number));
  return (
    <div className="mx-auto max-w-3xl bg-white p-8 text-[13px] text-black print:p-0" data-elim-pv>
      <div className="mb-4 flex justify-end print:hidden"><PrintButton /></div>
      <p className="text-sm">{clinic?.name}</p>
      <h1 className="mt-4 text-center text-xl font-bold">Procès-verbal d&apos;élimination d&apos;archives n° {e.number}</h1>
      <p className="mt-4">Les documents ci-dessous, dont la durée d&apos;utilité administrative est échue et qui ne font l&apos;objet d&apos;aucune mesure de gel, ont été détruits le {dateTimeFr(e.executed_at)} par {(e.executor as { full_name: string } | null)?.full_name}, selon le mode : {e.method ?? "—"}.</p>
      <table className="mt-4 w-full border-collapse text-xs">
        <thead><tr>{["Cote", "Intitulé", "Série", "Dates extrêmes", "DUA"].map((h) => <th key={h} className="border border-black px-2 py-1 text-left">{h}</th>)}</tr></thead>
        <tbody>{rows.map((u) => <tr key={u.id}><td className="border border-black px-2 py-1">{u.number}</td><td className="border border-black px-2 py-1">{u.title}</td><td className="border border-black px-2 py-1">{u.series?.code}</td>
          <td className="border border-black px-2 py-1">{u.date_from ? dateFr(u.date_from) : "—"} – {u.date_to ? dateFr(u.date_to) : "—"}</td><td className="border border-black px-2 py-1">{u.series?.retention_years} ans</td></tr>)}</tbody>
      </table>
      <p className="mt-2">Nombre d&apos;unités détruites : {rows.length}.</p>
      <h2 className="mt-6 font-bold">Autorisations</h2>
      <ul className="mt-1 list-disc pl-6">{((steps ?? []) as unknown as { label: string; decided_at: string; decider: { full_name: string } | null }[]).map((s, i) => <li key={i}>{s.label} : {s.decider?.full_name}, le {dateTimeFr(s.decided_at)}</li>)}</ul>
      <div className="mt-12 grid grid-cols-2 gap-8"><div>Le responsable des archives<div className="mt-16 border-t border-black" /></div><div>Le directeur<div className="mt-16 border-t border-black" /></div></div>
    </div>
  );
}
