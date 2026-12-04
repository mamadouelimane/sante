import Link from "next/link";
import { notFound } from "next/navigation";
import { PrintButton } from "@/components/print-button";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { age, dateFr, fullName } from "@/lib/format";
import { GLASS_OPTIONS, LENS, USAGE, rx } from "@/lib/optics";

export const metadata = { title: "Ordonnance de lunettes" };

export default async function Page({ params }: { params: Promise<{ code: string; id: string }> }) {
  const staff = await requireRole(["admin", "medecin", "infirmier"]);
  const { code, id } = await params;
  if (code !== "OPH") notFound();
  const supabase = await createClient();
  const { data: o } = await supabase.from("optical_prescriptions").select("*, patient:patients(first_name, last_name, file_number, birth_date), prescriber:profiles(full_name)").eq("id", id).maybeSingle();
  if (!o) notFound();
  const { data: c } = await supabase.from("clinics").select("name, address, phone").eq("id", staff.clinic_id).single();
  const p = o.patient as { first_name: string; last_name: string; file_number: string; birth_date: string | null };
  const f = (x: number | null) => (x === null ? "" : x.toFixed(2).replace(".", ","));
  return (
    <div className="mx-auto max-w-2xl bg-surface p-8 text-sm print:p-0" data-ordonnance-lunettes>
      <div className="mb-6 flex justify-between print:hidden"><Link className="text-primary" href="/services-cliniques/OPH/lunettes">← Ordonnances de lunettes</Link><PrintButton /></div>
      <div className="flex justify-between border-b border-ink pb-3"><div><div className="text-base font-bold">{c?.name}</div><div className="text-muted">{c?.address}</div><div className="text-muted">{c?.phone}</div></div><div className="text-right"><div className="font-semibold">Service d&apos;ophtalmologie</div><div>{(o.prescriber as { full_name: string } | null)?.full_name}</div></div></div>
      <p className="mt-4 text-right">Le {dateFr(o.created_at)}</p>
      <p className="mt-2"><b>{fullName(p)}</b>{p.birth_date ? `, ${age(p.birth_date)}` : ""} · dossier {p.file_number}</p>
      <h1 className="mt-6 text-center text-lg font-bold">Ordonnance de verres correcteurs</h1>
      <table className="mx-auto mt-4 border-collapse text-sm" data-refraction>
        <thead><tr><th className="border border-line px-3 py-1" /><th className="border border-line px-3 py-1">Sphère</th><th className="border border-line px-3 py-1">Cylindre</th><th className="border border-line px-3 py-1">Axe</th></tr></thead>
        <tbody>
          <tr><td className="border border-line px-3 py-1 font-semibold">Œil droit (OD)</td><td className="border border-line px-3 py-1 text-center">{f(o.od_sphere)}</td><td className="border border-line px-3 py-1 text-center">{f(o.od_cylinder)}</td><td className="border border-line px-3 py-1 text-center">{o.od_axis ?? ""}{o.od_axis !== null ? "°" : ""}</td></tr>
          <tr><td className="border border-line px-3 py-1 font-semibold">Œil gauche (OG)</td><td className="border border-line px-3 py-1 text-center">{f(o.og_sphere)}</td><td className="border border-line px-3 py-1 text-center">{f(o.og_cylinder)}</td><td className="border border-line px-3 py-1 text-center">{o.og_axis ?? ""}{o.og_axis !== null ? "°" : ""}</td></tr>
        </tbody>
      </table>
      <p className="mt-3 text-center">OD : {rx(o.od_sphere, o.od_cylinder, o.od_axis)} · OG : {rx(o.og_sphere, o.og_cylinder, o.og_axis)}</p>
      <ul className="mt-4 space-y-1">
        {o.addition ? <li>Addition : +{f(o.addition)} dioptrie(s)</li> : null}
        {o.pupillary_distance ? <li>Écart pupillaire : {String(o.pupillary_distance).replace(".", ",")} mm</li> : null}
        <li>{LENS[o.lens_type]} · {USAGE[o.usage]}</li>
        {(o.options as string[]).length > 0 && <li>{(o.options as string[]).map((x) => GLASS_OPTIONS[x]).join(", ")}</li>}
        {o.notes && <li>{o.notes}</li>}
      </ul>
      <p className="mt-12 text-right">Signature et cachet du médecin</p>
    </div>
  );
}
