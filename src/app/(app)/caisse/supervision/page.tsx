import { Badge, Card, Input, Notice, PageHeader, Stat, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { AutoRefresh } from "@/components/auto-refresh";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, fcfa, timeFr } from "@/lib/format";
import { PAY_METHOD_ALL } from "@/lib/labels";
import { dropCash, reviewCashDay } from "./actions";

export const dynamic = "force-dynamic";
const METHOD: Record<string, string> = { especes: "Espèces", wave: "Wave", orange_money: "Orange Money", carte: "Carte", cheque: "Chèque", virement: "Virement", mobile: "Mobile" };
const DAILY_CATEGORY: Record<string, string> = {
  factures: "Règlements de factures",
  avances: "Avances reçues",
  remboursements: "Remboursements d’avances",
  pharmacie: "Ventes de pharmacie au comptoir",
  imputations: "Imputations d’avances et d’avoirs",
  coffre: "Remises au coffre",
};
type SessionEvidence = { id: string; attendu: number; compte: number; ecart: number };
type DayRow = { category: string; method: string; operations: number; amount: number };
type Live = { id: string; cashier: string; opened_at: string; opening_float: number; by_method: Record<string, number>; drops: number; expected_cash: number; operations: number; last_at: string | null };

/**
 * Supervision des caisses : toutes les caisses ouvertes en direct (encaissements par mode, espèces attendues dans le tiroir,
 * dernière opération), remises au coffre en cours de poste, et clôtures des 7 derniers jours avec leurs écarts.
 */
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "direction"]);
  const sp = await searchParams;
  const supabase = await createClient();
  const requestedDay = sp.jour ?? "";
  const validDay = /^\d{4}-\d{2}-\d{2}$/.test(requestedDay) && Number.isFinite(Date.parse(requestedDay)) &&
    new Date(requestedDay).toISOString().slice(0, 10) === requestedDay;
  const day = validDay ? requestedDay : new Date().toISOString().slice(0, 10);
  const [{ data: live, error }, { data: closed }, daily, review] = await Promise.all([
    supabase.rpc("cash_sessions_live"),
    supabase.from("cash_sessions").select("id, opened_at, closed_at, expected_cash, counted_cash, difference, notes, cashier:profiles(full_name)").not("closed_at", "is", null)
      .gte("closed_at", new Date(Date.now() - 7 * 86_400_000).toISOString()).order("closed_at", { ascending: false }),
    supabase.rpc("consolidated_cash_day", { p_day: day }),
    supabase.from("cash_day_reviews").select("prepared_by, prepared_at, note, approved_at, movements, sessions").eq("day", day).maybeSingle(),
  ]);
  const L = (live ?? []) as Live[];
  type Cl = { id: string; opened_at: string; closed_at: string; expected_cash: number; counted_cash: number; difference: number; notes: string | null; cashier: { full_name: string } | null };
  const C = (closed ?? []) as unknown as Cl[];
  const inDrawers = L.reduce((s, x) => s + x.expected_cash, 0);
  const takings = L.reduce((s, x) => s + Object.values(x.by_method).reduce((a, b) => a + b, 0), 0);
  const gaps = C.filter((c) => c.difference !== 0);
  const idle = (d: string | null) => (d ? Math.round((Date.now() - +new Date(d)) / 60_000) : null);
  return (
    <>
      <AutoRefresh seconds={60} />
      <PageHeader title="Supervision des caisses" subtitle={`${L.length} caisse(s) ouverte(s)`} />
      {sp.ok === "remise" && <Notice tone="ok">Remise au coffre enregistrée.</Notice>}
      {(sp.erreur || error) && <Notice tone="danger"><span data-erreur>{sp.erreur ?? error?.message}</span></Notice>}
      <div className="mb-4 grid gap-3 sm:grid-cols-3" data-kpi>
        <Stat label="Encaissé dans les caisses ouvertes" value={fcfa(takings)} />
        <Stat label="Espèces attendues dans les tiroirs" value={fcfa(inDrawers)} />
        <Stat label="Clôtures avec écart (7 jours)" value={String(gaps.length)} hint={gaps.length ? fcfa(gaps.reduce((s, c) => s + c.difference, 0)) : undefined} />
      </div>
      <Card title="Situation consolidée de la journée" className="mb-5">
        <form className="mb-3 flex items-end gap-3">
          <label className="grid gap-1 text-sm">Journée (UTC)<Input name="jour" type="date" defaultValue={day} /></label>
          <Submit variant="secondary">Afficher</Submit>
        </form>
        <p className="mb-3 text-sm text-muted">Tous les guichets et paiements enregistrés, y compris ceux sans session de caisse. Imputations et remises au coffre sont présentées séparément.</p>
        {daily.error ? <Notice tone="danger">La situation consolidée est indisponible.</Notice> :
          <Table head={["Flux", "Moyen", "Écritures", "Montant"]} empty="Aucun mouvement pour cette journée.">
            {((daily.data ?? []) as DayRow[]).map((row) => <tr key={`${row.category}:${row.method}`}>
              <Td>{DAILY_CATEGORY[row.category]}</Td><Td>{PAY_METHOD_ALL[row.method] ?? row.method}</Td>
              <Td>{row.operations}</Td><Td>{fcfa(Number(row.amount))}</Td>
            </tr>)}
          </Table>}
      </Card>
      <Card title="Visa de la journée" className="mb-5">
        {sp.ok === "visa" && <Notice tone="ok">Contrôle enregistré.</Notice>}
        {review.error ? <Notice tone="danger">Le dossier de visa est indisponible.</Notice> : <>
          {review.data && <div className="mb-3 space-y-1 text-sm">
            <p>Préparation du {dateFr(review.data.prepared_at)} à {timeFr(review.data.prepared_at)} · {review.data.note}</p>
            <p>{review.data.sessions.length} clôture(s) de session dans le relevé préparé.</p>
            {review.data.approved_at && <Badge tone="ok">Visé le {dateFr(review.data.approved_at)} à {timeFr(review.data.approved_at)}</Badge>}
            <details>
              <summary>Voir les montants du relevé préparé</summary>
              <Table head={["Flux", "Moyen", "Opérations", "Montant"]}>
                {(review.data.movements as DayRow[]).map((row) => <tr key={`${row.category}:${row.method}`}>
                  <Td>{DAILY_CATEGORY[row.category]}</Td><Td>{PAY_METHOD_ALL[row.method] ?? row.method}</Td>
                  <Td>{row.operations}</Td><Td>{fcfa(Number(row.amount))}</Td>
                </tr>)}
              </Table>
              <Table head={["Session", "Espèces attendues", "Espèces comptées", "Écart"]}>
                {(review.data.sessions as SessionEvidence[]).map((row) => <tr key={row.id}>
                  <Td>{row.id}</Td><Td>{fcfa(row.attendu)}</Td><Td>{fcfa(row.compte)}</Td><Td>{fcfa(row.ecart)}</Td>
                </tr>)}
              </Table>
            </details>
          </div>}
          {!review.data?.approved_at && day < new Date().toISOString().slice(0, 10) &&
            <div className="flex flex-wrap items-end gap-3">
              <form action={reviewCashDay.bind(null, day, false)} className="flex flex-wrap items-end gap-2">
                <label className="grid gap-1 text-sm">Note de contrôle et justification des écarts<Input name="note" required minLength={3} maxLength={1000} /></label>
                <Submit variant="secondary">{review.data ? "Actualiser la préparation" : "Préparer le visa"}</Submit>
              </form>
              {review.data && review.data.prepared_by !== staff.id &&
                <form action={reviewCashDay.bind(null, day, true)}><Submit>Viser la journée</Submit></form>}
              {review.data?.prepared_by === staff.id && <p className="text-sm text-muted">Visa attendu d’un second agent habilité.</p>}
            </div>}
        </>}
      </Card>
      {!L.length ? <Notice tone="info">Aucune caisse ouverte.</Notice> : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {L.map((x) => {
            const m = idle(x.last_at);
            return (
              <Card key={x.id} title={x.cashier}>
                <div data-caisse={x.id} className="text-sm">
                  <p className="text-muted">Ouverte à {timeFr(x.opened_at)}{dateFr(x.opened_at) !== dateFr(new Date().toISOString()) ? ` le ${dateFr(x.opened_at)}` : ""} · fond de caisse {fcfa(x.opening_float)}</p>
                  <ul className="mt-2" data-modes>{Object.entries(x.by_method).map(([k, v]) => <li key={k}>{METHOD[k] ?? k} : {fcfa(v)}</li>)}{!Object.keys(x.by_method).length && <li className="text-muted">Aucun encaissement</li>}</ul>
                  {x.drops > 0 && <p className="mt-1">Remis au coffre : {fcfa(x.drops)}</p>}
                  <p className="mt-2 font-semibold" data-attendu>Espèces attendues dans le tiroir : {fcfa(x.expected_cash)}</p>
                  <p className="text-xs text-muted">{x.operations} opération(s){m !== null ? ` · dernière il y a ${m < 60 ? `${m} min` : `${Math.floor(m / 60)} h`}` : ""}</p>
                  {(dateFr(x.opened_at) !== dateFr(new Date().toISOString())) && <Badge tone="warn">non clôturée la veille</Badge>}
                  <form action={dropCash.bind(null, x.id)} className="mt-3 flex flex-wrap items-end gap-2" data-remise>
                    <Input name="amount" type="number" min={1} max={x.expected_cash} required placeholder="Montant" className="w-32" />
                    <Input name="note" placeholder="Note (facultatif)" className="w-40" />
                    <Submit variant="secondary" className="px-2 py-1" pendingText="…">Remise au coffre</Submit>
                  </form>
                </div>
              </Card>);
          })}
        </div>)}
      <Card title="Clôtures des 7 derniers jours" className="mt-6">
        {!C.length ? <p className="text-sm text-muted">Aucune clôture.</p> : (
          <ul className="divide-y divide-line text-sm" data-clotures>{C.map((c) => (
            <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 py-2" data-cloture={c.id}>
              <span>{c.cashier?.full_name} · {dateFr(c.closed_at)} {timeFr(c.opened_at)}–{timeFr(c.closed_at)} · attendu {fcfa(c.expected_cash)}, compté {fcfa(c.counted_cash)}{c.notes ? ` · « ${c.notes} »` : ""}</span>
              {c.difference === 0 ? <Badge tone="ok">juste</Badge> : <Badge tone={c.difference < 0 ? "danger" : "warn"}>{c.difference > 0 ? "excédent" : "manquant"} {fcfa(Math.abs(c.difference))}</Badge>}
            </li>))}</ul>)}
      </Card>
    </>
  );
}
