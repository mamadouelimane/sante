import { Card, Notice, PageHeader, Stat, Table, Td } from "@/components/ui";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { fcfa } from "@/lib/format";
import { AccountingNav } from "../nav";

export const metadata = { title: "Trésorerie" };
const ACC: Record<string, string> = { "571": "Caisse", "521": "Banque", "5215": "Wave", "5216": "Orange Money" };
type F = { soldes: Record<string, number>; encaissements: { patients: number; organismes: number }; decaissements: { j30: number; j60: number; j90: number; en_retard: number }; commandes_engagees: number; masse_salariale_mensuelle: number };

export default async function Page() {
  await requireRole(["admin", "direction", "comptable"]);
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("treasury_forecast");
  const f = data as F | null;
  if (!f) return <><PageHeader title="Trésorerie" /><AccountingNav current="/comptabilite/tresorerie" /><Notice tone="danger">{error?.message ?? "Indisponible"}</Notice></>;
  const cash = Object.values(f.soldes).reduce((a, b) => a + Number(b), 0);
  const pay = Number(f.masse_salariale_mensuelle);
  // hypothèse prudente : 50 % des créances patients et 30 % des créances organismes encaissées sous 90 jours, réparties par tiers
  const inflow = Math.round((Number(f.encaissements.patients) * 0.5 + Number(f.encaissements.organismes) * 0.3) / 3);
  const commit = Math.round(Number(f.commandes_engagees) / 3);
  const rows = [["0 à 30 jours", Number(f.decaissements.j30)], ["31 à 60 jours", Number(f.decaissements.j60)], ["61 à 90 jours", Number(f.decaissements.j90)]] as [string, number][];
  let bal = cash;
  return (
    <>
      <PageHeader title="Trésorerie" subtitle="Soldes disponibles et prévision à 90 jours" />
      <AccountingNav current="/comptabilite/tresorerie" />
      <div className="mb-6 grid gap-3 sm:grid-cols-4">
        <Stat label="Trésorerie disponible" value={fcfa(cash)} hint="caisse, banque, mobile money (écritures validées)" />
        <Stat label="Créances patients" value={fcfa(f.encaissements.patients)} />
        <Stat label="Créances organismes" value={fcfa(f.encaissements.organismes)} />
        <Stat label="Factures fournisseurs en retard" value={fcfa(f.decaissements.en_retard)} />
      </div>
      <Card title="Soldes par compte" className="mb-6">
        <Table head={["Compte", "Solde"]} empty="Aucune écriture de trésorerie.">
          {Object.entries(f.soldes).map(([a, s]) => <tr key={a} data-compte={a}><Td>{a} — {ACC[a] ?? "Trésorerie"}</Td><Td className={`tabular-nums ${Number(s) < 0 ? "text-danger" : ""}`}>{fcfa(s)}</Td></tr>)}
        </Table>
      </Card>
      <Card title="Prévision">
        <Table head={["Période", "Encaissements attendus", "Fournisseurs à payer", "Commandes engagées", "Salaires", "Solde prévisionnel"]}>
          {rows.map(([l, out]) => { bal = bal + inflow - out - commit - pay; return (
            <tr key={l} data-periode={l}><Td>{l}</Td><Td className="tabular-nums">{fcfa(inflow)}</Td><Td className="tabular-nums">{fcfa(out)}</Td><Td className="tabular-nums">{fcfa(commit)}</Td><Td className="tabular-nums">{fcfa(pay)}</Td>
              <Td className={`font-semibold tabular-nums ${bal < 0 ? "text-danger" : ""}`}>{fcfa(bal)}</Td></tr>); })}
        </Table>
        <p className="mt-2 text-xs text-muted">Hypothèses : 50 % des créances patients et 30 % des créances des organismes encaissés sur 90 jours, commandes engagées et salaires (moyenne des 3 dernières paies) répartis par mois. Un solde négatif signale un besoin de financement.</p>
      </Card>
    </>
  );
}
