import Link from "next/link";
import { Badge, Button, Notice, PageHeader, Stat, Table, Td } from "@/components/ui";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, fcfa, todayISO } from "@/lib/format";
import { ACCOUNTING, ACCOUNTING_VIEW } from "@/lib/types";
import { TIERS_KIND } from "@/lib/accounting";
import { AccountingNav } from "../nav";
import { sendDunning } from "../echeancier-actions";

export const metadata = { title: "Échéancier et relances" };
type Item = { third_party_id: string; code: string; name: string; kind: string; number: string; entry_date: string; label: string; amount: number; due_date: string; days_late: number };
const BUCKETS: [string, (d: number) => boolean][] = [["Plus de 90 j", (d) => d > 90], ["61 à 90 j", (d) => d > 60 && d <= 90], ["31 à 60 j", (d) => d > 30 && d <= 60], ["1 à 30 j", (d) => d > 0 && d <= 30], ["À échoir", (d) => d <= 0]];
const LEVEL: Record<number, string> = { 1: "Rappel", 2: "Relance", 3: "Mise en demeure" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(ACCOUNTING_VIEW);
  const sp = await searchParams;
  const side = sp.cote === "fournisseurs" ? "fournisseurs" : "clients";
  const today = todayISO();
  const supabase = await createClient();
  const [{ data }, { data: soldes }, { data: letters }] = await Promise.all([
    supabase.rpc("tiers_due_items", { p_side: side, p_date: today }),
    supabase.rpc("tiers_solde_at", { p_date: today }),
    supabase.from("dunning_letters").select("id, third_party_id, level, sent_on").order("sent_on", { ascending: false }).order("created_at", { ascending: false }).limit(2000),
  ]);
  const items = (data ?? []) as Item[];
  const solde = new Map(((soldes ?? []) as { third_party_id: string; solde: number }[]).map((s) => [s.third_party_id, Number(s.solde)]));
  const lastLetter = new Map<string, { id: string; level: number; sent_on: string }>();
  for (const l of (letters ?? []) as { id: string; third_party_id: string; level: number; sent_on: string }[]) if (!lastLetter.has(l.third_party_id)) lastLetter.set(l.third_party_id, l);
  const byTiers = new Map<string, { code: string; name: string; kind: string; items: Item[] }>();
  for (const i of items) { const t = byTiers.get(i.third_party_id) ?? { code: i.code, name: i.name, kind: i.kind, items: [] }; t.items.push(i); byTiers.set(i.third_party_id, t); }
  // ce qui est réclamable est plafonné par le solde réel du tiers (règlements non encore lettrés)
  const sign = side === "clients" ? 1 : -1;
  const rows = [...byTiers.entries()].map(([id, t]) => {
    const cap = Math.max(0, sign * (solde.get(id) ?? 0));
    const late = t.items.filter((i) => i.days_late > 0).reduce((s, i) => s + Number(i.amount), 0);
    const total = t.items.reduce((s, i) => s + Number(i.amount), 0);
    const buckets = BUCKETS.map(([, f]) => t.items.filter((i) => f(i.days_late)).reduce((s, i) => s + Number(i.amount), 0));
    return { id, ...t, total: Math.min(total, cap), late: Math.min(late, cap), buckets, maxLate: Math.max(...t.items.map((i) => i.days_late)), letter: lastLetter.get(id) };
  }).filter((r) => r.total > 0).sort((a, b) => b.late - a.late || b.total - a.total);
  const tot = (k: "total" | "late") => rows.reduce((s, r) => s + r[k], 0);
  const weeks = side === "fournisseurs" ? [0, 1, 2, 3].map((w) => {
    const from = new Date(Date.parse(today) + w * 7 * 864e5).toISOString().slice(0, 10), to = new Date(Date.parse(today) + (w * 7 + 6) * 864e5).toISOString().slice(0, 10);
    return { from, to, amount: items.filter((i) => (w === 0 ? i.due_date <= to : i.due_date >= from && i.due_date <= to)).reduce((s, i) => s + Number(i.amount), 0) };
  }) : [];
  const edit = can(staff, ACCOUNTING);
  return (
    <>
      <PageHeader title="Échéancier et relances" subtitle="Pièces non lettrées des tiers classées par échéance (date de la pièce + délai de paiement du tiers) ; lettres de relance à trois niveaux pour les clients en retard" />
      <AccountingNav current="/comptabilite/echeancier" />
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      <div className="mb-4 flex gap-1" data-cote>
        {[["clients", "Clients (patients, organismes, État)"], ["fournisseurs", "Fournisseurs"]].map(([k, v]) => <Link key={k} href={`/comptabilite/echeancier?cote=${k}`} className={`rounded-full px-3 py-1 text-sm font-semibold ${k === side ? "bg-primary text-white" : "bg-primary-soft text-primary"}`}>{v}</Link>)}
      </div>
      <div className="mb-4 grid gap-4 sm:grid-cols-3" data-echeancier-stats>
        <Stat label={side === "clients" ? "Créances ouvertes" : "Dettes ouvertes"} value={fcfa(tot("total"))} hint={`${rows.length} tiers`} />
        <Stat label="Dont échu" value={fcfa(tot("late"))} />
        {side === "fournisseurs" ? <Stat label="À payer d'ici 7 jours (échu compris)" value={fcfa(weeks[0]?.amount ?? 0)} /> : <Stat label="Relances envoyées (30 j)" value={String(((letters ?? []) as { sent_on: string }[]).filter((l) => l.sent_on >= new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10)).length)} />}
      </div>
      {side === "fournisseurs" && (
        <div className="mb-4 flex flex-wrap gap-2 text-sm" data-semaines>{weeks.map((w, i) => <Badge key={i} tone={i === 0 ? "warn" : "info"}>{i === 0 ? "Échu et cette semaine" : `Semaine du ${dateFr(w.from)}`} : {fcfa(w.amount)}</Badge>)}</div>)}
      <Table head={["Tiers", "Type", ...BUCKETS.map(([l]) => l), "Total", side === "clients" ? "Dernière relance" : "", ""]} empty="Aucune pièce ouverte.">
        {rows.slice(0, 300).map((r) => (
          <tr key={r.id} data-echeance={r.name}>
            <Td><Link className="font-semibold text-primary" href={`/comptabilite/tiers/${r.id}`}>{r.code} — {r.name}</Link></Td>
            <Td className="text-xs">{TIERS_KIND[r.kind]}</Td>
            {r.buckets.map((v, i) => <Td key={i} className={`text-right tabular-nums ${v && i < 4 ? (i < 2 ? "text-danger" : "text-warn") : ""}`}>{v ? fcfa(v) : ""}</Td>)}
            <Td className="text-right font-semibold tabular-nums">{fcfa(r.total)}</Td>
            <Td className="text-sm">{r.letter ? <Link className="underline" href={`/comptabilite/echeancier/lettre/${r.letter.id}`}>{LEVEL[r.letter.level]} du {dateFr(r.letter.sent_on)}</Link> : side === "clients" ? "—" : ""}</Td>
            <Td>{side === "clients" && edit && r.late > 0 && <form action={sendDunning.bind(null, r.id)}><Button variant="secondary">{r.letter?.level === 3 ? "Nouvelle mise en demeure" : LEVEL[Math.min(3, (r.letter?.level ?? 0) + 1)]}</Button></form>}</Td>
          </tr>))}
      </Table>
      <p className="mt-3 text-xs text-muted">Les montants sont plafonnés au solde du tiers : un règlement pas encore lettré réduit ce qui est réclamé. Lettrez les comptes pour un échéancier exact.</p>
    </>
  );
}
