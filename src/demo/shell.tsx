"use client";
import { TourCard } from "./screens/deep9";
import Link from "next/link";
import dynamic from "next/dynamic";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { CORE, DOMAINS, MODULES, modById, domainOf } from "./modules";
import { ROLES, useDemo } from "./store";
import { Badge, Toasts, cx } from "./ui";

// chargé à la demande pour éviter une dépendance circulaire avec les écrans
const ModuleEditions = dynamic(() => import("./screens/editions-docs").then((m) => m.ModuleEditions), { ssr: false });

export function Shell({ children }: { children: ReactNode }) {
  const path = usePathname();
  const router = useRouter();
  const { role, setRole, online, setOnline, reset, messages, patients, labs, stock, claims, er } = useDemo();
  const [bell, setBell] = useState(false);
  const notifs = [...labs.filter((l) => l.critical).map((l) => ({ t: `Valeur critique : ${l.critical}`, href: "/demo/laboratoire", tone: "danger" })), ...er.filter((e) => e.status === "Attente" && e.triage <= 2).map((e) => ({ t: `Urgence niveau ${e.triage} en attente : ${e.complaint}`, href: "/demo/urgences", tone: "danger" })), ...stock.filter((d) => d.stock <= d.min).map((d) => ({ t: `Stock bas : ${d.name}`, href: "/demo/stocks", tone: "warn" })), ...claims.filter((c) => c.status === "Rejetée").slice(0, 3).map((c) => ({ t: `Remboursement rejeté (${c.payer}) : ${c.reason}`, href: "/demo/tiers-payant", tone: "warn" }))];
  const [palette, setPalette] = useState(false);
  const [q, setQ] = useState("");
  const pres = useMemo(() => { const n = q.trim().toLowerCase(); return n.length < 2 ? [] : patients.filter((p) => `${p.firstName} ${p.lastName} ${p.ipp} ${p.phone}`.toLowerCase().includes(n)).slice(0, 5); }, [q, patients]);
  const [menu, setMenu] = useState(false);
  const current = path.split("/")[2] ?? "";
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const currentDomain = modById(current)?.domain;
  const pending = messages.filter((m) => m.status === "En attente").length;

  useEffect(() => {
    const k = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setPalette(true); } if (e.key === "Escape") setPalette(false); };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, []);
  const results = useMemo(() => { const n = q.toLowerCase(); return MODULES.filter((m) => !n || m.name.toLowerCase().includes(n) || m.pitch.toLowerCase().includes(n)).slice(0, 9); }, [q]);

  const nav = (
    <nav className="flex flex-col gap-0.5 pb-6">
      <Link href="/demo" className={cx("mb-2 flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold", current === "" ? "bg-white/15 text-white" : "text-white/80 hover:bg-white/10")} onClick={() => setMenu(false)}>★ Visite guidée</Link>
      {DOMAINS.map((d) => {
        const mods = MODULES.filter((m) => m.domain === d.id);
        const isOpen = open[d.id] ?? (d.id === currentDomain || d.id === "pilotage" || d.id === "patient");
        return (
          <div key={d.id}>
            <button onClick={() => setOpen({ ...open, [d.id]: !isOpen })} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-[11px] font-bold uppercase tracking-wider text-white/55 hover:text-white/90">
              <span className="w-4 text-center text-sm normal-case">{d.icon}</span><span className="flex-1">{d.name}</span><span className="text-white/40">{mods.length}</span><span className="text-white/40">{isOpen ? "–" : "+"}</span>
            </button>
            {isOpen && mods.map((m) => (
              <Link key={m.id} href={`/demo/${m.id}`} onClick={() => setMenu(false)} className={cx("ml-5 flex items-center gap-2 rounded-lg px-3 py-1.5 text-[13px]", current === m.id ? "bg-white/15 font-semibold text-white" : "text-white/75 hover:bg-white/10 hover:text-white")}>
                <span className="flex-1 truncate">{m.name}</span>{m.phase > 1 && <span className="text-[10px] text-white/40">P{m.phase}</span>}
              </Link>
            ))}
          </div>
        );
      })}
    </nav>
  );

  return (
    <div className="flex min-h-screen bg-bg">
      <aside className="sticky top-0 hidden h-screen w-72 shrink-0 flex-col bg-[#0a3f33] px-3 pt-4 text-white lg:flex">
        <Link href="/demo" className="mb-4 flex items-center gap-3 px-3">
          <span className="grid h-10 w-10 place-items-center rounded-xl bg-white text-lg font-black text-primary">G</span>
          <span><span className="block text-base font-bold leading-tight">Gravity Santé</span><span className="block text-[11px] text-white/60">Système d&apos;information hospitalier</span></span>
        </Link>
        <div className="flex-1 overflow-y-auto pr-1 [scrollbar-width:thin]">{nav}</div>
        <div className="border-t border-white/10 px-3 py-3 text-[11px] text-white/50">{CORE.length} modules hospitaliers + 3 nationaux · données fictives</div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex flex-wrap items-center gap-2 border-b border-line bg-surface/95 px-4 py-2.5 backdrop-blur lg:px-6">
          <button className="rounded-lg border border-line px-2.5 py-1.5 text-sm lg:hidden" onClick={() => setMenu(true)}>☰ Menu</button>
          <div className="mr-auto min-w-0">
            <div className="truncate text-sm font-bold text-ink">Centre hospitalier de démonstration — Dakar</div>
            <div className="truncate text-xs text-muted">{ROLES.find((r) => r.id === role)?.who}</div>
          </div>
          <button onClick={() => setPalette(true)} className="hidden items-center gap-2 rounded-lg border border-line bg-bg px-3 py-1.5 text-sm text-muted hover:text-ink md:flex">⌕ Rechercher un module ou un patient <kbd className="rounded border border-line bg-surface px-1.5 text-[10px]">Ctrl K</kbd></button>
          <div className="relative">
            <button onClick={() => setBell(!bell)} className="relative rounded-lg border border-line px-2.5 py-1.5 text-sm" aria-label="Alertes">🔔{notifs.length > 0 && <span className="absolute -right-1.5 -top-1.5 grid h-5 min-w-5 place-items-center rounded-full bg-danger px-1 text-[10px] font-bold text-white">{notifs.length}</span>}</button>
            {bell && <div className="absolute right-0 top-11 z-50 w-96 overflow-hidden rounded-2xl border border-line bg-surface shadow-2xl"><div className="border-b border-line px-4 py-2.5 text-sm font-bold">Alertes à traiter ({notifs.length})</div><ul className="max-h-96 overflow-y-auto">{notifs.map((n, i) => <li key={i}><Link href={n.href} onClick={() => setBell(false)} className="flex gap-2 px-4 py-2.5 text-sm hover:bg-bg"><span className={n.tone === "danger" ? "text-danger" : "text-warn"}>●</span><span>{n.t}</span></Link></li>)}</ul></div>}
          </div>
          <select value={role} onChange={(e) => setRole(e.target.value as typeof role)} className="rounded-lg border border-line bg-surface px-2.5 py-1.5 text-sm font-semibold" aria-label="Rôle">
            {ROLES.map((r) => <option key={r.id} value={r.id}>Vue : {r.label}</option>)}
          </select>
          <button onClick={() => setOnline(!online)} className={cx("flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-sm font-semibold", online ? "border-ok/30 bg-ok-soft text-ok" : "border-warn/40 bg-warn-soft text-warn")} title="Simuler une coupure d'Internet">
            <span className={cx("h-2 w-2 rounded-full", online ? "bg-ok" : "animate-pulse bg-warn")} />{online ? "En ligne" : `Hors ligne${pending ? ` · ${pending} en attente` : ""}`}
          </button>
          <button onClick={reset} className="rounded-lg px-2.5 py-1.5 text-sm text-muted hover:bg-bg hover:text-ink" title="Remettre la démonstration à zéro">↺</button>
        </header>
        {!online && <div className="bg-warn-soft px-6 py-2 text-sm text-warn"><b>Mode hors ligne.</b> Le service continue normalement : les envois vers le DPI, DHIS2 et les payeurs sont mis en file d&apos;attente et partiront au retour de la connexion.</div>}
        <main className="mx-auto w-full max-w-[1400px] flex-1 px-4 py-6 lg:px-8">{children}</main>
        <footer className="border-t border-line px-6 py-3 text-center text-[11px] text-muted">Démonstration Gravity Santé — toutes les données sont fictives. Aucun patient réel.</footer>
      </div>

      {menu && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 bg-ink/40" onClick={() => setMenu(false)} />
          <aside className="absolute inset-y-0 left-0 w-80 overflow-y-auto bg-[#0a3f33] px-3 pt-4 text-white">{nav}</aside>
        </div>
      )}
      {palette && (
        <div className="fixed inset-0 z-[70] flex items-start justify-center p-4 pt-[12vh]" onClick={() => setPalette(false)}>
          <div className="absolute inset-0 bg-ink/30" />
          <div className="relative w-full max-w-xl overflow-hidden rounded-2xl bg-surface shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && results[0]) { router.push(`/demo/${results[0].id}`); setPalette(false); setQ(""); } }} placeholder="Un module (laboratoire, caisse…) ou un patient (nom, IPP, téléphone)" className="w-full border-b border-line px-5 py-4 text-base outline-none" />
            <ul className="max-h-96 overflow-y-auto p-2">
              {pres.length > 0 && <li className="px-3 pb-1 pt-2 text-[11px] font-bold uppercase text-muted">Patients</li>}
              {pres.map((p) => <li key={p.id}><button onClick={() => { router.push(`/demo/dossier?p=${p.id}`); setPalette(false); setQ(""); }} className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left hover:bg-primary-soft"><span className="grid h-8 w-8 place-items-center rounded-full bg-primary-soft text-xs font-bold text-primary">{p.firstName[0]}{p.lastName[0]}</span><span className="text-sm"><b>{p.firstName} {p.lastName.toUpperCase()}</b> <span className="text-xs text-muted">· {p.age} ans · {p.ipp} · {p.phone}</span></span></button></li>)}
              {pres.length > 0 && <li className="px-3 pb-1 pt-2 text-[11px] font-bold uppercase text-muted">Modules</li>}
              {results.map((m) => (
                <li key={m.id}><button onClick={() => { router.push(`/demo/${m.id}`); setPalette(false); setQ(""); }} className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left hover:bg-primary-soft">
                  <span className="grid h-8 w-8 place-items-center rounded-lg text-white" style={{ background: domainOf(m).color }}>{domainOf(m).icon}</span>
                  <span className="min-w-0 flex-1"><span className="block text-sm font-semibold">{m.name}</span><span className="block truncate text-xs text-muted">{m.pitch}</span></span>
                </button></li>
              ))}
            </ul>
          </div>
        </div>
      )}
      <TourCard />
      <Toasts />
    </div>
  );
}

export function ModuleHead({ id, actions, children }: { id: string; actions?: ReactNode; children?: ReactNode }) {
  const m = modById(id)!;
  const d = domainOf(m);
  const [help, setHelp] = useState(false);
  return (
    <div className="mb-6">
      <div className="mb-1 flex flex-wrap items-center gap-2 text-xs">
        <span className="font-semibold" style={{ color: d.color }}>{d.icon} {d.name}</span>
        <Badge tone={m.phase === 1 ? "primary" : m.phase === 2 ? "info" : "violet"}>Phase {m.phase}</Badge>
      </div>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold tracking-tight text-ink">{m.name}</h1>
          <p className="mt-1 max-w-3xl text-sm text-muted">{m.pitch}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button onClick={() => setHelp(!help)} className="rounded-lg border border-line px-3 py-2 text-sm font-semibold text-muted hover:text-ink">💡 Points forts</button>
          <ModuleEditions moduleId={id} />
          {actions}
        </div>
      </div>
      {help && (
        <div className="mt-3 rounded-xl border border-primary/20 bg-primary-soft/60 p-4 text-sm">
          <div className="mb-2 font-semibold text-primary">À montrer pendant la présentation</div>
          <ul className="grid gap-1.5 sm:grid-cols-3">{m.points.map((p) => <li key={p} className="flex gap-2"><span className="text-primary">✓</span>{p}</li>)}</ul>
        </div>
      )}
      {children}
    </div>
  );
}
