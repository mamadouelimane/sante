import type { SupabaseClient } from "@supabase/supabase-js";

export type Period = { du: string; au: string };

export function period(sp: Record<string, string>): Period {
  const today = new Date().toISOString().slice(0, 10);
  const first = today.slice(0, 8) + "01";
  const ok = (s?: string) => (s && /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null);
  return { du: ok(sp.du) ?? first, au: ok(sp.au) ?? today };
}

type Row = { label: string; count: number; amount: number };
function group<T>(list: T[], key: (t: T) => string, amount: (t: T) => number, qty: (t: T) => number = () => 1): Row[] {
  const m = new Map<string, Row>();
  for (const t of list) {
    const k = key(t);
    const r = m.get(k) ?? { label: k, count: 0, amount: 0 };
    r.count += qty(t);
    r.amount += amount(t);
    m.set(k, r);
  }
  return [...m.values()].sort((a, b) => b.amount - a.amount || b.count - a.count);
}

export async function buildReports(supabase: SupabaseClient, p: Period) {
  const from = `${p.du}T00:00:00Z`, to = `${p.au}T23:59:59Z`;
  const [items, pays, invs, visits, labs] = await Promise.all([
    supabase.from("invoice_items").select("kind, label, quantity, unit_price, invoice:invoices!inner(issued_at, status)")
      .gte("invoice.issued_at", from).lte("invoice.issued_at", to).neq("invoice.status", "annulee").limit(20000),
    supabase.from("payments").select("amount, method").gte("paid_at", from).lte("paid_at", to).limit(20000),
    supabase.from("invoices").select("total, paid, status").gte("issued_at", from).lte("issued_at", to).limit(20000),
    supabase.from("opd_visits").select("status, visit_date, doctor:profiles(full_name)").gte("visit_date", p.du).lte("visit_date", p.au).neq("status", "annulee").limit(20000),
    supabase.from("lab_order_items").select("test_name, price, order:lab_orders!inner(created_at, status)")
      .gte("order.created_at", from).lte("order.created_at", to).neq("order.status", "annulee").limit(20000),
  ]);
  type It = { kind: string; label: string; quantity: number; unit_price: number };
  const it = (items.data ?? []) as unknown as It[];
  const inv = (invs.data ?? []) as { total: number; paid: number; status: string }[];
  const live = inv.filter((i) => i.status !== "annulee");
  const v = (visits.data ?? []) as unknown as { status: string; visit_date: string; doctor: { full_name: string } | null }[];
  const l = (labs.data ?? []) as unknown as { test_name: string; price: number }[];

  return {
    totals: {
      invoiced: live.reduce((s, i) => s + i.total, 0),
      collected: ((pays.data ?? []) as { amount: number }[]).reduce((s, x) => s + x.amount, 0),
      outstanding: live.reduce((s, i) => s + (i.total - i.paid), 0),
      invoices: live.length,
      cancelled: inv.length - live.length,
      visits: v.length,
      labTests: l.length,
    },
    byMethod: group((pays.data ?? []) as { amount: number; method: string }[], (x) => x.method, (x) => x.amount),
    services: group(it.filter((x) => x.kind === "service" || x.kind === "autre"), (x) => x.label, (x) => x.quantity * x.unit_price, (x) => x.quantity),
    packages: group(it.filter((x) => x.kind === "forfait"), (x) => x.label, (x) => x.quantity * x.unit_price, (x) => x.quantity),
    consultations: group(it.filter((x) => x.kind === "consultation"), (x) => x.label, (x) => x.quantity * x.unit_price, (x) => x.quantity),
    opdByDoctor: group(v, (x) => x.doctor?.full_name ?? "Non attribué", () => 0),
    opdByDay: group(v, (x) => x.visit_date, () => 0).sort((a, b) => a.label.localeCompare(b.label)),
    lab: group(l, (x) => x.test_name, (x) => x.price),
  };
}
