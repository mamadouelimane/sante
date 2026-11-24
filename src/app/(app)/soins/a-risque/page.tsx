import Link from "next/link";
import { Badge, Notice, PageHeader, Stat } from "@/components/ui";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { SIGNAL_LABEL, riskWorklist } from "@/lib/risk-worklist";
import { ackRisk } from "./actions";

export const metadata = { title: "Patients à risque" };
export const dynamic = "force-dynamic";
const TONE = ["neutral", "warn", "warn", "danger"] as const;

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requireRole(["admin", "medecin", "infirmier", "direction"]);
  const sp = await searchParams;
  const supabase = await createClient();
  const [rows, { data: wards }] = await Promise.all([riskWorklist(supabase, sp.unite || null), supabase.from("wards").select("id, name").eq("active", true).order("name")]);
  const back = `/soins/a-risque${sp.unite ? `?unite=${sp.unite}` : ""}`;
  const urgent = rows.filter((r) => r.flags.some((f) => f.level >= 3)).length;
  return (
    <>
      <PageHeader title="Patients à risque" subtitle="Liste de travail par service : signaux de détérioration et points en suspens, du plus grave au moins grave"
        actions={<Link href="/soins" className="text-sm text-primary">← Soins infirmiers</Link>} />
      {sp.ok && <Notice tone="ok">Signal pris en charge : il disparaît de la liste pendant 12 heures, sauf aggravation.</Notice>}
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <Stat label="Patients avec au moins un signal" value={rows.length} />
        <Stat label="Avis médical urgent (NEWS2 élevé)" value={urgent} />
        <Stat label="Signaux à traiter" value={rows.reduce((s, r) => s + r.flags.length, 0)} />
      </div>
      <div className="mb-4 flex flex-wrap gap-2 text-sm">
        <Link href="/soins/a-risque" className={`rounded-full border px-3 py-1 ${!sp.unite ? "border-ink font-semibold" : "border-line"}`}>Tous les services</Link>
        {(wards ?? []).map((w) => <Link key={w.id} href={`/soins/a-risque?unite=${w.id}`} className={`rounded-full border px-3 py-1 ${sp.unite === w.id ? "border-ink font-semibold" : "border-line"}`}>{w.name}</Link>)}
      </div>
      {rows.length === 0 && <p className="rounded-xl border border-line bg-surface p-6 text-center text-muted" data-vide>Aucun signal en attente : tous les patients hospitalisés sont à jour.</p>}
      <ol className="flex flex-col gap-3">
        {rows.map((r) => (
          <li key={r.admissionId} className="rounded-xl border border-line bg-surface p-4" data-risk={r.file}>
            <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
              <div><Link className="font-semibold text-primary" href={`/admissions/${r.admissionId}`}>{r.name}</Link> <span className="text-sm text-muted">{r.file} · {r.ward} · lit {r.bed} · J{r.day}</span></div>
              <Link className="text-sm text-primary" href={`/admissions/${r.admissionId}/soins`}>Feuille de soins</Link>
            </div>
            <ul className="flex flex-col gap-2">
              {r.flags.map((f) => (
                <li key={f.signal} className="flex flex-wrap items-center justify-between gap-2 text-sm" data-flag={f.signal}>
                  <span><Badge tone={TONE[Math.min(3, f.level)]}>{SIGNAL_LABEL[f.signal]}</Badge> {f.text}</span>
                  <form action={ackRisk.bind(null, r.admissionId, f.signal, f.level, back)} className="flex items-center gap-2">
                    <input name="note" placeholder="Action menée (facultatif)" maxLength={300} className="w-56 rounded-lg border border-line px-2 py-1 text-xs" />
                    <button className="rounded-lg border border-line px-2 py-1 text-xs font-semibold" data-ack>Pris en charge</button>
                  </form>
                </li>))}
            </ul>
          </li>))}
      </ol>
    </>
  );
}
