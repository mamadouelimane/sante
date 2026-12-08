import Link from "next/link";
import { Badge, Input, Notice, PageHeader, Select, Stat, Table, Td } from "@/components/ui";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateTimeFr, fcfa, fullName, todayISO } from "@/lib/format";
import { PROVIDER_LABEL, type Provider } from "@/lib/mobile-money";
import { MOBILE_STATUS } from "../../factures/[id]/mobile-card";

export const metadata = { title: "Paiements mobiles" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requireRole(["admin", "accueil", "caisse", "direction"]);
  const sp = await searchParams;
  const du = sp.du || todayISO();
  const au = sp.au || todayISO();
  const supabase = await createClient();
  let q = supabase.from("payment_requests")
    .select("id, provider, mode, amount, status, transaction_id, error, created_at, paid_at, invoice:invoices(id, number, patient:patients(first_name, last_name)), author:profiles(full_name)", { count: "exact" })
    .gte("created_at", `${du}T00:00:00`).lte("created_at", `${au}T23:59:59`).order("created_at", { ascending: false }).limit(500);
  if (sp.statut) q = q.eq("status", sp.statut);
  const [{ data, count, error }, { count: refunds, error: refundError }] = await Promise.all([
    q,
    supabase.from("payment_requests").select("id", { count: "exact", head: true }).eq("status", "a_rembourser"),
  ]);
  type R = { id: string; provider: Provider; mode: string; amount: number; status: string; transaction_id: string | null; error: string | null; created_at: string; paid_at: string | null;
    invoice: { id: string; number: number; patient: { first_name: string; last_name: string } | null } | null; author: { full_name: string } | null };
  const list = (data ?? []) as unknown as R[];
  const sum = (p: Provider) => list.filter((r) => r.provider === p && r.status === "payee" && r.mode !== "test").reduce((s, r) => s + r.amount, 0);

  return (
    <>
      <PageHeader title="Paiements mobiles" subtitle="Demandes Wave et Orange Money, confirmées automatiquement par l'opérateur" actions={<Link className="text-sm text-primary" href="/caisse">← Caisse</Link>} />
      <form className="mb-6 flex flex-wrap items-end gap-2">
        <label className="text-sm">Du <Input type="date" name="du" defaultValue={du} /></label>
        <label className="text-sm">Au <Input type="date" name="au" defaultValue={au} /></label>
        <Select name="statut" defaultValue={sp.statut ?? ""}>
          <option value="">Tous les statuts</option>
          {Object.entries(MOBILE_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
        </Select>
        <button className="rounded-lg border border-line bg-white px-3 py-2 text-sm font-semibold">Afficher</button>
      </form>
      {error && <Notice tone="danger">Impossible de charger les demandes de paiement.</Notice>}
      {count !== null && count > list.length && <Notice tone="info">{list.length} demandes affichées sur {count}. Réduisez la période pour examiner toutes les demandes.</Notice>}
      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <Stat label="Wave, lignes affichées" value={error ? "—" : fcfa(sum("wave"))} hint="Paiements confirmés, hors tests" />
        <Stat label="Orange Money, lignes affichées" value={error ? "—" : fcfa(sum("orange_money"))} hint="Paiements confirmés, hors tests" />
        <Stat label="À rembourser (toutes dates)" value={refundError ? "—" : refunds ?? "—"} hint="Demandes en attente de régularisation" />
      </div>
      <Table head={["Créée", "Patient", "Facture", "Opérateur", "Montant", "Statut", "Transaction", "Par"]} empty="Aucune demande sur la période.">
        {list.map((r) => (
          <tr key={r.id}>
            <Td>{dateTimeFr(r.created_at)}</Td>
            <Td>{fullName(r.invoice?.patient)}</Td>
            <Td>{r.invoice && <Link className="text-primary" href={`/factures/${r.invoice.id}`}>n° {String(r.invoice.number).padStart(5, "0")}</Link>}</Td>
            <Td>{PROVIDER_LABEL[r.provider]}{r.mode === "test" ? " (test)" : ""}</Td>
            <Td className="tabular-nums">{fcfa(r.amount)}</Td>
            <Td><Badge tone={MOBILE_STATUS[r.status]?.tone}>{MOBILE_STATUS[r.status]?.label}</Badge>{r.error && <div className="text-xs text-muted">{r.error}</div>}</Td>
            <Td className="text-muted">{r.transaction_id ?? "—"}</Td>
            <Td className="text-muted">{r.author?.full_name ?? "—"}</Td>
          </tr>
        ))}
      </Table>
    </>
  );
}
