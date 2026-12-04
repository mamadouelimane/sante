import Link from "next/link";
import { Badge, Notice, PageHeader, Select, Table, Td } from "@/components/ui";
import { PrintButton } from "@/components/print-button";
import { Submit } from "@/components/submit";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { fullName, timeFr } from "@/lib/format";
import { DIETS, MEALS } from "@/lib/logistics";
import { serveMeal, setDiet } from "./actions";

export const metadata = { title: "Restauration" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const me = await requireRole(["admin", "medecin", "infirmier", "technique", "direction"]);
  const sp = await searchParams;
  const supabase = await createClient();
  const { data: wards } = await supabase.from("wards").select("id, name").eq("active", true).order("name");
  const ward = sp.unite || wards?.[0]?.id || "";
  const today = new Date().toISOString().slice(0, 10);
  const [{ data: adms }, { data: served }, { data: all }] = await Promise.all([
    ward ? supabase.from("admissions").select("id, diet, diet_note, bed:beds(number), patient:patients(first_name, last_name, file_number, allergies)").eq("ward_id", ward).eq("status", "en_cours") : Promise.resolve({ data: [] }),
    ward ? supabase.from("meal_services").select("meal, served_at, counts, fasting").eq("ward_id", ward).eq("service_date", today) : Promise.resolve({ data: [] }),
    supabase.from("admissions").select("diet, ward_id").eq("status", "en_cours"),
  ]);
  type A = { id: string; diet: string; diet_note: string | null; bed: { number: string } | null; patient: { first_name: string; last_name: string; file_number: string; allergies: string[] } | null };
  const list = ((adms ?? []) as unknown as A[]).sort((a, b) => (a.bed?.number ?? "").localeCompare(b.bed?.number ?? ""));
  const counts = Object.entries(DIETS).map(([k, l]) => [l, list.filter((a) => a.diet === k).length] as const).filter(([, n]) => n > 0);
  const totals = Object.entries(DIETS).map(([k, l]) => [l, (all ?? []).filter((a) => a.diet === k).length] as const).filter(([, n]) => n > 0);
  const write = can(me, ["admin", "medecin", "infirmier"]);
  const serve = can(me, ["admin", "infirmier", "technique"]);
  return (
    <>
      <PageHeader title="Restauration des patients" subtitle="Régimes prescrits, plan de repas par unité et distribution tracée" actions={<><Link className="text-sm font-semibold text-primary" href="/restauration/haccp">Cuisine (HACCP)</Link><Link className="text-sm font-semibold text-primary" href="/restauration/menus">Menus</Link><Link className="text-sm font-semibold text-primary" href="/restauration/cuisine">Commande de la cuisine</Link><PrintButton label="Imprimer le plan de repas" /></>} />
      {sp.ok === "regime" && <Notice tone="ok">Régime mis à jour.</Notice>}
      {sp.ok === "servi" && <Notice tone="ok">Repas servi et tracé.</Notice>}
      {sp.erreur && <Notice tone="danger"><span data-erreur>{sp.erreur}</span></Notice>}
      <div className="mb-4 rounded-xl border border-line bg-surface p-4 text-sm" data-cuisine>
        <b>Cuisine centrale, tous services :</b> {totals.length ? totals.map(([l, n]) => `${n} ${l.toLowerCase()}`).join(", ") : "aucun patient hospitalisé"}.
      </div>
      <nav className="no-print mb-4 flex flex-wrap gap-2 text-sm">{(wards ?? []).map((w) => <Link key={w.id} href={`/restauration?unite=${w.id}`} className={`rounded-full border px-3 py-1 ${ward === w.id ? "border-ink font-semibold" : "border-line"}`}>{w.name}</Link>)}</nav>
      <div className="mb-4 flex flex-wrap items-center gap-3" data-repas>
        {Object.entries(MEALS).map(([k, l]) => {
          const s = (served ?? []).find((x) => x.meal === k);
          return s ? <Badge key={k} tone="ok">{l} servi à {timeFr(s.served_at)}</Badge>
            : serve ? <form key={k} action={serveMeal.bind(null, ward, k)}><Submit variant="secondary">Servir le {l.toLowerCase()}</Submit></form> : <Badge key={k}>{l} à servir</Badge>;
        })}
        <span className="text-sm text-muted">{counts.map(([l, n]) => `${n} ${l.toLowerCase()}`).join(", ") || "Aucun patient"}</span>
      </div>
      <Table head={["Lit", "Patient", "Allergies", "Régime", ""]} empty="Aucun patient hospitalisé dans cette unité.">
        {list.map((a) => (
          <tr key={a.id} data-regime={a.patient?.file_number} className={a.diet === "a_jeun" ? "bg-warn-soft/40" : ""}>
            <Td className="font-semibold">{a.bed?.number ?? "—"}</Td>
            <Td>{fullName(a.patient)}</Td>
            <Td className="text-sm font-semibold text-danger">{(a.patient?.allergies ?? []).join(", ")}</Td>
            <Td>{a.diet === "a_jeun" ? <Badge tone="warn">À jeun</Badge> : DIETS[a.diet]}{a.diet_note && <div className="text-xs text-muted">{a.diet_note}</div>}</Td>
            <Td className="no-print">{write && (
              <form action={setDiet.bind(null, a.id, ward)} className="flex gap-1">
                <Select name="diet" defaultValue={a.diet} className="w-36" aria-label="Régime">{Object.entries(DIETS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select>
                <input name="note" placeholder="Précision" className="w-32 rounded-lg border border-line px-2 text-sm" aria-label="Précision" />
                <Submit variant="secondary">OK</Submit>
              </form>
            )}</Td>
          </tr>
        ))}
      </Table>
    </>
  );
}
