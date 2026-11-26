import { Card, Input, Notice, PageHeader, Stat, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { fcfa } from "@/lib/format";
import { ACCOUNTING_VIEW } from "@/lib/types";
import { AccountingNav } from "../nav";
import { postProvisions, saveProvisionRules } from "../rapprochement-actions";

export const metadata = { title: "Créances douteuses" };
export const dynamic = "force-dynamic";
const LABEL: Record<string, string> = { "4111": "Patients", "4112": "Organismes (CSU, IPM, assurances)", "4113": "État (gratuités, Plan Sésame)" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(ACCOUNTING_VIEW);
  const sp = await searchParams;
  const supabase = await createClient();
  const today = new Date().toISOString().slice(0, 10);
  const [{ data: needs }, { data: rules }, { data: bal }] = await Promise.all([
    supabase.rpc("provision_needs", { p_date: today }),
    supabase.from("provision_rules").select("account, min_days, rate").order("min_days"),
    supabase.rpc("account_balance", { p_from: "2000-01-01", p_to: today }),
  ]);
  const n = (needs ?? []) as { account: string; encours: number; base_ancienne: number; depreciation: number }[];
  const need = n.reduce((s, r) => s + Number(r.depreciation), 0);
  const have = -Number(((bal ?? []) as { account: string; solde: number }[]).find((b) => b.account === "491")?.solde ?? 0);
  const write = ["admin", "comptable"].includes(staff.role);
  const byAcc = (a: string) => (rules ?? []).filter((r) => r.account === a);
  return (
    <>
      <PageHeader title="Créances douteuses" subtitle="Dépréciation des créances anciennes des patients, des organismes et de l'État, selon des règles d'ancienneté" />
      <AccountingNav current="/comptabilite/depreciations" />
      {sp.ok && <Notice tone="ok">{sp.ok}</Notice>}
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <Stat label="Dépréciation nécessaire" value={fcfa(need)} />
        <Stat label="Dépréciation comptabilisée (491)" value={fcfa(have)} />
        <Stat label={need - have >= 0 ? "Dotation à passer" : "Reprise à passer"} value={fcfa(Math.abs(need - have))} />
      </div>
      <Table head={["Créances", "Encours", "Dont anciennes (règle atteinte)", "Dépréciation"]}>
        {n.map((r) => (
          <tr key={r.account} data-besoin={r.account}><Td>{LABEL[r.account]} <span className="font-mono text-xs text-muted">{r.account}</span></Td><Td className="tabular-nums">{fcfa(Number(r.encours))}</Td><Td className="tabular-nums">{fcfa(Number(r.base_ancienne))}</Td><Td className="font-semibold tabular-nums">{fcfa(Number(r.depreciation))}</Td></tr>
        ))}
      </Table>
      {write && need !== have && (
        <form action={postProvisions} className="mt-4 flex items-end gap-3" data-passer-depreciation>
          <label className="flex flex-col gap-1 text-sm font-medium">Date de l&apos;écriture<input type="date" name="date" defaultValue={today} className="rounded-lg border border-line px-3 py-2" /></label>
          <Submit>{need > have ? "Passer la dotation" : "Passer la reprise"}</Submit>
        </form>
      )}
      <Card title="Règles d'ancienneté" className="mt-8">
        <p className="mb-3 text-sm text-muted">Taux appliqué selon l&apos;ancienneté de la créance (règle la plus ancienne atteinte). Valeurs proposées par défaut, à faire valider par votre commissaire aux comptes. Jusqu&apos;à trois paliers par catégorie.</p>
        <form action={saveProvisionRules} data-regles>
          <Table head={["Créances", "Palier 1 (jours · %)", "Palier 2 (jours · %)", "Palier 3 (jours · %)"]}>
            {Object.entries(LABEL).map(([a, l]) => (
              <tr key={a}>
                <Td>{l}</Td>
                {[1, 2, 3].map((k) => { const r = byAcc(a)[k - 1]; return (
                  <Td key={k}><span className="flex gap-1"><Input name={`d_${a}_${k}`} type="number" min={30} defaultValue={r?.min_days ?? ""} className="w-20" disabled={!write} /><Input name={`t_${a}_${k}`} type="number" min={1} max={100} defaultValue={r?.rate ?? ""} className="w-16" disabled={!write} /></span></Td>
                ); })}
              </tr>
            ))}
          </Table>
          {write && <div className="mt-3"><Submit variant="secondary">Enregistrer les règles</Submit></div>}
        </form>
      </Card>
    </>
  );
}
