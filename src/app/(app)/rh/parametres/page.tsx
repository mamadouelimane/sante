import { Button, Card, Field, Input, Notice, PageHeader, Textarea } from "@/components/ui";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { HR, HR_VIEW } from "@/lib/types";
import { HrNav } from "../nav";
import { saveSettings } from "../actions";

export const metadata = { title: "Paramètres de paie" };
const GROUPS: [string, [string, string][]][] = [
  ["IPRES (retraite)", [["ipres_rg_employee", "Régime général — salarié (%)"], ["ipres_rg_employer", "Régime général — employeur (%)"], ["ipres_rg_ceiling", "Plafond mensuel régime général"],
    ["ipres_rc_employee", "Régime cadre — salarié (%)"], ["ipres_rc_employer", "Régime cadre — employeur (%)"], ["ipres_rc_ceiling", "Plafond mensuel régime cadre"]]],
  ["CSS et IPM", [["css_pf_rate", "Prestations familiales — employeur (%)"], ["css_at_rate", "Accidents du travail — employeur (%)"], ["css_ceiling", "Plafond mensuel CSS"],
    ["ipm_employee", "IPM — salarié (%)"], ["ipm_employer", "IPM — employeur (%)"], ["ipm_ceiling", "Plafond mensuel IPM"]]],
  ["Fiscalité et divers", [["cfce_rate", "CFCE — employeur (%)"], ["abatement_rate", "Abattement forfaitaire (%)"], ["abatement_ceiling", "Plafond annuel de l'abattement"],
    ["transport_exempt", "Indemnité de transport non soumise (par mois)"], ["leave_days_per_month", "Jours de congé acquis par mois"]]],
];

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(HR_VIEW);
  const sp = await searchParams;
  const supabase = await createClient();
  let { data: s } = await supabase.from("payroll_settings").select("*").maybeSingle();
  if (!s && can(staff, HR)) { await supabase.from("payroll_settings").insert({ clinic_id: staff.clinic_id }); ({ data: s } = await supabase.from("payroll_settings").select("*").maybeSingle()); }
  if (!s) return <Notice tone="info">Paramètres non initialisés.</Notice>;
  const ro = !can(staff, HR);
  return (
    <>
      <PageHeader title="Paramètres de paie" subtitle="Taux et barèmes appliqués au calcul des bulletins" />
      <HrNav current="/rh/parametres" />
      {sp.ok && <Notice tone="ok">Paramètres enregistrés. Ils s&apos;appliquent aux prochains calculs.</Notice>}
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      <Notice tone="warn">Valeurs par défaut : cotisations au 1er janvier 2026 (IPRES, CSS), barème de l&apos;impôt sur le revenu (art. 173 du CGI) et réduction pour charges de famille (art. 174). Faites-les vérifier par votre expert-comptable ou la DGID avant la première paie, et ajustez le taux accidents du travail notifié par la CSS ainsi que le taux de votre IPM.</Notice>
      <form action={saveSettings} className="space-y-6">
        <fieldset disabled={ro} className="space-y-6">
          {GROUPS.map(([title, fields]) => (
            <Card key={title} title={title}>
              <div className="grid gap-4 sm:grid-cols-3">
                {fields.map(([k, l]) => <Field key={k} label={l}><Input name={k} inputMode="decimal" defaultValue={String(s[k])} /></Field>)}
              </div>
            </Card>))}
          <Card title="Options">
            <label className="mr-6 inline-flex items-center gap-2 text-sm"><input type="checkbox" name="ipm_enabled" value="1" defaultChecked={s.ipm_enabled} /> Cotisation IPM sur le bulletin</label>
            <label className="inline-flex items-center gap-2 text-sm"><input type="checkbox" name="seniority_enabled" value="1" defaultChecked={s.seniority_enabled} /> Prime d&apos;ancienneté automatique (2 % après 2 ans, +1 % par an, 25 % au plus)</label>
          </Card>
          <Card title="Barèmes (format JSON)">
            <div className="grid gap-4 lg:grid-cols-3">
              <Field label="Impôt sur le revenu" hint="[plafond annuel de tranche, taux %] ; null = au-delà"><Textarea name="ir_brackets" rows={8} className="font-mono text-xs" defaultValue={JSON.stringify(s.ir_brackets).replace(/\],\[/g, "],\n[")} /></Field>
              <Field label="Réduction pour charges de famille" hint="[parts, taux %, minimum, maximum] annuels"><Textarea name="family_reductions" rows={8} className="font-mono text-xs" defaultValue={JSON.stringify(s.family_reductions).replace(/\],\[/g, "],\n[")} /></Field>
              <Field label="TRIMF" hint="[plafond de revenu annuel, montant annuel]"><Textarea name="trimf_brackets" rows={8} className="font-mono text-xs" defaultValue={JSON.stringify(s.trimf_brackets).replace(/\],\[/g, "],\n[")} /></Field>
            </div>
          </Card>
          {!ro && <Button data-save-settings>Enregistrer les paramètres</Button>}
        </fieldset>
      </form>
    </>
  );
}
