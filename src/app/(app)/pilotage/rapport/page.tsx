import { Button, Card, Field, Notice, Textarea } from "@/components/ui";
import { PrintButton } from "@/components/print-button";
import { PrintHeader } from "@/components/print-header";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateTimeFr } from "@/lib/format";
import { SECTIONS, alerts, fmt, monthTitle, prevMonth, type Report } from "@/lib/management";
import { signReport } from "../actions";

export const metadata = { title: "Rapport mensuel d'activité" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "direction"]);
  const sp = await searchParams;
  const now = new Date().toISOString().slice(0, 7);
  const month = /^\d{4}-\d{2}$/.test(sp.mois ?? "") ? sp.mois! : prevMonth(now);
  const supabase = await createClient();
  const [{ data: signed }, { data: archive }] = await Promise.all([
    supabase.from("monthly_reports").select("data, comment, signed_at, signer:profiles!monthly_reports_signed_by_fkey(full_name)").eq("month", `${month}-01`).maybeSingle(),
    supabase.from("monthly_reports").select("month, signed_at").order("month", { ascending: false }).limit(24),
  ]);
  const live = signed ? null : (await supabase.rpc("management_report", { p_month: `${month}-01` })).data;
  const R = (signed?.data ?? live) as Report;
  const P = (await supabase.from("monthly_reports").select("data").eq("month", `${prevMonth(month)}-01`).maybeSingle()).data?.data as Report | undefined
    ?? ((await supabase.rpc("management_report", { p_month: `${prevMonth(month)}-01` })).data as Report);
  const al = alerts(R);
  const done = month < now;
  return (
    <div className="mx-auto max-w-4xl">
      <div className="no-print mb-4 flex flex-wrap items-center justify-between gap-3">
        <form className="flex items-end gap-2">
          <label className="flex flex-col gap-1 text-sm font-medium">Mois<input type="month" name="mois" defaultValue={month} className="rounded-lg border border-line px-3 py-2" /></label>
          <button className="rounded-lg border border-line px-4 py-2 text-sm font-semibold">Afficher</button>
        </form>
        <PrintButton />
      </div>
      {sp.ok && <Notice tone="ok">Rapport signé : les chiffres du mois sont figés et archivés.</Notice>}
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      <article className="print-area rounded-xl border border-line bg-white p-8 text-sm" data-report>
        <PrintHeader clinic={staff.clinic} title="RAPPORT MENSUEL D'ACTIVITÉ" right={<div className="text-right text-xs"><b>{monthTitle(month)}</b><br />{signed ? "Version signée" : done ? "Projet non signé" : "Mois en cours (provisoire)"}</div>} />
        <h3 className="mb-2 mt-2 font-bold uppercase text-primary-strong">Faits marquants</h3>
        {al.length === 0 ? <p className="mb-4">Aucun point d&apos;attention particulier.</p> : <ul className="mb-4 list-disc pl-5">{al.map((a) => <li key={a.text}>{a.text}</li>)}</ul>}
        {signed?.comment && <p className="mb-4 whitespace-pre-wrap rounded-lg bg-bg p-3"><b>Commentaire de la direction : </b>{signed.comment}</p>}
        {SECTIONS.map((s) => (
          <section key={s.key} className="mb-4 break-inside-avoid">
            <h3 className="mb-1 font-bold uppercase text-primary-strong">{s.title}</h3>
            <table className="w-full">
              <thead><tr className="border-b border-ink text-left text-xs text-muted"><th className="py-1">Indicateur</th><th className="py-1 text-right">{monthTitle(month)}</th><th className="py-1 text-right">Mois précédent</th></tr></thead>
              <tbody>{s.rows.map(([k, label, f]) => (
                <tr key={k} className="border-b border-line/50"><td className="py-1">{label}</td><td className="py-1 text-right font-semibold tabular-nums">{fmt(R[s.key][k] as number | null, f)}</td>
                  <td className="py-1 text-right tabular-nums text-muted">{fmt(P?.[s.key]?.[k] as number | null, f)}</td></tr>))}</tbody>
            </table>
          </section>))}
        <p className="mt-8 text-right">{signed ? <>Signé par <b>{(signed.signer as unknown as { full_name: string } | null)?.full_name}</b> le {dateTimeFr(signed.signed_at)}</> : <i>Document non signé</i>}</p>
      </article>
      {done && (
        <Card className="no-print mt-6" title={signed ? "Signer à nouveau (remplace la version archivée)" : "Signer le rapport"}>
          <form action={signReport.bind(null, month)} className="grid gap-3">
            <Field label="Commentaire de la direction"><Textarea name="comment" rows={3} defaultValue={signed?.comment ?? ""} placeholder="Analyse, difficultés, mesures prises" /></Field>
            <Button data-sign>Signer et archiver</Button>
          </form>
        </Card>)}
      {(archive ?? []).length > 0 && (
        <Card className="no-print mt-6" title="Rapports archivés">
          <ul className="flex flex-wrap gap-2 text-sm">{(archive ?? []).map((a) => <li key={a.month}><a className="rounded-full border border-line px-3 py-1 hover:border-primary" href={`/pilotage/rapport?mois=${a.month.slice(0, 7)}`}>{monthTitle(a.month)}</a></li>)}</ul>
        </Card>)}
    </div>
  );
}
