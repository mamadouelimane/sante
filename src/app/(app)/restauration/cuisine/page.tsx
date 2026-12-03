import Link from "next/link";
import { Badge, Card, Notice, PageHeader } from "@/components/ui";
import { PrintButton } from "@/components/print-button";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, fullName, timeFr, todayISO } from "@/lib/format";
import { DIETS, MEALS } from "@/lib/logistics";

export const dynamic = "force-dynamic";
// heure de service de chaque repas : un patient opéré ce jour-là après cette heure est à jeun pour ce repas
const MEAL_HOUR: Record<string, number> = { petit_dejeuner: 8, dejeuner: 13, diner: 19 };
type A = { id: string; diet: string; ward_id: string; patient: { id: string; first_name: string; last_name: string; file_number: string; allergies: string[] | null } | null; bed: { room: string | null; number: string | null } | null };
const addDays = (d: string, n: number) => { const x = new Date(`${d}T00:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };

/**
 * Commande de la cuisine : nombre de plateaux par unité, par repas et par régime, en mettant à jeun les patients opérés ce jour-là
 * (pour les repas qui précèdent l'intervention) ; allergies à respecter ; repas déjà distribués. Imprimable pour la cuisine.
 */
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requireRole(["admin", "medecin", "infirmier", "technique", "direction"]);
  const sp = await searchParams;
  const day = /^\d{4}-\d{2}-\d{2}$/.test(sp.date ?? "") ? sp.date : todayISO();
  const supabase = await createClient();
  const [{ data: wards }, { data: adms }, { data: surg }, { data: served }] = await Promise.all([
    supabase.from("wards").select("id, name").eq("active", true).order("name"),
    supabase.from("admissions").select("id, diet, ward_id, patient:patients(id, first_name, last_name, file_number, allergies), bed:beds(room, number)").eq("status", "en_cours"),
    supabase.from("surgeries").select("patient_id, scheduled_at, procedure").in("status", ["programmee", "en_cours"]).gte("scheduled_at", `${day}T00:00:00Z`).lt("scheduled_at", `${addDays(day, 1)}T00:00:00Z`),
    supabase.from("meal_services").select("ward_id, meal, served_at").eq("service_date", day),
  ]);
  const A = (adms ?? []) as unknown as A[], S = (surg ?? []) as { patient_id: string; scheduled_at: string; procedure: string }[];
  const surgeryOf = (a: A) => S.find((s) => s.patient_id === a.patient?.id);
  const dietFor = (a: A, meal: string) => { const s = surgeryOf(a); return s && new Date(s.scheduled_at).getUTCHours() >= MEAL_HOUR[meal] ? "a_jeun" : a.diet; };
  const W = (wards ?? []).filter((w) => A.some((a) => a.ward_id === w.id));
  const dietKeys = Object.keys(DIETS);
  const count = (ward: string | null, meal: string, diet: string) => A.filter((a) => (!ward || a.ward_id === ward) && dietFor(a, meal) === diet).length;
  const allergic = A.filter((a) => (a.patient?.allergies ?? []).length > 0);
  const fasting = A.filter((a) => surgeryOf(a));
  const wname = (id: string) => (wards ?? []).find((w) => w.id === id)?.name ?? "";
  const th = "border border-line px-2 py-1 text-xs";
  return (
    <>
      <PageHeader title="Commande de la cuisine" subtitle={`${dateFr(day)} · ${A.length} patient(s) hospitalisé(s)`}
        actions={<div className="flex items-center gap-3 text-sm"><Link className="text-primary" href={`?date=${addDays(day, -1)}`}>← Veille</Link><Link className="text-primary" href="?">Aujourd&apos;hui</Link><Link className="text-primary" href={`?date=${addDays(day, 1)}`}>Lendemain →</Link><Link className="text-primary" href="/restauration">Régimes par unité</Link><PrintButton label="Imprimer le bon" /></div>} />
      {!A.length && <Notice tone="info">Aucun patient hospitalisé.</Notice>}
      {Object.entries(MEALS).map(([meal, label]) => (
        <Card key={meal} title={label} className="mb-4">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-center text-sm" data-no-stack data-repas={meal}>
              <thead><tr><th className={`${th} text-left`}>Unité</th>{dietKeys.map((d) => <th key={d} className={th}>{DIETS[d]}</th>)}<th className={th}>Plateaux</th><th className={th}>Distribution</th></tr></thead>
              <tbody>
                {W.map((w) => { const tray = dietKeys.filter((d) => d !== "a_jeun").reduce((s, d) => s + count(w.id, meal, d), 0); const sv = (served ?? []).find((x) => x.ward_id === w.id && x.meal === meal);
                  return (
                    <tr key={w.id} data-unite={w.name}><td className={`${th} text-left`}>{w.name}</td>{dietKeys.map((d) => <td key={d} className={th} data-regime={d}>{count(w.id, meal, d) || ""}</td>)}
                      <td className={`${th} font-semibold`} data-plateaux>{tray}</td><td className={th}>{sv?.served_at ? <Badge tone="ok">servi {timeFr(sv.served_at)}</Badge> : ""}</td></tr>);
                })}
                <tr className="font-semibold" data-total><td className={`${th} text-left`}>Total</td>{dietKeys.map((d) => <td key={d} className={th}>{count(null, meal, d) || ""}</td>)}
                  <td className={th}>{dietKeys.filter((d) => d !== "a_jeun").reduce((s, d) => s + count(null, meal, d), 0)}</td><td className={th} /></tr>
              </tbody>
            </table>
          </div>
        </Card>))}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title={`À jeun pour le bloc (${fasting.length})`}>
          {!fasting.length ? <p className="text-sm text-muted">Aucune intervention ce jour.</p> : (
            <ul className="text-sm" data-a-jeun-bloc>{fasting.map((a) => { const s = surgeryOf(a)!;
              return <li key={a.id}>{a.patient ? fullName(a.patient) : ""} · {wname(a.ward_id)} · {s.procedure} à {timeFr(s.scheduled_at)} · à jeun : {Object.keys(MEALS).filter((m) => dietFor(a, m) === "a_jeun").map((m) => MEALS[m].toLowerCase()).join(", ") || "aucun repas"}</li>; })}</ul>)}
        </Card>
        <Card title={`Allergies à respecter (${allergic.length})`}>
          {!allergic.length ? <p className="text-sm text-muted">Aucune allergie déclarée.</p> : (
            <ul className="text-sm" data-allergies>{allergic.map((a) => <li key={a.id}>{a.patient ? fullName(a.patient) : ""} · {wname(a.ward_id)}{a.bed ? ` · lit ${[a.bed.room, a.bed.number].filter(Boolean).join("-")}` : ""} · <span className="font-semibold text-danger">{(a.patient?.allergies ?? []).join(", ")}</span></li>)}</ul>)}
        </Card>
      </div>
    </>
  );
}
