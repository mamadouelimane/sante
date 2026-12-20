import Link from "next/link";
import { Badge, Card, LinkButton, Notice, PageHeader, Stat } from "@/components/ui";
import { SamuLiveTracking } from "@/components/samu-live-tracking";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { AMB_KIND, AMB_STATUS, CALL_STATUS, OPEN, PRIORITY, minutes, osm } from "@/lib/samu";

export const metadata = { title: "Régulation SAMU" };
export const dynamic = "force-dynamic";
const ORDER: Record<string, number> = { P0: 0, P1: 1, P2: 2, P3: 3 };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requireRole(["admin", "medecin", "infirmier", "accueil", "direction"]);
  const sp = await searchParams;
  const supabase = await createClient();
  const today = new Date().toISOString().slice(0, 10), from = new Date(Date.now() - 30 * 86_400_000).toISOString().slice(0, 10);
  const [{ data: calls }, { data: ambs }, { data: st }, { data: done }] = await Promise.all([
    supabase.from("emergency_calls").select("id, number, received_at, address, complaint, priority, status, victims, patient_name, age_years, dispatched_at, amb:ambulances(call_sign)").in("status", OPEN).order("received_at"),
    supabase.from("ambulances").select("id, call_sign, kind, crew, status, lat, lng, position_at").eq("active", true).order("call_sign"),
    supabase.rpc("samu_stats", { p_from: from, p_to: today }),
    supabase.from("emergency_calls").select("id, number, received_at, complaint, priority, status, outcome").not("status", "in", `(${OPEN.join(",")})`).order("received_at", { ascending: false }).limit(10),
  ]);
  type C = { id: string; number: number; received_at: string; address: string; complaint: string; priority: string | null; status: string; victims: number; patient_name: string | null; age_years: number | null; dispatched_at: string | null; amb: { call_sign: string } | null };
  const list = ((calls ?? []) as unknown as C[]).sort((a, b) => (a.status === "recu" ? -1 : 0) - (b.status === "recu" ? -1 : 0) || (ORDER[a.priority ?? "P0"] - ORDER[b.priority ?? "P0"]) || a.received_at.localeCompare(b.received_at));
  const s = (st ?? {}) as Record<string, number | null>;
  const free = (ambs ?? []).filter((a) => a.status === "disponible").length;
  return (
    <>
      <PageHeader title="Régulation des urgences (SAMU)" subtitle="Appels en cours par priorité, flotte d'ambulances et délais d'intervention"
        actions={<><LinkButton href="/samu/appel/nouveau">Nouvel appel</LinkButton><LinkButton variant="secondary" href="/samu/ambulances">Ambulances</LinkButton>
          <LinkButton variant="secondary" href="/samu/escalades?equipe=samu">Historique des escalades</LinkButton></>} />
      {sp.ok && <Notice tone="ok">Enregistré.</Notice>}
      <div className="mb-6 grid gap-4 sm:grid-cols-4" data-stats>
        <Stat label="Appels en cours" value={list.length} hint={`${list.filter((c) => c.status === "recu").length} à réguler`} />
        <Stat label="Ambulances disponibles" value={`${free} / ${(ambs ?? []).length}`} />
        <Stat label="Délai moyen de départ (30 j)" value={s.depart_min !== null && s.depart_min !== undefined ? `${s.depart_min} min` : "—"} hint={`régulation ${s.regulation_min ?? "—"} min`} />
        <Stat label="Délai moyen d'arrivée sur place" value={s.sur_place_min !== null && s.sur_place_min !== undefined ? `${s.sur_place_min} min` : "—"} hint={`${s.appels ?? 0} appels, ${s.p0p1 ?? 0} P0/P1, ${s.conseils ?? 0} conseils`} />
      </div>
      <Card title="Suivi des interventions" className="mb-6"><SamuLiveTracking /></Card>
      <div className="grid gap-6 lg:grid-cols-3">
        <section className="lg:col-span-2" data-appels>
          <h2 className="mb-3 font-semibold">Appels en cours</h2>
          {list.length === 0 && <p className="text-sm text-muted">Aucun appel en cours.</p>}
          <ul className="flex flex-col gap-2">
            {list.map((c) => {
              const pr = c.priority ? PRIORITY[c.priority] : null;
              const late = c.status === "recu" && minutes(c.received_at) >= 3;
              return (
                <li key={c.id}>
                  <Link href={`/samu/appel/${c.id}`} data-appel={c.number} className={`flex items-start gap-3 rounded-xl border bg-surface p-3 ${c.priority === "P0" || late ? "border-danger" : "border-line"}`}>
                    <span className="w-12 shrink-0 text-center">{pr ? <Badge tone={pr.tone}>{pr.label}</Badge> : <Badge tone="danger">?</Badge>}<span className="mt-1 block text-xs text-muted">n° {c.number}</span></span>
                    <span className="min-w-0 flex-1"><b className="block">{c.complaint}</b><span className="block truncate text-sm text-muted">{c.address}{c.patient_name ? ` · ${c.patient_name}` : ""}{c.age_years !== null ? `, ${c.age_years} ans` : ""}{c.victims > 1 ? ` · ${c.victims} victimes` : ""}</span></span>
                    <span className="shrink-0 text-right text-sm"><Badge tone={CALL_STATUS[c.status].tone}>{CALL_STATUS[c.status].label}</Badge><span className={`mt-1 block text-xs ${late ? "font-semibold text-danger" : "text-muted"}`}>depuis {minutes(c.received_at)} min{c.amb ? ` · ${c.amb.call_sign}` : ""}</span></span>
                  </Link>
                </li>
              );
            })}
          </ul>
          {(done ?? []).length > 0 && (
            <details className="mt-6"><summary className="cursor-pointer text-sm text-muted">Derniers appels terminés</summary>
              <ul className="mt-2 divide-y divide-line text-sm">{(done ?? []).map((c) => <li key={c.id} className="flex justify-between gap-2 py-2"><Link href={`/samu/appel/${c.id}`} className="text-primary underline">n° {c.number} · {c.complaint}</Link><span className="text-muted">{CALL_STATUS[c.status].label}</span></li>)}</ul>
            </details>
          )}
        </section>
        <section data-flotte>
          <h2 className="mb-3 font-semibold">Flotte</h2>
          {(ambs ?? []).length === 0 && <p className="text-sm text-muted">Aucune ambulance. <Link href="/samu/ambulances" className="text-primary">Ajouter</Link></p>}
          <ul className="flex flex-col gap-2">
            {(ambs ?? []).map((a) => (
              <li key={a.id} data-ambulance={a.call_sign} className="rounded-xl border border-line bg-surface p-3 text-sm">
                <div className="flex items-center justify-between gap-2"><b>{a.call_sign}</b><Badge tone={AMB_STATUS[a.status].tone}>{AMB_STATUS[a.status].label}</Badge></div>
                <div className="text-xs text-muted">{AMB_KIND[a.kind]}{a.crew ? ` · ${a.crew}` : ""}</div>
                {a.lat !== null && a.lng !== null && <a href={osm(Number(a.lat), Number(a.lng))} target="_blank" rel="noopener noreferrer" className="text-xs text-primary underline">Position il y a {minutes(a.position_at!)} min (carte)</a>}
              </li>
            ))}
          </ul>
        </section>
      </div>
    </>
  );
}
