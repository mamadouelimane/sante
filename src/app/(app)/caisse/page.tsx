import Link from "next/link";
import { Badge, Card, Field, Input, Notice, PageHeader, Stat, Table, Td, Textarea } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateTimeFr, fcfa, fullName, timeFr } from "@/lib/format";
import { PAY_METHOD_ALL } from "@/lib/labels";
import { closeSession, openSession } from "./actions";

const EXTRA: Record<string, string> = { avances_especes: "Avances (espèces)", remboursements_especes: "Remboursements d'avances", ventes_comptoir_especes: "Ventes pharmacie (espèces)", remises_coffre: "Remises au coffre" };

export const metadata = { title: "Caisse" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "accueil", "caisse", "direction"]);
  const sp = await searchParams;
  const supabase = await createClient();
  const cashier = can(staff, ["admin", "accueil", "caisse"]);
  const { data: open } = await supabase.from("cash_sessions").select("*").eq("cashier_id", staff.id).is("closed_at", null).maybeSingle();
  const [{ data: pays }, { data: history }, { data: expected }] = await Promise.all([
    open ? supabase.from("payments").select("id, amount, method, reference, paid_at, invoice:invoices(id, number, patient:patients(first_name, last_name))").eq("session_id", open.id).order("paid_at", { ascending: false })
      : Promise.resolve({ data: [] }),
    supabase.from("cash_sessions").select("id, opened_at, closed_at, opening_float, expected_cash, counted_cash, difference, totals, notes, auto_opened, cashier:profiles(full_name)")
      .not("closed_at", "is", null).order("closed_at", { ascending: false }).limit(30),
    open ? supabase.rpc("my_cash_session_expected", { p_session: open.id }) : Promise.resolve({ data: null }),
  ]);
  type P = { id: string; amount: number; method: string; reference: string | null; paid_at: string; invoice: { id: string; number: number; patient: { first_name: string; last_name: string } | null } | null };
  const list = (pays ?? []) as unknown as P[];
  const by = (m: string) => list.filter((p) => p.method === m).reduce((s, p) => s + p.amount, 0);
  const expectedLabel = expected == null ? "Indisponible" : fcfa(Number(expected));

  return (
    <>
      <PageHeader title="Caisse" subtitle={open ? `Caisse ouverte depuis ${timeFr(open.opened_at)}${open.auto_opened ? " (ouverte automatiquement au premier encaissement)" : ""}` : "Ouvrez votre caisse en début de poste, clôturez-la en fin de poste"} actions={<div className="flex gap-4">{cashier && <Link className="text-sm font-semibold text-primary" href="/caisse/encaisser">Encaisser plusieurs factures</Link>}<Link className="text-sm font-semibold text-primary" href="/caisse/mobile">Paiements Wave et Orange Money →</Link>{["admin", "direction"].includes(staff.role) && <Link className="text-sm text-primary" href="/caisse/supervision">Supervision des caisses</Link>}</div>} />
      {sp.ok && <Notice tone="ok">Enregistré.</Notice>}
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}

      {cashier && !open && (
        <Card title="Ouvrir ma caisse" className="mb-6 max-w-md">
          <form action={openSession} className="flex items-end gap-3">
            <Field label="Fond de caisse (FCFA)" className="flex-1"><Input name="float" type="number" min={0} defaultValue={0} /></Field>
            <Submit>Ouvrir</Submit>
          </form>
        </Card>
      )}

      {open && (
        <>
          <div className="mb-6 grid gap-4 sm:grid-cols-5">
            <Stat label="Espèces" value={fcfa(by("especes"))} hint={`fond ${fcfa(open.opening_float)}`} />
            <Stat label="Wave" value={fcfa(by("wave"))} />
            <Stat label="Orange Money" value={fcfa(by("orange_money"))} />
            <Stat label="Carte et autres" value={fcfa(by("carte") + by("autre") + by("assurance"))} />
            <Stat label="Espèces attendues en caisse" value={expectedLabel} />
          </div>
          <div className="grid gap-6 lg:grid-cols-3">
            <div className="lg:col-span-2">
              <Table head={["Heure", "Facture", "Patient", "Mode", "Référence", "Montant"]} empty="Aucun encaissement dans cette session.">
                {list.map((p) => (
                  <tr key={p.id}>
                    <Td className="tabular-nums">{timeFr(p.paid_at)}</Td>
                    <Td>{p.invoice ? <Link className="text-primary" href={`/factures/${p.invoice.id}`}>{String(p.invoice.number).padStart(5, "0")}</Link> : "—"}</Td>
                    <Td>{fullName(p.invoice?.patient)}</Td><Td>{PAY_METHOD_ALL[p.method]}</Td><Td className="text-muted">{p.reference ?? "—"}</Td>
                    <Td className="tabular-nums text-right">{fcfa(p.amount)}</Td>
                  </tr>
                ))}
              </Table>
            </div>
            <Card title="Clôturer ma caisse" className="h-fit">
              <form action={closeSession} className="flex flex-col gap-3">
                <Field label="Espèces comptées (FCFA)" hint={`Attendu : ${expectedLabel}`}><Input name="counted" type="number" min={0} required /></Field>
                <Field label="Explication en cas d'écart"><Textarea name="notes" className="min-h-16" /></Field>
                <Submit variant="danger">Clôturer</Submit>
              </form>
            </Card>
          </div>
        </>
      )}

      <h2 className="mb-3 mt-8 text-lg font-semibold">Caisses clôturées{can(staff, ["admin", "direction"]) ? "" : " (les miennes)"}</h2>
      <Table head={["Caissier", "Ouverture", "Clôture", "Encaissé", "Espèces attendues", "Comptées", "Écart", ""]} empty="Aucune caisse clôturée.">
        {(history ?? []).map((h) => {
          const totals = (h.totals ?? {}) as Record<string, number>;
          const sum = Object.entries(totals)
            .filter(([kind]) => kind !== "remboursements_especes" && kind !== "remises_coffre")
            .reduce((s, [, value]) => s + Number(value), 0);
          return (
            <tr key={h.id}>
              <Td>{(h.cashier as unknown as { full_name: string } | null)?.full_name}</Td>
              <Td className="tabular-nums">{dateTimeFr(h.opened_at)}</Td><Td className="tabular-nums">{dateTimeFr(h.closed_at)}</Td>
              <Td className="tabular-nums">{fcfa(sum)}<div className="text-xs text-muted">{Object.entries(totals).filter(([, v]) => Number(v) !== 0).map(([k, v]) => `${PAY_METHOD_ALL[k] ?? EXTRA[k] ?? k} ${fcfa(Number(v))}`).join(" · ")}</div></Td>
              <Td className="tabular-nums">{fcfa(h.expected_cash)}</Td><Td className="tabular-nums">{fcfa(h.counted_cash)}</Td>
              <Td>{h.difference === 0 ? <Badge tone="ok">0</Badge> : <><Badge tone="danger">{fcfa(h.difference)}</Badge><div className="text-xs text-muted">{h.notes}</div></>}</Td>
              <Td><Link className="text-sm text-primary underline" href={`/caisse/${h.id}/imprimer`} data-arrete-lien>Arrêté</Link></Td>
            </tr>
          );
        })}
      </Table>
    </>
  );
}
