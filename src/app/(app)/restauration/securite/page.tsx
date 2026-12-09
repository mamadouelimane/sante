import Link from "next/link";
import { Badge, Input, Notice, PageHeader, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateTimeFr } from "@/lib/format";
import { saveSafetyReview } from "./actions";

export const metadata = { title: "Sécurité des repas et du linge" };

type Finding = { id: string; date: string; label: string; action?: string | null };
type Review = { id: string; action: string; recorded_by: string; verified_at: string | null; evidence: string | null; wash_cycle_id: string | null; kitchen_reading_id: string | null };

export default async function Page({ searchParams }: { searchParams: Promise<{ vue?: string; erreur?: string; ok?: string }> }) {
  const staff = await requireRole(["admin", "technique", "qualite", "direction", "achats"]);
  const sp = await searchParams;
  const source = sp.vue === "linge" ? "linge" : "cuisine";
  const db = await createClient();
  const result = source === "linge"
    ? await db.from("wash_cycles").select("id, started_at, machine, category, compliant").or("compliant.is.null,compliant.eq.false").order("started_at", { ascending: false }).limit(100)
    : await db.from("haccp_readings").select("id, at, value_c, corrective_action, haccp_points(name)").eq("compliant", false).order("at", { ascending: false }).limit(100);
  const findings: Finding[] = (result.data ?? []).map((row) => "started_at" in row
    ? { id: row.id, date: row.started_at, label: `${row.machine} · ${row.category} · ${row.compliant === null ? "Conformité non évaluée" : "Hors limites"}` }
    : { id: row.id, date: row.at, label: `${(row.haccp_points as unknown as { name: string } | null)?.name ?? "Point de contrôle"} · ${row.value_c} °C`, action: row.corrective_action });
  const review = findings.length ? await db.from("hotel_safety_reviews").select("*")
    .in(source === "linge" ? "wash_cycle_id" : "kitchen_reading_id", findings.map(({ id }) => id)) : { data: [], error: null };
  const reviews = new Map(((review.data ?? []) as Review[]).map((row) => [row.wash_cycle_id ?? row.kitchen_reading_id, row]));
  return <>
    <PageHeader title="Sécurité des repas et du linge" subtitle="Suivi des 100 derniers contrôles à examiner par circuit" />
    <nav className="mb-4 flex gap-4" aria-label="Circuits">
      <Link href="?vue=cuisine" className="text-primary" aria-current={source === "cuisine" ? "page" : undefined}>Cuisine</Link>
      <Link href="?vue=linge" className="text-primary" aria-current={source === "linge" ? "page" : undefined}>Blanchisserie</Link>
      <Link href={source === "linge" ? "/blanchisserie" : "/restauration/haccp"} className="text-primary">Retour aux relevés</Link>
    </nav>
    {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
    {sp.ok && <Notice tone="ok">Contrôle enregistré.</Notice>}
    {result.error || review.error ? <Notice tone="danger">Le registre est indisponible.</Notice> :
      <Table head={["Contrôle", "Mesure corrective", "Vérification"]} empty="Aucun contrôle à examiner dans ce circuit.">
        {findings.map((item) => {
          const current = reviews.get(item.id);
          return <tr key={item.id}>
            <Td>{item.label}<div className="text-xs text-muted">{dateTimeFr(item.date)}</div></Td>
            <Td>{current?.action ?? item.action ?? "À documenter"}
              {!current && can(staff, ["admin", "technique", "qualite"]) &&
                <form action={saveSafetyReview.bind(null, source, item.id)} className="mt-2 flex flex-wrap gap-2">
                  <input type="hidden" name="vue" value={source} />
                  <Input name="action" aria-label="Mesure corrective" required minLength={3} maxLength={1000} defaultValue={item.action ?? ""} />
                  <Submit variant="secondary">Consigner</Submit>
                </form>}
            </Td>
            <Td>{current?.verified_at ? <><Badge tone="ok">Vérifié</Badge><div>{current.evidence}</div></> :
              current && current.recorded_by !== staff.id && can(staff, ["admin", "qualite"]) ?
                <form action={saveSafetyReview.bind(null, "verification", current.id)} className="flex flex-wrap gap-2">
                  <input type="hidden" name="vue" value={source} />
                  <Input name="action" aria-label="Justificatif de vérification" required minLength={3} maxLength={1000} />
                  <Submit variant="secondary">Vérifier</Submit>
                </form> : "En attente"}
            </Td>
          </tr>;
        })}
      </Table>}
  </>;
}
