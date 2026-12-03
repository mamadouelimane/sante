import Link from "next/link";
import { Badge, LinkButton, Notice, PageHeader, Stat, Table, Td } from "@/components/ui";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, fcfa, fullName } from "@/lib/format";
import { BATCH_STATUS, PAYER_KIND } from "@/lib/labels";

export const metadata = { title: "Tiers payant" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "caisse", "direction", "comptable"]);
  const sp = await searchParams;
  const supabase = await createClient();
  const [{ data: payers }, { data: open }, { data: batches }, { data: rejected }] = await Promise.all([
    supabase.from("payers").select("id, name, kind, rate, delay_days").order("name"),
    supabase.from("invoices").select("payer_id, payer_amount, payer_status").in("payer_status", ["a_envoyer", "envoyee", "rejetee"]).neq("status", "annulee"),
    supabase.from("claim_batches").select("id, number, status, total, paid_amount, created_at, sent_at, settled_at, payer_id").order("created_at", { ascending: false }).limit(50),
    supabase.from("invoices").select("id, number, payer_amount, rejection_reason, payer_id, patient:patients(first_name, last_name)").eq("payer_status", "rejetee").neq("status", "annulee").limit(50),
  ]);
  const sum = (pid: string, st: string) => (open ?? []).filter((i) => i.payer_id === pid && i.payer_status === st).reduce((s, i) => s + i.payer_amount, 0);
  const cnt = (pid: string, st: string) => (open ?? []).filter((i) => i.payer_id === pid && i.payer_status === st).length;
  const name = new Map((payers ?? []).map((p) => [p.id, p.name]));
  const delay = new Map((payers ?? []).map((p) => [p.id, p.delay_days]));
  const total = (st: string) => (open ?? []).filter((i) => i.payer_status === st).reduce((s, i) => s + i.payer_amount, 0);
  const late = (batches ?? []).filter((b) => b.status === "envoyee" && b.sent_at && Date.now() - new Date(b.sent_at).getTime() > (delay.get(b.payer_id) ?? 60) * 86_400_000);
  const write = can(staff, ["admin", "caisse"]);

  return (
    <>
      <PageHeader title="Tiers payant" subtitle="Parts dues par les organismes : CSU, IPM, assurances, gratuités de l'État"
        actions={<><LinkButton href="/tiers-payant/rejets">Rejets</LinkButton><LinkButton variant="secondary" href="/tiers-payant/bons">Bons de prise en charge</LinkButton><LinkButton variant="secondary" href="/tiers-payant/accords">Accords préalables</LinkButton><LinkButton variant="secondary" href="/tiers-payant/verifications">Vérifications des droits</LinkButton><LinkButton variant="secondary" href="/tiers-payant/gratuites">Gratuités de l&apos;État</LinkButton></>} />
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      <div className="mb-6 grid gap-4 sm:grid-cols-4">
        <Stat label="À transmettre" value={fcfa(total("a_envoyer"))} />
        <Stat label="Transmis, en attente de règlement" value={fcfa(total("envoyee"))} />
        <Stat label="Rejets à corriger" value={(rejected ?? []).length} hint={fcfa(total("rejetee"))} />
        <Stat label="Bordereaux hors délai contractuel" value={late.length} />
      </div>
      <h2 className="mb-3 text-lg font-semibold">Par organisme</h2>
      <Table head={["Organisme", "Type", "Taux", "À transmettre", "Transmis", ""]}>
        {(payers ?? []).map((p) => (
          <tr key={p.id} data-payer={p.name}>
            <Td className="font-medium">{p.name}</Td><Td>{PAYER_KIND[p.kind]}</Td><Td className="tabular-nums">{p.rate} %</Td>
            <Td className="tabular-nums">{fcfa(sum(p.id, "a_envoyer"))} <span className="text-xs text-muted">({cnt(p.id, "a_envoyer")} fact.)</span></Td>
            <Td className="tabular-nums">{fcfa(sum(p.id, "envoyee"))}</Td>
            <Td>{cnt(p.id, "a_envoyer") > 0 && <LinkButton className="px-3 py-1" href={`/tiers-payant/controle?payeur=${p.id}`}>{write ? "Contrôler et créer le bordereau" : "Contrôler"}</LinkButton>}</Td>
          </tr>
        ))}
      </Table>
      {(rejected ?? []).length > 0 && (
        <>
          <h2 className="mb-3 mt-8 text-lg font-semibold">Factures rejetées</h2>
          <Table head={["Facture", "Patient", "Organisme", "Part organisme", "Motif"]}>
            {(rejected ?? []).map((r) => (
              <tr key={r.id}>
                <Td><Link className="text-primary" href={`/factures/${r.id}`}>{String(r.number).padStart(5, "0")}</Link></Td>
                <Td>{fullName(r.patient as unknown as { first_name: string; last_name: string })}</Td><Td>{name.get(r.payer_id!)}</Td>
                <Td className="tabular-nums">{fcfa(r.payer_amount)}</Td><Td className="text-danger">{r.rejection_reason}</Td>
              </tr>
            ))}
          </Table>
        </>
      )}
      <h2 className="mb-3 mt-8 text-lg font-semibold">Bordereaux</h2>
      <Table head={["N°", "Organisme", "Créé le", "Montant", "Réglé", "Statut"]} empty="Aucun bordereau.">
        {(batches ?? []).map((b) => (
          <tr key={b.id}>
            <Td><Link className="font-semibold text-primary" href={`/tiers-payant/${b.id}`}>{b.number}</Link></Td>
            <Td>{name.get(b.payer_id)}</Td><Td>{dateFr(b.created_at)}</Td>
            <Td className="tabular-nums">{fcfa(b.total)}</Td><Td className="tabular-nums">{b.settled_at ? fcfa(b.paid_amount) : "—"}</Td>
            <Td><Badge tone={BATCH_STATUS[b.status]?.tone}>{BATCH_STATUS[b.status]?.label}</Badge>{late.some((l) => l.id === b.id) && <> <Badge tone="danger">hors délai</Badge></>}</Td>
          </tr>
        ))}
      </Table>
    </>
  );
}
