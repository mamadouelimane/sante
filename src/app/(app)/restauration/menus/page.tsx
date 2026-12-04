import Link from "next/link";
import { Button, Notice, PageHeader } from "@/components/ui";
import { PrintButton } from "@/components/print-button";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { DIETS, MEALS } from "@/lib/logistics";
import { saveMenu } from "../haccp-actions";

export const metadata = { title: "Menus" };
const DAYS = ["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi", "Dimanche"];
/** Semaine du cycle en cours (semaines ISO comptées depuis le 1er janvier 2024). */
const currentWeek = (cycle: number) => (Math.floor((Date.now() - Date.parse("2024-01-01T00:00:00Z")) / (7 * 864e5)) % cycle) + 1;

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "technique", "achats", "direction", "qualite", "infirmier", "medecin"]);
  const sp = await searchParams;
  const supabase = await createClient();
  const { data: ks } = await supabase.from("kitchen_settings").select("menu_cycle_weeks").maybeSingle();
  const cycle = ks?.menu_cycle_weeks ?? 4;
  const now = currentWeek(cycle);
  const week = Math.min(cycle, Math.max(1, Number(sp.semaine) || now));
  const diet = DIETS[sp.regime ?? ""] && sp.regime !== "a_jeun" ? sp.regime : "normal";
  const { data } = await supabase.from("menu_items").select("weekday, meal, dishes").eq("week", week).eq("diet", diet);
  const get = (d: number, m: string) => (data ?? []).find((x) => x.weekday === d && x.meal === m)?.dishes ?? "";
  const edit = can(staff, ["admin", "technique", "achats"]);
  return (
    <>
      <PageHeader title="Menus" subtitle={`Cycle de ${cycle} semaine(s) — semaine ${week}${week === now ? " (en cours)" : ""} — régime ${DIETS[diet].toLowerCase()}`}
        actions={<><PrintButton /><Link className="text-sm text-primary print:hidden" href="/restauration/haccp">← Cuisine</Link></>} />
      {sp.ok && <Notice tone="ok">Menu enregistré.</Notice>}
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      <div className="mb-3 flex flex-wrap gap-1 text-sm print:hidden">{Array.from({ length: cycle }, (_, i) => i + 1).map((w) => <Link key={w} href={`/restauration/menus?semaine=${w}&regime=${diet}`} className={`rounded-full px-3 py-1 font-semibold ${w === week ? "bg-primary text-white" : "bg-primary-soft text-primary"}`}>Semaine {w}{w === now ? " •" : ""}</Link>)}</div>
      <div className="mb-4 flex flex-wrap gap-1 text-sm print:hidden">{Object.entries(DIETS).filter(([k]) => k !== "a_jeun").map(([k, v]) => <Link key={k} href={`/restauration/menus?semaine=${week}&regime=${k}`} className={`rounded-full px-3 py-1 font-semibold ${k === diet ? "bg-primary text-white" : "bg-primary-soft text-primary"}`}>{v}</Link>)}</div>
      <form action={saveMenu.bind(null, week, diet)} data-form-menu>
        <div className="overflow-x-auto rounded-[var(--radius-card)] border border-line bg-surface">
          <table className="w-full text-sm" data-menu>
            <thead><tr className="border-b border-line text-left text-xs text-muted"><th className="px-2 py-2">Jour</th>{Object.values(MEALS).map((m) => <th key={m} className="px-2 py-2">{m}</th>)}</tr></thead>
            <tbody>{DAYS.map((name, i) => (
              <tr key={name} className="border-t border-line"><td className="px-2 py-2 font-semibold">{name}</td>
                {Object.keys(MEALS).map((m) => <td key={m} className="px-2 py-1">{edit ? <textarea name={`m_${i + 1}_${m}`} defaultValue={get(i + 1, m)} rows={2} className="w-full rounded border border-line p-1 text-sm print:border-0" aria-label={`${name} ${MEALS[m]}`} /> : get(i + 1, m)}</td>)}</tr>))}
            </tbody>
          </table>
        </div>
        {edit && <Button className="mt-3 print:hidden">Enregistrer le menu</Button>}
      </form>
    </>
  );
}
