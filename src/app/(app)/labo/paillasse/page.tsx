import Link from "next/link";
import { Badge, Card, Field, Input, Notice, PageHeader, Select } from "@/components/ui";
import { Submit } from "@/components/submit";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { fullName } from "@/lib/format";
import { paramsOf } from "@/lib/lab";
import { LAB_CATEGORY } from "@/lib/tariffs";
import { saveBench } from "./actions";

type Item = { id: string; test_id: string; test_name: string; parameters: unknown;
  order: { id: string; urgency: string; status: string; patient: { first_name: string; last_name: string; file_number: string } | null } };

/**
 * Plan de travail d'un poste (paillasse) : les analyses du poste dont le tube est reçu au laboratoire et qui attendent
 * un résultat, regroupées par analyse, urgences en tête. Saisie en série, en un seul envoi.
 */
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requireRole(["admin", "labo"]);
  const sp = await searchParams;
  const supabase = await createClient();
  const { data: cats } = await supabase.from("lab_tests").select("category").eq("active", true);
  const postes = [...new Set((cats ?? []).map((c) => c.category ?? "autre"))].sort((a, b) => (LAB_CATEGORY[a] ?? a).localeCompare(LAB_CATEGORY[b] ?? b));
  const poste = postes.includes(sp.poste ?? "") ? sp.poste! : null;
  const picker = (
    <nav aria-label="Postes du laboratoire" className="flex flex-wrap gap-2 print:hidden">
      {postes.map((p) => <Link key={p} href={`/labo/paillasse?poste=${p}`} aria-current={p === poste ? "page" : undefined}
        className={`rounded-full border px-3 py-1.5 text-sm font-medium ${p === poste ? "border-primary bg-primary-soft text-primary" : "border-line-strong"}`}>{LAB_CATEGORY[p] ?? p}</Link>)}
    </nav>
  );
  const header = <PageHeader title="Paillasse" subtitle={poste ? `${LAB_CATEGORY[poste] ?? poste} · plan de travail et saisie en série` : "Plan de travail par poste et saisie en série"} />;
  if (!poste) return <>{header}{picker}<Notice tone="info">Choisissez un poste.</Notice></>;

  // tubes reçus au laboratoire (pas encore conservés ni détruits)
  const { data: tubes } = await supabase.from("lab_specimens").select("items, barcode, order_id").in("status", ["recu", "analyse"]).limit(2000);
  const received = new Map<string, string | null>();
  for (const t of (tubes ?? []) as { items: string[] | null; barcode: string | null }[]) for (const i of t.items ?? []) received.set(i, t.barcode);
  const ids = [...received.keys()];
  const { data: raw } = ids.length ? await supabase.from("lab_order_items")
    .select("id, test_id, test_name, parameters, order:lab_orders!inner(id, urgency, status, patient:patients(first_name, last_name, file_number)), test:lab_tests!inner(category)")
    .in("id", ids).eq("test.category", poste).in("order.status", ["prelevee", "resultats"]) : { data: [] };
  const items = (raw ?? []) as unknown as Item[];
  const orderIds = [...new Set(items.map((i) => i.order.id))];
  const { data: res } = orderIds.length ? await supabase.from("lab_results").select("order_id, results, validated_at").in("order_id", orderIds) : { data: [] };
  const R = new Map((res ?? []).map((r) => [r.order_id as string, r as { results: Record<string, Record<string, string>> | null; validated_at: string | null }]));
  // à saisir : demande non validée et au moins un paramètre sans valeur
  const todo = items.filter((i) => {
    const r = R.get(i.order.id);
    if (r?.validated_at) return false;
    const v = r?.results?.[i.id] ?? {};
    return paramsOf(i.parameters).some((p) => !String(v[p.name] ?? "").trim());
  });
  const byTest = new Map<string, Item[]>();
  for (const i of todo) byTest.set(i.test_name, [...(byTest.get(i.test_name) ?? []), i]);
  const tables = [...byTest].sort(([a], [b]) => a.localeCompare(b))
    .map(([name, list]) => [name, list.sort((x, y) => Number(y.order.urgency === "urgent") - Number(x.order.urgency === "urgent"))] as const);

  return (
    <>
      {header}{picker}
      {sp.ok && <Notice tone="ok">{sp.ok} demande(s) enregistrée(s){sp.mode === "tech" ? " et validée(s) techniquement" : ""}. La validation biologique se fait demande par demande.</Notice>}
      {sp.erreur && <Notice tone="danger"><span data-erreur>{sp.erreur}</span></Notice>}
      {!todo.length ? <Notice tone="ok">Rien en attente à ce poste : aucun tube reçu sans résultat.</Notice> : (
        <form action={saveBench} className="flex flex-col gap-4" data-paillasse>
          <input type="hidden" name="poste" value={poste} />
          {tables.map(([name, list]) => {
            const params = paramsOf(list[0].parameters);
            return (
              <Card key={name} title={`${name} · ${list.length}`}>
                <div className="overflow-x-auto" data-bench-test={name}>
                  <table className="w-full text-sm" data-no-stack>
                    <thead><tr className="text-left text-xs text-muted"><th className="py-1 pr-3">Patient</th><th className="pr-3">Tube</th>
                      {params.map((p) => <th key={p.name} className="pr-3">{p.name}{p.unit ? ` (${p.unit})` : ""}{p.min != null && p.max != null ? <span className="block font-normal">réf. {p.min}–{p.max}</span> : null}</th>)}</tr></thead>
                    <tbody>{list.map((i) => {
                      const v = R.get(i.order.id)?.results?.[i.id] ?? {};
                      return (
                        <tr key={i.id} className="border-t border-line" data-bench-row={i.order.patient?.file_number} data-bench-order={i.order.id}>
                          <td className="py-1.5 pr-3"><Link href={`/labo/${i.order.id}`} className="font-medium">{i.order.patient ? fullName(i.order.patient) : "Patient"}</Link>
                            <span className="block text-xs text-muted">{i.order.patient?.file_number}</span>{i.order.urgency === "urgent" && <Badge tone="danger">urgent</Badge>}</td>
                          <td className="pr-3 font-mono text-xs">{received.get(i.id)}</td>
                          {params.map((p) => String(v[p.name] ?? "").trim() ? (
                            // déjà saisi : affiché, pas renvoyé (seules les valeurs tapées partent avec la série)
                            <td key={p.name} className="pr-3 text-ink-2" data-existing>{v[p.name]}</td>
                          ) : (
                            <td key={p.name} className="pr-3"><label className="sr-only" htmlFor={`${i.id}-${p.name}`}>{p.name} — {i.order.patient ? fullName(i.order.patient) : ""}</label>
                              <Input id={`${i.id}-${p.name}`} name={`r__${i.order.id}__${i.id}__${p.name}`} className="w-28" inputMode={p.min != null || p.max != null ? "decimal" : undefined} /></td>))}
                        </tr>);
                    })}</tbody>
                  </table>
                </div>
              </Card>);
          })}
          <Field label="Enregistrement"><Select name="mode" defaultValue="save"><option value="save">Enregistrer</option><option value="tech">Enregistrer et valider techniquement</option></Select></Field>
          <div><Submit pendingText="Enregistrement…">Enregistrer la série</Submit></div>
        </form>)}
    </>
  );
}
