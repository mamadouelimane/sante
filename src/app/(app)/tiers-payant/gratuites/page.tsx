import Link from "next/link";
import { Button, Input, PageHeader, Stat, Table, Td } from "@/components/ui";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, fcfa, fullName } from "@/lib/format";
import { PAYER_STATUS } from "@/lib/labels";

export const metadata = { title: "Gratuités de l'État" };

type Row = { scheme_id: string; code: string; name: string; invoices: number; patients: number; amount: number; sent: number; paid: number };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requireRole(["admin", "caisse", "direction", "comptable"]);
  const sp = await searchParams;
  const month = /^\d{4}-\d{2}$/.test(sp.mois ?? "") ? sp.mois! : new Date().toISOString().slice(0, 7);
  const supabase = await createClient();
  const t0 = `${month}-01`;
  const [y, m] = month.split("-").map(Number);
  const t1 = new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 10);
  const [{ data: summary }, { data: invs }, { data: rec }] = await Promise.all([
    supabase.rpc("free_care_summary", { p_month: t0 }),
    supabase.from("invoices").select("id, number, issued_at, total, payer_amount, payer_status, free_care_proof, scheme:free_care_schemes(name), patient:patients(first_name, last_name, file_number)")
      .not("free_care_scheme_id", "is", null).neq("status", "annulee").gte("issued_at", t0).lt("issued_at", t1).order("issued_at", { ascending: false }).limit(300),
    supabase.rpc("free_care_receivables"),
  ]);
  type R = { scheme_id: string; code: string; name: string; a_transmettre: number; j0_90: number; j90_180: number; j180_365: number; plus_1_an: number; rejete: number; total_du: number; factures: number; plus_ancienne: string | null };
  const recs = ((rec ?? []) as R[]).filter((r) => Number(r.total_du) > 0);
  const rt = (k: keyof R) => recs.reduce((x, r) => x + Number(r[k]), 0);
  const rows = (summary ?? []) as Row[];
  const tot = (k: keyof Row) => rows.reduce((s, r) => s + Number(r[k]), 0);
  type I = { id: string; number: number; issued_at: string; total: number; payer_amount: number; payer_status: string; free_care_proof: string | null; scheme: { name: string } | null; patient: { first_name: string; last_name: string; file_number: string } };
  const list = (invs ?? []) as unknown as I[];
  const label = new Intl.DateTimeFormat("fr-FR", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${t0}T00:00:00Z`));

  return (
    <>
      <PageHeader title="Gratuités de l'État" subtitle={`Soins pris en charge à 100 % — ${label}`}
        actions={<Link className="text-sm text-primary" href="/tiers-payant">← Tiers payant</Link>} />
      <form className="mb-6 flex items-end gap-2">
        <label className="flex flex-col gap-1 text-sm">Mois<Input type="month" name="mois" defaultValue={month} /></label>
        <Button type="submit" variant="secondary">Afficher</Button>
      </form>
      <section className="mb-8" data-creances>
        <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-base font-semibold">Créances de l&apos;État par ancienneté (toutes périodes)</h2>
          <Link className="text-sm font-semibold text-primary" href="/tiers-payant/gratuites/creances" prefetch={false}>Exporter le relevé détaillé (CSV)</Link>
        </div>
        <Table head={["Dispositif", "À transmettre", "Transmis 0-90 j", "90-180 j", "180-365 j", "Plus d'un an", "Rejetés", "Total dû", "Depuis le"]} empty="Aucune créance en cours.">
          {recs.map((r) => (
            <tr key={r.scheme_id} data-creance={r.code}>
              <Td className="font-medium">{r.name}<div className="text-xs text-muted">{r.factures} facture(s)</div></Td>
              {(["a_transmettre", "j0_90", "j90_180", "j180_365", "plus_1_an", "rejete"] as const).map((k) => <Td key={k} className={`tabular-nums ${k === "plus_1_an" && Number(r[k]) > 0 ? "font-semibold text-danger" : ""}`}>{Number(r[k]) ? fcfa(Number(r[k])) : "—"}</Td>)}
              <Td className="font-semibold tabular-nums">{fcfa(Number(r.total_du))}</Td>
              <Td>{r.plus_ancienne ? dateFr(r.plus_ancienne) : "—"}</Td>
            </tr>
          ))}
          {recs.length > 1 && (
            <tr className="font-semibold"><Td>Total</Td>{(["a_transmettre", "j0_90", "j90_180", "j180_365", "plus_1_an", "rejete", "total_du"] as const).map((k) => <Td key={k} className="tabular-nums">{fcfa(rt(k))}</Td>)}<Td>{""}</Td></tr>
          )}
        </Table>
      </section>
      <div className="mb-6 grid gap-4 sm:grid-cols-4">
        <Stat label="Montant pris en charge" value={fcfa(tot("amount"))} />
        <Stat label="Factures" value={tot("invoices")} hint={`${tot("patients")} patient(s)`} />
        <Stat label="Transmis à l'État" value={fcfa(tot("sent"))} />
        <Stat label="Remboursé" value={fcfa(tot("paid"))} />
      </div>
      <Table head={["Dispositif", "Patients", "Factures", "Montant", "Transmis", "Remboursé"]}>
        {rows.map((r) => (
          <tr key={r.scheme_id} data-scheme={r.code}>
            <Td className="font-medium">{r.name}</Td><Td className="tabular-nums">{r.patients}</Td><Td className="tabular-nums">{r.invoices}</Td>
            <Td className="tabular-nums">{fcfa(r.amount)}</Td><Td className="tabular-nums">{fcfa(r.sent)}</Td><Td className="tabular-nums">{fcfa(r.paid)}</Td>
          </tr>
        ))}
      </Table>
      <h2 className="mb-3 mt-8 text-lg font-semibold">Factures et justificatifs</h2>
      <Table head={["Facture", "Date", "Patient", "Dispositif", "Justificatif", "Montant", "Statut"]} empty="Aucune gratuité ce mois-ci.">
        {list.map((i) => (
          <tr key={i.id}>
            <Td><Link className="text-primary" href={`/factures/${i.id}`}>{String(i.number).padStart(5, "0")}</Link></Td>
            <Td>{dateFr(i.issued_at)}</Td>
            <Td>{fullName(i.patient)}<div className="text-xs text-muted">{i.patient.file_number}</div></Td>
            <Td>{i.scheme?.name}</Td>
            <Td className={i.free_care_proof ? "text-muted" : "text-danger"}>{i.free_care_proof ?? "Manquant"}</Td>
            <Td className="tabular-nums">{fcfa(i.payer_amount)}</Td>
            <Td>{PAYER_STATUS[i.payer_status]?.label}</Td>
          </tr>
        ))}
      </Table>
    </>
  );
}
