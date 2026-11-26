import Link from "next/link";
import { redirect } from "next/navigation";
import { getStaff, getWorkspaceContext } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import type { WorkspaceKey } from "@/lib/workspaces";
import { loadQueue, type Panel, type Stat, type Tone } from "./queues";
import { RememberWorkspace } from "./remember";
import { WidgetGrid } from "./widget-grid";

const TONE: Record<Tone, string> = { danger: "bg-danger-soft text-danger", warn: "bg-warn-soft text-warn", ok: "bg-ok-soft text-ok", info: "bg-info-soft text-info", neutral: "bg-bg text-muted" };
const VAL: Record<Tone, string> = { danger: "text-danger", warn: "text-warn", ok: "text-ok", info: "text-info", neutral: "text-ink" };

/** File d'accueil d'un espace (aussi servie telle quelle par /espace pour l'espace actif). */
export async function WorkspaceHome({ wsKey }: { wsKey?: string }) {
  const staff = await getStaff();
  const { list, style, active } = await getWorkspaceContext(staff);
  const ws = wsKey ? list.find((w) => w.key === wsKey) : active;
  if (!ws) redirect(active ? `/espace/${active.key}` : "/");
  const supabase = await createClient();
  const q = await loadQueue(supabase, staff, ws.key as WorkspaceKey);
  const firstName = staff.full_name.replace(/^(Dr|Pr|Mme|M\.|Mlle)\s+/i, "").split(" ")[0];
  const hello = new Date().getUTCHours() < 12 ? "Bonjour" : new Date().getUTCHours() < 18 ? "Bon après-midi" : "Bonsoir";

  const StatCard = ({ s, big }: { s: Stat; big?: boolean }) => {
    const inner = <><div className={`font-[family-name:var(--font-display)] ${big ? "text-3xl" : "text-2xl"} font-bold tabular-nums ${VAL[s.tone ?? "neutral"]}`}>{s.value}</div><div className="text-sm text-muted">{s.label}</div></>;
    return s.href ? <Link href={s.href} className="block rounded-2xl border border-line bg-surface p-4 hover:border-primary" data-stat={s.label}>{inner}</Link> : <div className="rounded-2xl border border-line bg-surface p-4" data-stat={s.label}>{inner}</div>;
  };
  const PanelList = ({ p, dense }: { p: Panel; dense?: boolean }) => (
    <section className="rounded-2xl border border-line bg-surface" data-panel={p.key}>
      <header className="flex items-center justify-between border-b border-line px-4 py-3"><h2 className="text-[15px] font-semibold">{p.title} <span className="text-sm font-normal text-muted">({p.rows.length})</span></h2>{p.href && <Link href={p.href} className="text-sm text-primary">Tout voir</Link>}</header>
      {p.rows.length === 0 ? <p className="px-4 py-6 text-sm text-muted">{p.empty}</p> : (
        <ul className="divide-y divide-line">{p.rows.map((r, i) => (
          <li key={i}><Link href={r.href} className={`flex items-center gap-3 px-4 ${dense ? "py-2" : "py-3"} hover:bg-bg`} data-row>
            <span className="min-w-0 flex-1"><span className="block truncate font-medium">{r.primary}</span>{r.secondary && <span className="block truncate text-sm text-muted">{r.secondary}</span>}</span>
            {r.badge && <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold ${TONE[r.tone ?? "neutral"]}`}>{r.badge}</span>}
            {r.meta && <span className="shrink-0 text-sm tabular-nums text-muted">{r.meta}</span>}
          </Link></li>))}</ul>)}
    </section>
  );
  const Actions = () => <div className="flex flex-wrap gap-2">{q.actions.map((a, i) => <Link key={a.href} href={a.href} className={`rounded-xl px-4 py-2.5 text-sm font-semibold ${i === 0 ? "bg-primary text-white hover:bg-primary-strong" : "border border-line-strong bg-surface hover:bg-bg"}`} data-action>{a.label}</Link>)}</div>;

  return (
    <div data-workspace={ws.key} data-style={style}>
      <RememberWorkspace k={ws.key} />
      {style === "epic" ? (
        <>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3"><h1 className="text-lg font-bold">{ws.label} — liste de travail</h1><Actions /></div>
          <div className="mb-4 flex flex-wrap gap-x-6 gap-y-1 rounded-lg border border-line bg-surface px-4 py-2 text-sm">{q.stats.map((s) => <span key={s.label} data-stat={s.label}><b className={`tabular-nums ${VAL[s.tone ?? "neutral"]}`}>{s.value}</b> <span className="text-muted">{s.label}</span></span>)}</div>
          <div className="flex flex-col gap-4">{q.panels.map((p) => (
            <section key={p.key} className="overflow-hidden rounded-lg border border-line bg-surface" data-panel={p.key}>
              <header className="flex items-center justify-between bg-bg px-3 py-2 text-sm font-semibold"><span>{p.title} ({p.rows.length})</span>{p.href && <Link href={p.href} className="font-normal text-primary">Ouvrir</Link>}</header>
              {p.rows.length === 0 ? <p className="px-3 py-4 text-sm text-muted">{p.empty}</p> : (
                <table className="w-full text-sm"><thead><tr className="border-b border-line text-left text-xs text-muted"><th className="px-3 py-1.5">Patient / élément</th><th className="px-3 py-1.5">Détail</th><th className="px-3 py-1.5">Statut</th><th className="px-3 py-1.5 text-right">Heure / délai</th></tr></thead>
                  <tbody>{p.rows.map((r, i) => <tr key={i} className="border-b border-line last:border-0 hover:bg-primary-soft" data-row><td className="px-3 py-1.5 font-medium"><Link href={r.href} className="hover:underline">{r.primary}</Link></td><td className="px-3 py-1.5 text-muted">{r.secondary}</td><td className="px-3 py-1.5">{r.badge && <span className={`rounded px-1.5 py-0.5 text-xs font-semibold ${TONE[r.tone ?? "neutral"]}`}>{r.badge}</span>}</td><td className="px-3 py-1.5 text-right tabular-nums text-muted">{r.meta}</td></tr>)}</tbody></table>)}
            </section>))}</div>
        </>
      ) : style === "expanse" ? (
        <>
          <div className="mb-5 flex flex-wrap items-end justify-between gap-3"><div><p className="text-sm text-muted">{hello}, {firstName}</p><h1 className="font-[family-name:var(--font-display)] text-2xl font-bold">{ws.label}</h1></div><Actions /></div>
          <WidgetGrid ws={ws.key} widgets={[
            { key: "indicateurs", title: "Indicateurs", wide: true, node: <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{q.stats.map((s) => <StatCard key={s.label} s={s} big />)}</div> },
            ...q.panels.map((p) => ({ key: p.key, title: p.title, node: <PanelList p={p} /> })),
          ]} />
        </>
      ) : (
        <>
          <div className="mb-5 flex flex-wrap items-end justify-between gap-3"><div><p className="text-sm text-muted">{hello}, {firstName} · {new Date().toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", timeZone: "Africa/Dakar" })}</p><h1 className="font-[family-name:var(--font-display)] text-2xl font-bold">Ma file — {ws.label}</h1></div><Actions /></div>
          <div className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{q.stats.map((s) => <StatCard key={s.label} s={s} />)}</div>
          <div className={`grid gap-6 ${q.panels.length > 1 ? "lg:grid-cols-2" : ""}`}>{q.panels.map((p) => <PanelList key={p.key} p={p} />)}</div>
        </>
      )}
    </div>
  );
}
