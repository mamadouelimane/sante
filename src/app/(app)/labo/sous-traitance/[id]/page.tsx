import Link from "next/link";
import { notFound } from "next/navigation";
import { Notice } from "@/components/ui";
import { PrintButton } from "@/components/print-button";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { age, dateFr, fullName } from "@/lib/format";

/** Bordereau d'envoi au laboratoire de référence (à imprimer et joindre aux tubes). */
export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  await requireRole(["admin", "labo"]);
  const { id } = await params; const sp = await searchParams;
  const supabase = await createClient();
  const { data: r } = await supabase.from("lab_referrals")
    .select("bordereau, status, sent_at, expected_at, note, item_ids, order_id, partner:lab_partners(name, city, contact), sender:profiles!lab_referrals_sent_by_fkey(full_name), order:lab_orders(patient:patients(first_name, last_name, file_number, sex, birth_date))")
    .eq("id", id).maybeSingle();
  if (!r) notFound();
  const R = r as unknown as { bordereau: string; sent_at: string; expected_at: string; note: string | null; item_ids: string[]; order_id: string;
    partner: { name: string; city: string | null; contact: string | null } | null; sender: { full_name: string } | null;
    order: { patient: { first_name: string; last_name: string; file_number: string; sex: string | null; birth_date: string | null } | null } | null };
  const [{ data: its }, { data: tubes }, { data: clinic }] = await Promise.all([
    supabase.from("lab_order_items").select("id, test_name").in("id", R.item_ids),
    supabase.from("lab_specimens").select("barcode, tube, items").eq("order_id", R.order_id).neq("status", "rejete"),
    supabase.from("clinics").select("name").single(),
  ]);
  const tubesFor = ((tubes ?? []) as { barcode: string | null; tube: string | null; items: string[] }[]).filter((t) => t.items?.some((i) => R.item_ids.includes(i)));
  const p = R.order?.patient;
  return (
    <article className="mx-auto max-w-3xl" data-bordereau={R.bordereau}>
      <div className="mb-4 flex items-center justify-between print:hidden">
        <Link href="/labo/sous-traitance" className="text-sm text-primary">← Sous-traitance</Link><PrintButton label="Imprimer le bordereau" />
      </div>
      {sp.ok === "envoye" && <div className="print:hidden"><Notice tone="ok">Envoi enregistré. Imprimez le bordereau et joignez-le aux tubes.</Notice></div>}
      <header className="border-b border-line pb-3">
        <p className="text-sm text-muted">{clinic?.name}</p>
        <h1 className="text-xl font-semibold">Bordereau d&apos;envoi d&apos;analyses · <span className="font-mono">{R.bordereau}</span></h1>
        <p className="text-sm">Envoyé le {dateFr(R.sent_at)}{R.sender ? ` par ${R.sender.full_name}` : ""} · retour attendu le {dateFr(R.expected_at)}</p>
      </header>
      <section className="grid gap-4 py-4 sm:grid-cols-2">
        <div><h2 className="text-xs font-semibold text-muted">Laboratoire destinataire</h2><p className="font-medium">{R.partner?.name}</p><p className="text-sm">{[R.partner?.city, R.partner?.contact].filter(Boolean).join(" · ")}</p></div>
        <div><h2 className="text-xs font-semibold text-muted">Patient</h2><p className="font-medium">{p ? fullName(p) : "—"}</p>
          <p className="text-sm">Dossier {p?.file_number}{p?.sex ? ` · ${p.sex === "F" ? "femme" : "homme"}` : ""}{age(p?.birth_date ?? null) !== null ? ` · ${age(p!.birth_date)} ans` : ""}</p></div>
      </section>
      <table className="w-full border-collapse text-sm" data-no-stack>
        <thead><tr className="border-b border-line text-left"><th className="py-1">Analyse demandée</th><th>Tube</th><th>Code-barres</th></tr></thead>
        <tbody>{(its ?? []).map((i) => {
          const t = tubesFor.find((x) => x.items.includes(i.id as string));
          return <tr key={i.id as string} className="border-b border-line"><td className="py-1.5">{i.test_name as string}</td><td>{t?.tube}</td><td className="font-mono">{t?.barcode}</td></tr>;
        })}</tbody>
      </table>
      {R.note && <p className="mt-3 text-sm"><b>Renseignements :</b> {R.note}</p>}
      <div className="mt-10 grid grid-cols-2 gap-8 text-sm"><p className="border-t border-ink pt-1">Expéditeur (nom, signature)</p><p className="border-t border-ink pt-1">Réception par le laboratoire (date, heure, signature)</p></div>
    </article>
  );
}
