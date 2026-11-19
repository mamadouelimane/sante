import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, Notice, PageHeader, Stat, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, fcfa } from "@/lib/format";
import { CLAIM_ISSUE } from "@/lib/claims";
import { createCheckedBatch } from "../actions";

export const metadata = { title: "Contrôle avant envoi" };
type R = { invoice_id: string; number: number; issued_at: string; patient_id: string; patient_name: string; file_number: string; payer_amount: number; issues: string[]; blocking: boolean };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "caisse", "direction", "comptable"]);
  const sp = await searchParams;
  if (!sp.payeur) notFound();
  const supabase = await createClient();
  const [{ data: payer }, { data, error }] = await Promise.all([
    supabase.from("payers").select("id, name, rate, delay_days").eq("id", sp.payeur).maybeSingle(),
    supabase.rpc("invoice_claim_risks", { p_payer: sp.payeur }),
  ]);
  if (!payer) notFound();
  const rows = (data ?? []) as R[];
  const blocking = rows.filter((r) => r.blocking), warned = rows.filter((r) => !r.blocking && r.issues.length), clean = rows.filter((r) => !r.issues.length);
  const sum = (l: R[]) => l.reduce((s, r) => s + r.payer_amount, 0);
  const write = can(staff, ["admin", "caisse"]);
  return (
    <>
      <PageHeader title={`Contrôle avant envoi — ${payer.name}`} subtitle={`Taux ${payer.rate} % · délai de règlement ${payer.delay_days} jours`} actions={<Link className="text-sm text-primary" href="/tiers-payant">Tiers payant</Link>} />
      {(sp.erreur || error) && <Notice tone="danger">{sp.erreur ?? error?.message}</Notice>}
      <div className="mb-6 grid gap-4 sm:grid-cols-3" data-controle>
        <Stat label="Factures conformes" value={clean.length} hint={fcfa(sum(clean))} />
        <Stat label="À vérifier (alertes)" value={warned.length} hint={fcfa(sum(warned))} />
        <Stat label="Bloquantes (rejet quasi certain)" value={blocking.length} hint={fcfa(sum(blocking))} />
      </div>
      {rows.length === 0 ? <p className="text-sm text-muted">Aucune facture à transmettre.</p> : (
        <form action={createCheckedBatch.bind(null, payer.id)} className="flex flex-col gap-4">
          <Table head={["Écarter", "Facture", "Patient", "Part organisme", "Anomalies"]}>
            {rows.map((r) => (
              <tr key={r.invoice_id} data-facture={r.number} data-bloquante={r.blocking ? "1" : "0"} className={r.blocking ? "bg-danger-soft/40" : ""}>
                <Td><input type="checkbox" name="exclude" value={r.invoice_id} defaultChecked={r.blocking} aria-label={`Écarter la facture ${r.number}`} /></Td>
                <Td><Link className="font-semibold text-primary" href={`/factures/${r.invoice_id}`}>{String(r.number).padStart(5, "0")}</Link><span className="block text-xs text-muted">{dateFr(r.issued_at)}</span></Td>
                <Td><Link className="text-primary" href={`/patients/${r.patient_id}`}>{r.patient_name}</Link><span className="block text-xs text-muted">{r.file_number}</span></Td>
                <Td className="tabular-nums">{fcfa(r.payer_amount)}</Td>
                <Td>{r.issues.length === 0 ? <Badge tone="ok">Conforme</Badge> : (
                  <ul className="flex flex-col gap-1 text-sm">
                    {r.issues.map((k) => <li key={k}><Badge tone={CLAIM_ISSUE[k]?.blocking ? "danger" : "warn"}>{CLAIM_ISSUE[k]?.label ?? k}</Badge> <span className="text-xs text-muted">{CLAIM_ISSUE[k]?.fix}</span>
                      {k === "droits_non_verifies" || k === "droits_expires" ? <> · <Link className="text-xs text-primary" href={`/patients/${r.patient_id}/droits`}>vérifier</Link></> : null}</li>)}
                  </ul>
                )}</Td>
              </tr>
            ))}
          </Table>
          {write && <div className="flex items-center gap-3"><Submit>Créer le bordereau sans les factures écartées</Submit><span className="text-sm text-muted">Les factures écartées restent à transmettre : corrigez-les pour le prochain bordereau.</span></div>}
        </form>
      )}
    </>
  );
}
