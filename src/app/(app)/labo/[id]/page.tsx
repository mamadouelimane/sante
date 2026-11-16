import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, Card, Field, LinkButton, Notice, PageHeader, Textarea, cx } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateTimeFr, fullName } from "@/lib/format";
import { LAB_STATUS } from "@/lib/labels";
import { critical, flag, paramsOf, range } from "@/lib/lab";
import { BILLING, LAB_ROLES } from "@/lib/types";
import { cancelOrder, markCollected, saveResults } from "../actions";

const OK: Record<string, string> = { enregistre: "Résultats enregistrés.", valide: "Résultats validés. Le compte-rendu peut être imprimé." };

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(LAB_ROLES);
  const { id } = await params;
  const sp = await searchParams;
  const supabase = await createClient();
  const { data: o } = await supabase.from("lab_orders")
    .select("id, status, created_at, patient:patients(id, first_name, last_name, file_number), doctor:profiles(full_name), items:lab_order_items(id, test_name, parameters, price)")
    .eq("id", id).maybeSingle();
  if (!o) notFound();
  const { data: res } = await supabase.from("lab_results").select("results, comment, validated_at, validator:profiles!lab_results_validated_by_fkey(full_name)").eq("order_id", id).maybeSingle();
  const patient = o.patient as unknown as { id: string; first_name: string; last_name: string; file_number: string };
  const items = o.items as unknown as { id: string; test_name: string; parameters: unknown; price: number }[];
  const results = (res?.results ?? {}) as Record<string, Record<string, string>>;
  const canEnter = ["admin", "labo"].includes(staff.role) && o.status !== "annulee";
  const locked = o.status === "validee";
  const save = saveResults.bind(null, id);

  return (
    <>
      <PageHeader title={`Examens — ${fullName(patient)}`}
        subtitle={`${patient.file_number} · demandé le ${dateTimeFr(o.created_at)} par ${(o.doctor as unknown as { full_name: string } | null)?.full_name ?? "—"}`}
        actions={<>
          <Badge tone={LAB_STATUS[o.status]?.tone}>{LAB_STATUS[o.status]?.label}</Badge>
          <LinkButton variant="secondary" href={`/labo/${id}/etiquettes`}>Étiquettes des tubes</LinkButton>
          {o.status === "demandee" && <form action={markCollected.bind(null, id)}><Submit variant="secondary" pendingText="…">Prélèvement fait</Submit></form>}
          {(o.status === "validee" || o.status === "resultats") && <LinkButton variant="secondary" href={`/labo/${id}/imprimer`}>Compte-rendu</LinkButton>}
          {can(staff, BILLING) && <LinkButton variant="secondary" href={`/factures/nouvelle?patient=${patient.id}&labo=${id}`}>Facturer</LinkButton>}
        </>} />
      {sp.ok && <Notice tone="ok">{OK[sp.ok]}</Notice>}
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      {locked && <Notice tone="info">Résultats validés{res?.validated_at ? ` le ${dateTimeFr(res.validated_at)}` : ""}. Ils ne sont plus modifiables.</Notice>}

      <form action={save} className="flex flex-col gap-6">
        {items.map((it) => (
          <Card key={it.id} title={it.test_name}>
            <table className="w-full text-sm">
              <thead className="text-left text-xs uppercase text-muted">
                <tr><th className="py-2">Paramètre</th><th>Résultat</th><th>Unité</th><th>Valeurs de référence</th></tr>
              </thead>
              <tbody className="divide-y divide-line">
                {paramsOf(it.parameters).map((p) => {
                  const val = results[it.id]?.[p.name] ?? "";
                  const fl = flag(val, p);
                  const cr = critical(val, p);
                  return (
                    <tr key={p.name}>
                      <td className="py-2 pr-3 font-medium">{p.name}</td>
                      <td className="py-2 pr-3">
                        {canEnter && !locked ? (
                          <input name={`r__${it.id}__${p.name}`} defaultValue={val}
                            className={cx("w-36 rounded-lg border px-2 py-1", fl ? "border-danger bg-danger-soft font-bold text-danger" : "border-line")} />
                        ) : (
                          <span className={cx(fl && "font-bold text-danger")}>{val || "—"}</span>
                        )}
                        {fl && <span className="ml-2 text-xs font-bold text-danger">{fl === "haut" ? "↑ élevé" : "↓ bas"}</span>}
                        {cr && <span className="ml-2"><Badge tone="danger">VALEUR CRITIQUE</Badge></span>}
                      </td>
                      <td className="py-2 pr-3 text-muted">{p.unit ?? ""}</td>
                      <td className="py-2 text-muted">{range(p)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </Card>
        ))}
        <Card title="Commentaire du biologiste">
          {canEnter && !locked ? <Field label=""><Textarea name="comment" defaultValue={res?.comment ?? ""} /></Field> : <p className="text-sm">{res?.comment ?? "—"}</p>}
        </Card>
        {canEnter && !locked && (
          <div className="flex flex-wrap gap-3">
            <Submit name="validate" value="0" variant="secondary">Enregistrer</Submit>
            <Submit name="validate" value="1">Enregistrer et valider</Submit>
          </div>
        )}
        {!canEnter && o.status !== "validee" && <p className="text-sm text-muted">La saisie des résultats est réservée au laboratoire.</p>}
      </form>
      {o.status !== "validee" && o.status !== "annulee" && (
        <form action={cancelOrder.bind(null, id)} className="mt-6"><Submit variant="ghost" pendingText="…">Annuler la demande</Submit></form>
      )}
      <p className="mt-6 text-sm"><Link className="text-primary" href="/labo">← Retour au laboratoire</Link></p>
    </>
  );
}
