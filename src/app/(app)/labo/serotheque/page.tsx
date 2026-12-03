import Link from "next/link";
import { Badge, Card, Field, Input, Notice, PageHeader } from "@/components/ui";
import { Submit } from "@/components/submit";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, fullName } from "@/lib/format";
import { destroyTubes, storeTube } from "./actions";

type T = { id: string; barcode: string | null; tube: string | null; items: string[]; stored_at: string | null; storage_location: string | null; order_id: string;
  order: { patient: { first_name: string; last_name: string; file_number: string } | null } | null };

/**
 * Sérothèque : tubes conservés après analyse, par emplacement, avec leur ancienneté. La durée de conservation est choisie
 * par le laboratoire (aucune durée n'est imposée par défaut) ; les tubes qui la dépassent sont proposés à la destruction.
 */
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requireRole(["admin", "labo"]);
  const sp = await searchParams;
  const supabase = await createClient();
  const days = Number(sp.jours) > 0 ? Math.floor(Number(sp.jours)) : null;
  let q = supabase.from("lab_specimens").select("id, barcode, tube, items, stored_at, storage_location, order_id, order:lab_orders(patient:patients(first_name, last_name, file_number))")
    .eq("status", "conserve").order("stored_at").limit(1000);
  if (sp.lieu) q = q.ilike("storage_location", `%${sp.lieu}%`);
  if (sp.code) q = q.ilike("barcode", `%${sp.code}%`);
  const { data } = await q;
  const tubes = (data ?? []) as unknown as T[];
  const itemIds = [...new Set(tubes.flatMap((t) => t.items ?? []))];
  const { data: its } = itemIds.length ? await supabase.from("lab_order_items").select("id, test_name").in("id", itemIds) : { data: [] };
  const tn = new Map((its ?? []).map((i) => [i.id as string, i.test_name as string]));
  const ageDays = (t: T) => t.stored_at ? Math.floor((Date.now() - +new Date(t.stored_at)) / 86_400_000) : 0;
  const over = days ? tubes.filter((t) => ageDays(t) > days) : [];
  const places = new Map<string, number>();
  for (const t of tubes) { const k = (t.storage_location ?? "Sans emplacement").split(/[-/·,]/)[0].trim() || "Sans emplacement"; places.set(k, (places.get(k) ?? 0) + 1); }
  const keep = new URLSearchParams(Object.entries({ jours: sp.jours ?? "", lieu: sp.lieu ?? "", code: sp.code ?? "" }).filter(([, v]) => v)).toString();
  return (
    <>
      <PageHeader title="Sérothèque" subtitle={`${tubes.length} tube(s) conservé(s)${places.size ? ` · ${[...places].map(([k, n]) => `${k} : ${n}`).join(" · ")}` : ""}`} />
      {sp.ok === "range" && <Notice tone="ok">Tube {sp.tube} rangé.</Notice>}
      {sp.ok === "detruit" && <Notice tone="ok">{sp.n} tube(s) détruit(s).</Notice>}
      {sp.erreur && <Notice tone="danger"><span data-erreur>{sp.erreur}</span></Notice>}
      <Card title="Ranger un tube">
        <form action={storeTube} className="grid gap-3 md:grid-cols-[1fr_2fr_auto] md:items-end" data-store-form>
          <Field label="Code-barres (scanner ou saisir)"><Input name="barcode" required autoComplete="off" /></Field>
          <Field label="Emplacement" hint="Ex. : Congélateur 1 - portoir B - case 12"><Input name="location" required /></Field>
          <Submit>Ranger</Submit>
        </form>
      </Card>
      <form className="flex flex-wrap items-end gap-3" data-sero-filter>
        <Field label="Code-barres"><Input name="code" defaultValue={sp.code ?? ""} /></Field>
        <Field label="Emplacement"><Input name="lieu" defaultValue={sp.lieu ?? ""} /></Field>
        <Field label="Durée de conservation (jours)" hint="Fixée par le laboratoire"><Input type="number" name="jours" min={1} defaultValue={sp.jours ?? ""} className="w-28" /></Field>
        <button className="rounded-lg border border-line-strong px-3 py-2 text-sm font-semibold">Afficher</button>
      </form>
      {days && <Notice tone={over.length ? "warn" : "ok"}>{over.length ? `${over.length} tube(s) conservé(s) depuis plus de ${days} jours : à détruire.` : `Aucun tube au-delà de ${days} jours.`}</Notice>}
      <form action={destroyTubes} data-sero-list>
        <input type="hidden" name="back" value={keep} />
        <Card title="Tubes conservés">
          {!tubes.length ? <p className="text-sm text-muted">Aucun tube conservé{sp.lieu || sp.code ? " pour ces critères" : ""}.</p> : (
            <ul className="divide-y divide-line">{tubes.map((t) => {
              const old = days !== null && ageDays(t) > days;
              return (
                <li key={t.id} className="flex flex-wrap items-center gap-3 py-2" data-sero-tube={t.barcode}>
                  <input type="checkbox" name="tube" value={t.id} defaultChecked={old} aria-label={`Détruire ${t.barcode}`} className="size-5" />
                  <span className="font-mono font-medium">{t.barcode}</span><span className="text-sm">{t.tube}</span>
                  <span className="text-sm">{t.order?.patient ? <Link href={`/labo/${t.order_id}`}>{fullName(t.order.patient)}</Link> : "—"}</span>
                  <span className="flex-1 text-sm text-ink-2">{(t.items ?? []).map((i) => tn.get(i)).filter(Boolean).join(", ")}</span>
                  <span className="text-sm">{t.storage_location ?? "—"}</span>
                  <span className="text-xs text-muted">depuis le {t.stored_at ? dateFr(t.stored_at) : "?"} ({ageDays(t)} j)</span>
                  {old && <Badge tone="warn">à détruire</Badge>}
                </li>);
            })}</ul>)}
          {tubes.length > 0 && <div className="mt-3"><Submit variant="secondary" pendingText="Destruction…">Détruire les tubes cochés</Submit></div>}
        </Card>
      </form>
    </>
  );
}
