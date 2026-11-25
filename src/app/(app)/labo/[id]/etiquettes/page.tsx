import { notFound } from "next/navigation";
import { PrintButton } from "@/components/print-button";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { age, dateTimeFr, fullName } from "@/lib/format";
import { code128Svg } from "@/lib/code128";
import { LAB_ROLES } from "@/lib/types";
import { TUBE } from "@/lib/lab-quality";

export const metadata = { title: "Étiquettes" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  await requireRole(LAB_ROLES);
  const { id } = await params;
  const supabase = await createClient();
  const { data: o } = await supabase.from("lab_orders").select("id, created_at, patient:patients(first_name, last_name, file_number, birth_date, sex), items:lab_order_items(id, test_name)").eq("id", id).maybeSingle();
  if (!o) notFound();
  const p = o.patient as unknown as { first_name: string; last_name: string; file_number: string; birth_date: string | null; sex: string | null };
  const items = o.items as unknown as { id: string; test_name: string }[];
  const { data: tubes } = await supabase.from("lab_specimens").select("id, barcode, tube, items").eq("order_id", id).in("status", ["a_prelever", "preleve", "recu"]).order("created_at");
  const labels = (tubes ?? []).length ? (tubes ?? []).map((t) => ({ id: t.id, code: `${p.file_number}-${t.barcode}`, text: `${TUBE[t.tube]} · ${items.filter((i) => (t.items as string[]).includes(i.id)).map((i) => i.test_name).join(", ")}` }))
    : items.map((it) => ({ id: it.id, code: `${p.file_number}-${id.slice(0, 6).toUpperCase()}`, text: it.test_name }));
  return (
    <div>
      <div className="no-print mb-4 flex items-center justify-between"><p className="text-sm text-muted">Une étiquette par tube (format 50 × 25 mm). Le code associe le dossier et le tube ; il est scanné à la réception au laboratoire.</p><PrintButton /></div>
      <div className="print-area flex flex-wrap gap-3">
        {labels.map((it) => (
          <div key={it.id} data-label className="flex h-[25mm] w-[50mm] flex-col justify-between overflow-hidden rounded border border-black bg-white p-1 text-[8px] leading-tight text-black">
            <div className="flex justify-between font-bold"><span>{fullName(p)}</span><span>{p.sex ?? ""} {age(p.birth_date) ?? ""}{age(p.birth_date) !== null ? " a" : ""}</span></div>
            <div dangerouslySetInnerHTML={{ __html: code128Svg(it.code, 28) }} className="[&>svg]:h-[9mm] [&>svg]:w-full" />
            <div className="flex justify-between"><span className="font-mono">{it.code}</span><span className="truncate pl-1">{it.text}</span></div>
            <div>{dateTimeFr(o.created_at)}</div>
          </div>
        ))}
      </div>
    </div>
  );
}
