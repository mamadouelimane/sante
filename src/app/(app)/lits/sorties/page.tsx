import Link from "next/link";
import { Badge, Card, Input, Notice, PageHeader } from "@/components/ui";
import { Submit } from "@/components/submit";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { fullName } from "@/lib/format";
import { WARD_ROLES } from "@/lib/types";
import { saveChecklist, setExpected, toLounge } from "./actions";

export const dynamic = "force-dynamic";
type A = { id: string; admitted_at: string; expected_discharge: string | null; ward: { id: string; name: string } | null; bed: { room: string | null; number: string | null } | null;
  patient: { first_name: string; last_name: string; file_number: string } | null };
const ITEMS = [["ordonnance", "Ordonnance de sortie"], ["compte_rendu", "Compte rendu de sortie"], ["rendez_vous", "Rendez-vous de suivi"], ["education", "Consignes expliquées au patient"],
  ["transport", "Transport organisé"], ["facture", "Facture réglée ou prise en charge"]] as const;
const GROUPS = [["retard", "Sortie prévue dépassée"], ["aujourdhui", "Sorties prévues aujourd'hui"], ["demain", "Sorties prévues demain"], ["sans", "Sans date de sortie prévue"]] as const;

/** Sortie anticipée : date de sortie prévue, check-list de sortie préparée la veille, salon de sortie (lit libéré). */
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requireRole(WARD_ROLES);
  const sp = await searchParams;
  const supabase = await createClient();
  const today = new Date().toISOString().slice(0, 10), tomorrow = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
  const { data: wards } = await supabase.from("wards").select("id, name").eq("active", true).order("name");
  let q = supabase.from("admissions").select("id, admitted_at, expected_discharge, ward:wards(id, name), bed:beds(room, number), patient:patients(first_name, last_name, file_number)").eq("status", "en_cours").order("expected_discharge", { nullsFirst: false });
  if (sp.unite) q = q.eq("ward_id", sp.unite);
  const { data: raw } = await q;
  const adms = (raw ?? []) as unknown as A[];
  const ids = adms.map((a) => a.id);
  const { data: plans } = ids.length ? await supabase.from("discharge_plans").select("admission_id, items, lounge_at").in("admission_id", ids) : { data: [] };
  const P = new Map((plans ?? []).map((p) => [p.admission_id as string, p as { items: string[]; lounge_at: string | null }]));
  const group = (a: A) => !a.expected_discharge ? "sans" : a.expected_discharge < today ? "retard" : a.expected_discharge === today ? "aujourdhui" : a.expected_discharge === tomorrow ? "demain" : null;
  const qs = sp.unite ? `unite=${sp.unite}` : "";
  const stay = (a: A) => Math.max(0, Math.round((Date.now() - +new Date(a.admitted_at)) / 86_400_000));
  return (
    <>
      <PageHeader title="Sorties prévues" subtitle={`${adms.filter((a) => group(a) === "aujourdhui").length} aujourd'hui · ${adms.filter((a) => group(a) === "demain").length} demain · ${adms.filter((a) => group(a) === "retard").length} en retard · ${adms.filter((a) => !a.expected_discharge).length} sans date`}
        actions={<><Link className="text-sm text-primary" href="/lits/transferts">Transferts</Link><Link className="text-sm text-primary" href="/lits/sorties/taches">Mes actions de sortie</Link></>} />
      <form className="mb-3 flex items-end gap-2"><label className="text-sm">Service <select name="unite" defaultValue={sp.unite ?? ""} className="ml-1 rounded-lg border border-line px-2 py-1"><option value="">Tous</option>{(wards ?? []).map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}</select></label><button className="rounded-lg border border-line-strong px-3 py-1 text-sm">Afficher</button></form>
      {sp.erreur && <Notice tone="danger"><span data-erreur>{sp.erreur}</span></Notice>}
      {GROUPS.map(([g, title]) => {
        const list = adms.filter((a) => group(a) === g);
        if (!list.length) return null;
        return (
          <Card key={g} title={`${title} · ${list.length}`}>
            <ul className="divide-y divide-line" data-groupe={g}>{list.map((a) => {
              const p = P.get(a.id); const done = (p?.items ?? []).length;
              return (
                <li key={a.id} id={`a-${a.id}`} className="scroll-mt-24 py-3" data-sortie={a.patient?.file_number}>
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <Link href={`/admissions/${a.id}`} className="font-semibold">{a.patient ? fullName(a.patient) : "Patient"}</Link>
                    <Link href={`/lits/sorties/taches?sejour=${a.id}`} className="text-primary underline">Plan de sortie</Link>
                    <span className="text-ink-2">{a.ward?.name}{a.bed ? ` · lit ${[a.bed.room, a.bed.number].filter(Boolean).join("-")}` : p?.lounge_at ? " · au salon de sortie" : ""} · J{stay(a)}</span>
                    {g !== "sans" && <Badge tone={done === ITEMS.length ? "ok" : "warn"}>{done}/{ITEMS.length} prêt</Badge>}
                    {p?.lounge_at && <Badge tone="info">salon de sortie</Badge>}
                    <form action={setExpected.bind(null, a.id, qs)} className="ml-auto flex items-center gap-1">
                      <Input type="date" name="date" defaultValue={a.expected_discharge ?? ""} aria-label="Date de sortie prévue" className="h-8 w-40 py-0 text-xs" />
                      <Submit variant="ghost" className="h-8 px-2 py-0 text-xs" pendingText="…">Fixer</Submit>
                    </form>
                  </div>
                  {g !== "sans" && (
                    <div className="mt-2 flex flex-wrap items-end gap-3">
                      <form action={saveChecklist.bind(null, a.id, qs)} className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm" data-checklist>
                        {ITEMS.map(([k, l]) => <label key={k} className="flex items-center gap-1.5"><input type="checkbox" name="item" value={k} defaultChecked={p?.items.includes(k)} />{l}</label>)}
                        <Submit variant="secondary" className="h-8 px-2 py-0 text-xs" pendingText="…">Enregistrer</Submit>
                      </form>
                      {a.bed && g !== "demain" && <form action={toLounge.bind(null, a.id, qs)}><Submit variant="ghost" className="h-8 px-2 py-0 text-xs" pendingText="…">Au salon de sortie (libérer le lit)</Submit></form>}
                      {done === ITEMS.length && <Link className="text-sm font-semibold text-primary" href={`/admissions/${a.id}#sortie`}>Prononcer la sortie →</Link>}
                    </div>)}
                </li>);
            })}</ul>
          </Card>);
      })}
      {!adms.length && <Notice tone="info">Aucun patient hospitalisé{sp.unite ? " dans ce service" : ""}.</Notice>}
    </>
  );
}
