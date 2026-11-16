import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { PrintButton } from "@/components/print-button";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { qrSvg } from "@/lib/qr";

export const metadata = { title: "Étiquette équipement" };

/** Étiquette à coller sur l'appareil : le QR code ouvre directement le signalement de panne. */
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const staff = await requireRole(["admin", "technique", "direction"]);
  const { id } = await params;
  const supabase = await createClient();
  const { data: e } = await supabase.from("equipment").select("name, inventory_number, location").eq("id", id).maybeSingle();
  if (!e) notFound();
  const h = await headers();
  const url = `${h.get("x-forwarded-proto") ?? "https"}://${h.get("host")}/maintenance/signaler?eq=${id}`;
  const svg = await qrSvg(url);
  return (
    <div className="mx-auto max-w-md">
      <div className="no-print mb-4 flex justify-end"><PrintButton /></div>
      <article className="print-area flex items-center gap-4 rounded-xl border-2 border-ink bg-white p-4" data-label>
        <div className="w-32 shrink-0" dangerouslySetInnerHTML={{ __html: svg }} />
        <div className="text-sm">
          <div className="text-xs uppercase text-muted">{staff.clinic.name}</div>
          <div className="text-base font-bold">{e.name}</div>
          <div className="font-mono text-lg">{e.inventory_number}</div>
          {e.location && <div>{e.location}</div>}
          <div className="mt-2 text-xs">En cas de panne : scannez ce code pour prévenir la maintenance.</div>
        </div>
      </article>
    </div>
  );
}
