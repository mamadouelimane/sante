import Link from "next/link";
import { Badge, Card, Field, Input, Notice, PageHeader, Select, Stat, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, fullName } from "@/lib/format";
import { CLASS, OUTCOME } from "@/lib/malnutrition";
import { openCase } from "../actions";

export const metadata = { title: "Malnutrition aiguë de l'enfant" };
export const dynamic = "force-dynamic";
const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)} %` : "—");

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "medecin", "infirmier", "direction", "qualite"]);
  const sp = await searchParams;
  const supabase = await createClient();
  const from = new Date(Date.now() - 90 * 864e5).toISOString().slice(0, 10), to = new Date().toISOString().slice(0, 10);
  const [{ data: cases }, { data: ind }] = await Promise.all([
    supabase.from("malnutrition_cases").select("id, opened_at, classification, status, weight_kg, target_weight, muac_mm, oedema, patient:patients(first_name, last_name, file_number)").order("opened_at", { ascending: false }).limit(200),
    supabase.rpc("mal_indicators", { p_from: from, p_to: to }),
  ]);
  const i = (ind ?? {}) as Record<string, number>;
  const n = (k: string) => Number(i[k] ?? 0);
  return (
    <>
      <PageHeader title="Malnutrition aiguë de l'enfant (6–59 mois)" subtitle="Dépistage par le périmètre brachial et les œdèmes, orientation URENI / URENAS / URENAM, suivi pondéral, critères de sortie" />
      {sp.erreur && <Notice tone="danger"><span data-erreur>{sp.erreur}</span></Notice>}
      <div className="mb-6 grid gap-4 sm:grid-cols-4" data-mal-indicators>
        <Stat label="En cours" value={n("active")} hint={`${n("opened")} admission(s) sur 90 jours`} />
        <Stat label="Guérison (norme Sphère > 75 %)" value={pct(n("cured"), n("exits"))} hint={`durée médiane ${i.los_median_days ? Math.round(Number(i.los_median_days)) + " j" : "—"}`} />
        <Stat label="Décès (< 10 %)" value={pct(n("deaths"), n("exits"))} />
        <Stat label="Abandons (< 15 %)" value={pct(n("defaulted"), n("exits"))} hint={`${n("non_resp")} non-répondant(s)`} />
      </div>
      {can(staff, ["admin", "medecin", "infirmier"]) && (
        <Card title="Admettre un enfant" className="mb-6">
          <form action={openCase} className="flex flex-wrap items-end gap-3" data-open-form>
            <Field label="N° de dossier"><Input name="file" required className="w-36" /></Field>
            <Field label="Poids (kg)"><Input name="weight" inputMode="decimal" className="w-24" /></Field>
            <Field label="PB (mm)"><Input name="muac" inputMode="numeric" className="w-24" /></Field>
            <Field label="Poids/taille (z)" hint="Facultatif"><Input name="whz" inputMode="decimal" className="w-24" /></Field>
            <Field label="Œdèmes"><Select name="oedema" defaultValue="0">{["0", "+", "++", "+++"].map((o) => <option key={o} value={o}>{o === "0" ? "Aucun" : o}</option>)}</Select></Field>
            <Field label="Test de l'appétit (ATPE)"><Select name="appetite" defaultValue="non_fait"><option value="non_fait">Non fait</option><option value="bon">Bon</option><option value="mauvais">Mauvais</option></Select></Field>
            <Field label="Complications médicales"><Input name="complications" placeholder="Fièvre élevée, vomissements, léthargie…" className="w-72" /></Field>
            <Submit>Classer et admettre</Submit>
          </form>
        </Card>
      )}
      <Table head={["Admis le", "Enfant", "Classification", "Poids / objectif", "Statut"]} empty="Aucun enfant suivi.">
        {(cases ?? []).map((c) => (
          <tr key={c.id} data-case={c.classification}>
            <Td>{dateFr(c.opened_at)}</Td>
            <Td><Link className="font-semibold text-primary" href={`/pediatrie/malnutrition/${c.id}`}>{fullName(c.patient as unknown as { first_name: string; last_name: string })}</Link><div className="text-xs text-muted">{(c.patient as unknown as { file_number: string }).file_number}</div></Td>
            <Td><Badge tone={CLASS[c.classification].tone}>{CLASS[c.classification].label}</Badge></Td>
            <Td>{c.weight_kg} kg{c.target_weight ? ` → ${c.target_weight} kg` : ""}</Td>
            <Td>{OUTCOME[c.status]}</Td>
          </tr>
        ))}
      </Table>
    </>
  );
}
