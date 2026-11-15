import { notFound } from "next/navigation";
import { PrintButton } from "@/components/print-button";
import { PrintHeader } from "@/components/print-header";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { age, dateTimeFr, fullName } from "@/lib/format";
import { flag, paramsOf, range } from "@/lib/lab";
import { LAB_ROLES } from "@/lib/types";

export const metadata = { title: "Compte-rendu d'examens" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const staff = await requireRole(LAB_ROLES);
  const { id } = await params;
  const supabase = await createClient();
  const { data: o } = await supabase.from("lab_orders")
    .select("created_at, status, patient:patients(first_name, last_name, file_number, birth_date, sex), doctor:profiles(full_name), items:lab_order_items(id, test_name, parameters)")
    .eq("id", id).maybeSingle();
  if (!o) notFound();
  const { data: res } = await supabase.from("lab_results").select("results, comment, validated_at, validator:profiles!lab_results_validated_by_fkey(full_name)").eq("order_id", id).maybeSingle();
  const p = o.patient as unknown as { first_name: string; last_name: string; file_number: string; birth_date: string | null; sex: string | null };
  const items = o.items as unknown as { id: string; test_name: string; parameters: unknown }[];
  const results = (res?.results ?? {}) as Record<string, Record<string, string>>;
  const validator = res?.validator as unknown as { full_name: string } | null;

  return (
    <div className="mx-auto max-w-3xl">
      <div className="no-print mb-4 flex justify-end"><PrintButton /></div>
      <article className="print-area rounded-xl border border-line bg-white p-10 text-sm">
        <PrintHeader clinic={staff.clinic} title="COMPTE-RENDU" right={<div className="text-xs text-muted">Laboratoire d&apos;analyses</div>} />
        <div className="mb-6 grid grid-cols-2 gap-4 rounded-lg bg-bg p-4">
          <div><b>{fullName(p)}</b><br />Dossier {p.file_number}<br />{p.sex === "F" ? "Femme" : p.sex === "M" ? "Homme" : ""}{age(p.birth_date) !== null ? `, ${age(p.birth_date)} ans` : ""}</div>
          <div className="text-right">Prescripteur : {(o.doctor as unknown as { full_name: string } | null)?.full_name ?? "—"}<br />Demande : {dateTimeFr(o.created_at)}<br />{res?.validated_at ? `Validé : ${dateTimeFr(res.validated_at)}` : <b className="text-warn">NON VALIDÉ</b>}</div>
        </div>
        {items.map((it) => (
          <section key={it.id} className="mb-6 break-inside-avoid">
            <h2 className="mb-2 border-b border-line pb-1 font-bold uppercase tracking-wide text-primary-strong">{it.test_name}</h2>
            <table className="w-full">
              <thead className="text-left text-xs text-muted"><tr><th className="py-1">Paramètre</th><th>Résultat</th><th>Unité</th><th>Référence</th></tr></thead>
              <tbody>
                {paramsOf(it.parameters).map((prm) => {
                  const v = results[it.id]?.[prm.name] ?? "—";
                  const fl = flag(v, prm);
                  return (
                    <tr key={prm.name}>
                      <td className="py-1 pr-2">{prm.name}</td>
                      <td className={fl ? "py-1 font-bold" : "py-1"}>{v}{fl ? (fl === "haut" ? " ↑" : " ↓") : ""}</td>
                      <td className="py-1 text-muted">{prm.unit ?? ""}</td>
                      <td className="py-1 text-muted">{range(prm)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </section>
        ))}
        {res?.comment && <p className="mb-8"><b>Commentaire :</b> {res.comment}</p>}
        <div className="mt-12 text-right">
          <div className="font-semibold">{validator?.full_name ?? ""}</div>
          <div className="mt-12 text-muted">Signature du biologiste</div>
        </div>
        <p className="mt-10 text-center text-[10px] text-muted">↑ ↓ : valeur hors des valeurs de référence. Document confidentiel couvert par le secret médical.</p>
      </article>
    </div>
  );
}
