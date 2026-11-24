import Link from "next/link";
import { Badge, Card, Field, Input, Notice, PageHeader } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr } from "@/lib/format";
import type { DoseRule } from "@/lib/pediatric-dose";
import { resetRule, saveRule } from "./actions";

export const metadata = { title: "Posologies pédiatriques" };
export const dynamic = "force-dynamic";
const ROUTE: Record<string, string> = { orale: "Voie orale", parenterale: "Injectable", toutes: "Toutes voies" };
const fmt = (x: number | null, u = "") => (x === null ? "—" : `${x.toLocaleString("fr-FR")}${u}`);
type Row = DoseRule & { active: boolean; source: string | null; updated_at: string };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "pharmacie", "medecin"]);
  const sp = await searchParams;
  const supabase = await createClient();
  const { data } = await supabase.from("pediatric_dose_rules").select("*").order("label");
  const rows = (data ?? []) as Row[];
  const key = (r: Row) => `${r.dci_key}|${r.route_group}`;
  const local = new Map(rows.filter((r) => r.clinic_id).map((r) => [key(r), r]));
  const refs = rows.filter((r) => !r.clinic_id);
  const extra = rows.filter((r) => r.clinic_id && !refs.some((x) => key(x) === key(r)));
  const edit = can(staff, ["admin", "pharmacie"]);
  return (
    <>
      <PageHeader title="Posologies pédiatriques" subtitle="Référentiel utilisé pour contrôler les doses prescrites aux enfants de moins de 15 ans, selon leur poids." actions={<Link className="text-sm text-primary" href="/pharmacie">Pharmacie</Link>} />
      {sp.ok === "enregistree" && <Notice tone="ok">Règle de l&apos;établissement enregistrée : elle s&apos;applique dès la prochaine ordonnance.</Notice>}
      {sp.ok === "reference" && <Notice tone="ok">Retour à la référence OMS.</Notice>}
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      <Notice tone="info">
        Valeurs de départ : OMS, <i>Pocket Book of Hospital Care for Children</i> (2013), <i>Model Formulary for Children</i> (2010) et directives paludisme. Elles doivent être validées
        par la commission médicale et la pharmacie avant usage ; chaque ligne peut être adaptée pour l&apos;établissement. Une dose au-dessus du maximum (marge de 10 %) bloque l&apos;ordonnance
        sauf justification ; une dose sous le minimum (marge de 20 %) avertit. Le poids pris en compte est la dernière pesée de moins de 30 jours.
      </Notice>
      <div className="flex flex-col gap-3" data-rules>
        {[...refs, ...extra].map((ref) => {
          const r = local.get(key(ref)) ?? ref;
          const isLocal = !!r.clinic_id;
          return (
            <Card key={key(ref)}>
              <div className="flex flex-col gap-2 text-sm" data-rule={ref.dci_key}>
                <div className="flex flex-wrap items-center gap-2">
                  <b className="text-base">{r.label}</b><Badge>{ROUTE[r.route_group]}</Badge>
                  {isLocal ? <Badge tone="warn">Règle de l&apos;établissement</Badge> : <Badge tone="info">Référence OMS</Badge>}
                  {!r.active && <Badge tone="danger">Contrôle désactivé</Badge>}
                </div>
                {r.kind === "paliers" ? (
                  <p>Par paliers de poids : {(r.bands ?? []).map((b) => `${b.min_kg} à ${b.max_kg >= 500 ? "plus" : `${b.max_kg} kg`} → ${b.units} cp`).join(" ; ")}</p>
                ) : (
                  <p>{fmt(r.min_mg_kg_dose)} à {fmt(r.max_mg_kg_dose)} mg/kg par prise · au plus {fmt(r.max_mg_kg_day, " mg/kg")} par jour
                    {r.max_mg_dose ? ` · plafond ${fmt(r.max_mg_dose, " mg")} par prise` : ""}{r.max_mg_day ? ` · ${fmt(r.max_mg_day, " mg")} par jour` : ""}
                    {r.min_age_months ? ` · à partir de ${r.min_age_months} mois` : ""}</p>
                )}
                {r.note && <p className="text-muted">{r.note}</p>}
                <p className="text-xs text-muted">{r.source}{isLocal ? ` · modifiée le ${dateFr(r.updated_at)}` : ""}</p>
                {edit && r.kind === "mg_kg" && (
                  <details>
                    <summary className="cursor-pointer text-primary">Adapter pour l&apos;établissement</summary>
                    <form action={saveRule.bind(null, ref.dci_key, ref.label, ref.route_group)} className="mt-2 grid gap-2 sm:grid-cols-4">
                      <Field label="mg/kg par prise, minimum"><Input name="min" defaultValue={r.min_mg_kg_dose ?? ""} inputMode="decimal" required /></Field>
                      <Field label="mg/kg par prise, maximum"><Input name="max" defaultValue={r.max_mg_kg_dose ?? ""} inputMode="decimal" required /></Field>
                      <Field label="mg/kg par jour, maximum"><Input name="max_day" defaultValue={r.max_mg_kg_day ?? ""} inputMode="decimal" /></Field>
                      <Field label="Âge minimum (mois)"><Input name="min_age" defaultValue={r.min_age_months ?? ""} inputMode="numeric" /></Field>
                      <Field label="Plafond par prise (mg)"><Input name="max_dose" defaultValue={r.max_mg_dose ?? ""} inputMode="decimal" /></Field>
                      <Field label="Plafond par jour (mg)"><Input name="max_mg_day" defaultValue={r.max_mg_day ?? ""} inputMode="decimal" /></Field>
                      <Field label="Remarque" className="sm:col-span-2"><Input name="note" defaultValue={r.note ?? ""} /></Field>
                      <label className="flex items-center gap-2 sm:col-span-2"><input type="checkbox" name="active" value="1" defaultChecked={r.active} /> Contrôle actif</label>
                      <div className="flex gap-2 sm:col-span-2"><Submit pendingText="…">Enregistrer pour l&apos;établissement</Submit></div>
                    </form>
                    {isLocal && <form action={resetRule.bind(null, ref.dci_key, ref.route_group)} className="mt-2"><Submit variant="ghost" pendingText="…">Revenir à la référence OMS</Submit></form>}
                  </details>
                )}
              </div>
            </Card>
          );
        })}
      </div>
    </>
  );
}
