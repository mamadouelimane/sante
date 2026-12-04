import Link from "next/link";
import { notFound } from "next/navigation";
import { PrintButton } from "@/components/print-button";
import { Audiogram, AUDIO_FREQ } from "@/components/audiogram";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, fullName } from "@/lib/format";

export const metadata = { title: "Audiogramme" };

export default async function Page({ params }: { params: Promise<{ code: string; id: string }> }) {
  const staff = await requireRole(["admin", "medecin", "infirmier"]);
  const { code, id } = await params;
  if (code !== "ORL") notFound();
  const supabase = await createClient();
  const { data: e } = await supabase.from("specialty_exams").select("created_at, data, results, alerts, patient:patients(first_name, last_name, file_number), author:profiles(full_name)").eq("id", id).eq("form", "orl_audiometrie").maybeSingle();
  if (!e) notFound();
  const { data: c } = await supabase.from("clinics").select("name").eq("id", staff.clinic_id).single();
  const d = e.data as Record<string, number | null>, r = e.results as Record<string, string | number>;
  const v = (side: string) => AUDIO_FREQ.map((f) => (d[`${side}_${f}`] === undefined || d[`${side}_${f}`] === null ? null : Number(d[`${side}_${f}`])));
  return (
    <div className="mx-auto max-w-3xl bg-surface p-8 text-sm print:p-0">
      <div className="mb-6 flex justify-between print:hidden"><Link className="text-primary" href="/services-cliniques/ORL/audiogrammes">← Audiogrammes</Link><PrintButton /></div>
      <div className="border-b border-ink pb-3"><div className="text-base font-bold">{c?.name} — service ORL</div><div>{fullName(e.patient as unknown as { first_name: string; last_name: string })} · dossier {(e.patient as unknown as { file_number: string }).file_number} · {dateFr(e.created_at)}</div></div>
      <h1 className="mt-4 text-lg font-bold">Audiométrie tonale liminaire</h1>
      <div className="mt-4"><Audiogram od={v("od")} og={v("og")} /></div>
      <p className="mt-2 text-xs"><span className="text-[#c0392b]">○ oreille droite</span> · <span className="text-[#1d5fa8]">✕ oreille gauche</span></p>
      <table className="mt-4 w-full border-collapse text-sm" data-seuils>
        <thead><tr><th className="border border-line px-2 py-1 text-left">Oreille</th>{AUDIO_FREQ.map((f) => <th key={f} className="border border-line px-2 py-1">{f} Hz</th>)}<th className="border border-line px-2 py-1">Perte moyenne</th><th className="border border-line px-2 py-1">Classification (BIAP)</th></tr></thead>
        <tbody>
          <tr><td className="border border-line px-2 py-1">Droite</td>{v("od").map((x, i) => <td key={i} className="border border-line px-2 py-1 text-center">{x ?? ""}</td>)}<td className="border border-line px-2 py-1 text-center">{r.perte_moyenne_od_db} dB</td><td className="border border-line px-2 py-1 text-center">{r.classification_od}</td></tr>
          <tr><td className="border border-line px-2 py-1">Gauche</td>{v("og").map((x, i) => <td key={i} className="border border-line px-2 py-1 text-center">{x ?? ""}</td>)}<td className="border border-line px-2 py-1 text-center">{r.perte_moyenne_og_db} dB</td><td className="border border-line px-2 py-1 text-center">{r.classification_og}</td></tr>
        </tbody>
      </table>
      {(e.alerts as string[]).length > 0 && <ul className="mt-4 list-disc pl-5 text-danger">{(e.alerts as string[]).map((a) => <li key={a}>{a}</li>)}</ul>}
      <p className="mt-10 text-right">{(e.author as unknown as { full_name: string } | null)?.full_name ?? ""}</p>
    </div>
  );
}
