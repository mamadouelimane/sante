import { notFound } from "next/navigation";
import { createServiceClient } from "@/lib/supabase/server";
import { dateFr, fcfa } from "@/lib/format";

export const dynamic = "force-dynamic";
export const metadata = { title: "Espace employeur", robots: { index: false, follow: false } };

type D = {
  payer: string; clinic: string; clinic_phone: string | null; month: string; expires_at: string; ceiling: number | null;
  months: { month: string; invoices: number; beneficiaries: number; payer_amount: number; patient_amount: number }[];
  batches: { number: number; period: string | null; created_at: string; total: number; paid: number; status: string }[];
  consumption: { member_number: string | null; name: string; invoices: number; payer_amount: number; year_amount: number }[];
  beneficiaries: { member_number: string | null; name: string; rights_until: string | null; rate: number }[];
};
const BATCH: Record<string, string> = { preparee: "À transmettre", envoyee: "Transmis, en attente de règlement", payee: "Réglé", partielle: "Réglé en partie" };
const monthFr = (m: string) => new Date(m + "T00:00:00Z").toLocaleDateString("fr-FR", { month: "long", year: "numeric", timeZone: "UTC" });

/** Espace employeur (lien secret) : consommation de ses agents et bordereaux, sans donnée médicale. */
export default async function Page({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<Record<string, string>> }) {
  const { token } = await params;
  const sp = await searchParams;
  if (!/^[0-9a-f]{64}$/.test(token)) notFound();
  const month = /^\d{4}-\d{2}$/.test(sp.mois ?? "") ? `${sp.mois}-01` : null;
  const db = createServiceClient();
  const { data } = await db.rpc("payer_portal_data", { p_token: token, p_month: month });
  if (!data) return <main className="mx-auto max-w-xl p-8"><h1 className="mb-2 text-xl font-bold">Lien invalide ou expiré</h1><p className="text-sm text-muted">Demandez un nouveau lien à l’établissement de santé.</p></main>;
  const d = data as D;
  const due = d.batches.filter((b) => b.status !== "payee").reduce((s, b) => s + b.total - b.paid, 0);
  const cell = "border-b border-line px-3 py-2 text-left";
  return (
    <main className="mx-auto max-w-5xl p-6" data-employer>
      <header className="mb-6">
        <p className="text-sm text-muted">{d.clinic}{d.clinic_phone ? ` · ${d.clinic_phone}` : ""}</p>
        <h1 className="text-2xl font-bold">Espace employeur — {d.payer}</h1>
        <p className="text-xs text-muted">Accès valable jusqu’au {dateFr(d.expires_at)}. Ces données ne contiennent aucune information médicale.</p>
      </header>
      <section className="mb-6 grid gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-line p-4"><div className="text-2xl font-bold" data-due={due}>{fcfa(due)}</div><div className="text-sm text-muted">Restant à régler sur les bordereaux</div></div>
        <div className="rounded-xl border border-line p-4"><div className="text-2xl font-bold">{d.beneficiaries.length}</div><div className="text-sm text-muted">Ayants droit enregistrés</div></div>
        <div className="rounded-xl border border-line p-4"><div className="text-2xl font-bold">{fcfa(d.consumption.reduce((s, c) => s + Number(c.payer_amount), 0))}</div><div className="text-sm text-muted">Pris en charge en {monthFr(d.month)}</div></div>
      </section>
      <h2 className="mb-2 text-lg font-bold">Consommation par mois</h2>
      <table className="mb-6 w-full text-sm"><thead><tr><th className={cell}>Mois</th><th className={cell}>Factures</th><th className={cell}>Agents et ayants droit</th><th className={cell}>Part entreprise</th><th className={cell}>Part agents</th></tr></thead>
        <tbody>{d.months.map((m) => <tr key={m.month} data-month={m.month.slice(0, 7)}><td className={cell}><a className="text-primary" href={`?mois=${m.month.slice(0, 7)}`}>{monthFr(m.month)}</a></td><td className={cell}>{m.invoices}</td><td className={cell}>{m.beneficiaries}</td><td className={cell}>{fcfa(m.payer_amount)}</td><td className={cell}>{fcfa(m.patient_amount)}</td></tr>)}</tbody></table>
      <h2 className="mb-2 text-lg font-bold">Détail de {monthFr(d.month)}</h2>
      <table className="mb-6 w-full text-sm"><thead><tr><th className={cell}>Matricule</th><th className={cell}>Nom</th><th className={cell}>Passages</th><th className={cell}>Part entreprise du mois</th><th className={cell}>Cumul de l’année{d.ceiling ? ` (plafond ${fcfa(d.ceiling)})` : ""}</th></tr></thead>
        <tbody>{d.consumption.length === 0 ? <tr><td className={cell} colSpan={5}>Aucune prise en charge ce mois-ci.</td></tr> : d.consumption.map((c, i) => (
          <tr key={i} data-agent={c.member_number ?? c.name}><td className={cell}>{c.member_number ?? "—"}</td><td className={cell}>{c.name}</td><td className={cell}>{c.invoices}</td><td className={cell}>{fcfa(c.payer_amount)}</td>
            <td className={`${cell} ${d.ceiling && c.year_amount >= d.ceiling * 0.9 ? "font-semibold text-danger" : ""}`}>{fcfa(c.year_amount)}</td></tr>))}</tbody></table>
      <h2 className="mb-2 text-lg font-bold">Bordereaux</h2>
      <table className="mb-6 w-full text-sm"><thead><tr><th className={cell}>N°</th><th className={cell}>Période</th><th className={cell}>Montant</th><th className={cell}>Réglé</th><th className={cell}>État</th></tr></thead>
        <tbody>{d.batches.map((b) => <tr key={b.number} data-batch={b.number}><td className={cell}>{b.number}</td><td className={cell}>{b.period ? monthFr(b.period) : dateFr(b.created_at)}</td><td className={cell}>{fcfa(b.total)}</td><td className={cell}>{fcfa(b.paid)}</td><td className={cell}>{BATCH[b.status] ?? b.status}</td></tr>)}</tbody></table>
      <h2 className="mb-2 text-lg font-bold">Ayants droit</h2>
      <table className="w-full text-sm"><thead><tr><th className={cell}>Matricule</th><th className={cell}>Nom</th><th className={cell}>Taux</th><th className={cell}>Droits jusqu’au</th></tr></thead>
        <tbody>{d.beneficiaries.map((b, i) => <tr key={i}><td className={cell}>{b.member_number ?? "—"}</td><td className={cell}>{b.name}</td><td className={cell}>{b.rate} %</td><td className={`${cell} ${b.rights_until && b.rights_until < new Date().toISOString().slice(0, 10) ? "text-danger" : ""}`}>{b.rights_until ? dateFr(b.rights_until) : "—"}</td></tr>)}</tbody></table>
    </main>
  );
}
