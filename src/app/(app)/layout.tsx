import Link from "next/link";
import { getStaff, can, getWorkspaceContext } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { ROLE_LABEL } from "@/lib/labels";
import { NAV, SPACES, TOP_HREFS } from "@/lib/nav";
import { signOut } from "../(auth)/actions";
import { idleSignOut } from "../(auth)/idle-action";
import { IdleLogout } from "@/components/idle-logout";
import { OfflineStatus } from "@/components/offline-status";
import { switchDemoRole } from "./demo-actions";
import { HelpPanel } from "@/components/help-panel";
import { markStep } from "./formation/actions";
import { getLang } from "@/lib/lang";
import { NAV_EN, translator } from "@/lib/i18n";
import { LangSwitch } from "@/components/lang-switch";
import { Sidebar } from "@/components/shell/sidebar";
import { CommandPalette } from "@/components/shell/command-palette";
import { Icon } from "@/components/shell/icons";
import type { Role } from "@/lib/types";
import { EpicTabs } from "@/components/shell/epic-tabs";
import { setUiStyle } from "@/components/shell/ui-actions";
import { UI_STYLES } from "@/lib/workspaces";

const ACTIONS: { label: string; href: string; roles: Role[] }[] = [
  { label: "Enregistrer un nouveau patient", href: "/patients/nouveau", roles: ["admin", "accueil", "medecin", "infirmier", "caisse"] },
  { label: "Prendre un rendez-vous", href: "/rendez-vous?nouveau=1", roles: ["admin", "accueil", "medecin", "infirmier"] },
  { label: "Consultations du jour", href: "/opd", roles: ["admin", "medecin", "infirmier", "accueil"] },
  { label: "Admettre un patient", href: "/admissions/nouvelle", roles: ["admin", "medecin", "infirmier", "accueil"] },
  { label: "Ouvrir la caisse", href: "/caisse", roles: ["admin", "caisse", "accueil"] },
  { label: "Voir les lits libres", href: "/lits", roles: ["admin", "medecin", "infirmier", "accueil", "direction"] },
  { label: "Qui est de garde ?", href: "/garde", roles: ["admin", "medecin", "infirmier", "accueil", "labo", "caisse", "pharmacie", "direction", "imagerie", "technique", "comptable", "rh", "achats", "qualite"] },
  { label: "Écrire à un collègue", href: "/communication/messages", roles: ["admin", "medecin", "infirmier", "accueil", "labo", "caisse", "pharmacie", "direction", "imagerie", "technique", "comptable", "rh", "achats", "qualite", "secretariat", "communication"] },
  { label: "Convoquer une réunion", href: "/communication/reunions?vue=nouvelle", roles: ["admin", "medecin", "infirmier", "direction", "rh", "qualite", "secretariat", "communication", "achats", "comptable"] },
  { label: "Enregistrer un courrier arrivé", href: "/communication/courrier?vue=enregistrer", roles: ["admin", "direction", "secretariat", "communication"] },
  { label: "Rédiger une note de service", href: "/communication/notes/nouvelle", roles: ["admin", "direction", "communication", "rh", "qualite", "secretariat"] },
  { label: "Commander au magasin central", href: "/logistique/demandes/nouvelle", roles: ["admin", "medecin", "infirmier", "accueil", "labo", "caisse", "pharmacie", "direction", "imagerie", "technique", "comptable", "rh", "achats", "qualite", "secretariat"] },
  { label: "Mes validations en attente", href: "/validations", roles: ["admin", "medecin", "infirmier", "direction", "achats", "comptable", "qualite"] },
  { label: "Signaler un problème au support", href: "/support/nouvelle", roles: ["admin", "medecin", "infirmier", "accueil", "labo", "caisse", "pharmacie", "direction", "imagerie", "technique", "comptable", "rh", "achats", "qualite"] },
];

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const staff = await getStaff();
  // personnel : français ou anglais (le wolof est proposé sur les écrans destinés aux patients)
  const lang = (await getLang()) === "en" ? "en" : "fr", tr = translator(lang);
  const label = (n: { href: string; label: string }) => (lang === "en" ? NAV_EN[n.href] ?? n.label : n.label);
  const supabase = await createClient();
  const [{ count: unread }, { count: critical }, { data: mci }] = await Promise.all([
    supabase.from("notifications").select("id", { count: "exact", head: true }).is("acknowledged_at", null).is("read_at", null),
    supabase.from("notifications").select("id", { count: "exact", head: true }).eq("level", "critical").is("acknowledged_at", null),
    supabase.from("mci_events").select("code, title").is("ended_at", null).maybeSingle(),
  ]);
  const allowed = NAV.filter((n) => can(staff, n.roles));
  const byHref = new Map(allowed.map((n) => [n.href, n]));
  const top = TOP_HREFS.filter((h) => byHref.has(h)).map((h) => ({ href: h, label: h === "/" ? (lang === "en" ? "My day" : "Ma journée") : label(byHref.get(h)!) }));
  const spaces = SPACES.map((s) => ({ key: s.key, label: lang === "en" ? s.en : s.label, items: s.hrefs.filter((h) => byHref.has(h)).map((h) => ({ href: h, label: label(byHref.get(h)!) })) })).filter((s) => s.items.length);
  const screens = spaces.flatMap((s) => s.items.map((i) => ({ ...i, space: s.label }))).concat(top.map((t) => ({ ...t, space: "" })), [{ href: "/mon-espace", label: "Mon espace", space: "" }]);
  const actions = ACTIONS.filter((a) => can(staff, a.roles)).map(({ label: l, href }) => ({ label: l, href }));
  const { list: wsList, active: ws, style } = await getWorkspaceContext(staff);
  const wsNav = (ws?.nav ?? []).filter((n) => !byHref.size || byHref.has(n.href) || byHref.has("/" + n.href.split("/")[1]) || n.href.startsWith("/parametres"));
  const initials = staff.full_name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase();
  const styleSwitch = (
    <form action={setUiStyle} className="flex items-center gap-1" data-style-switch>
      <label htmlFor="ui-style" className="sr-only">Interface</label>
      <select id="ui-style" name="style" defaultValue={style} className="w-28 rounded-md border border-line bg-surface px-1.5 py-1 text-xs text-ink">
        {Object.entries(UI_STYLES).map(([k, v]) => <option key={k} value={k}>{v.split(" (")[0]}</option>)}
      </select>
      <button className="rounded-md border border-line bg-surface px-2 py-1 text-xs font-semibold text-ink hover:bg-bg">Appliquer</button>
    </form>
  );
  const sidebar = (
    <>
      {ws && (
        <div className="mb-4" data-ws-nav>
          {wsList.length > 1 && (
            <details className="mb-2">
              <summary className="flex cursor-pointer list-none items-center justify-between rounded-[10px] bg-primary-soft px-3 py-2 text-sm font-semibold text-primary [&::-webkit-details-marker]:hidden" data-ws-current>{ws.label}<Icon name="chevron" size={14} /></summary>
              <div className="mt-1 flex flex-col gap-px rounded-[10px] border border-line p-1">{wsList.map((w) => <Link key={w.key} href={`/espace/${w.key}`} className={`rounded-md px-2 py-1.5 text-sm hover:bg-bg ${w.key === ws.key ? "font-semibold text-primary" : ""}`} data-ws-link={w.key}>{w.label}</Link>)}</div>
            </details>)}
          {wsList.length === 1 && <div className="mb-2 rounded-[10px] bg-primary-soft px-3 py-2 text-sm font-semibold text-primary" data-ws-current>{ws.label}</div>}
          <nav className="flex flex-col gap-0.5" aria-label={`Espace ${ws.label}`}>
            <Link href={`/espace/${ws.key}`} className="flex items-center gap-3 rounded-[10px] px-3 py-2 text-sm font-semibold hover:bg-bg"><Icon name="journee" size={18} />Ma file</Link>
            {wsNav.map((n) => <Link key={n.href} href={n.href} className="rounded-[10px] px-3 py-1.5 pl-[42px] text-sm text-ink-2 hover:bg-bg hover:text-ink">{n.label}</Link>)}
          </nav>
        </div>)}
      <details className="group" data-all-screens>
        <summary className="mb-1 flex cursor-pointer list-none items-center justify-between px-3 text-xs font-semibold text-muted [&::-webkit-details-marker]:hidden">Tous les écrans<Icon name="chevron" size={12} className="transition group-open:rotate-90" /></summary>
        <Sidebar top={top} spaces={spaces} topIcons={["journee", "patients"]} />
      </details>
      <div className="mt-6 border-t border-line px-2 pt-4 text-sm">
        <Link href="/mon-espace" className="flex items-center gap-3 rounded-[10px] p-1 hover:bg-bg">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary-soft text-[13px] font-semibold text-primary">{initials}</span>
          <span className="min-w-0"><span className="block truncate font-semibold">{staff.full_name}</span><span className="block text-xs text-muted">{ROLE_LABEL[staff.role]}</span></span>
        </Link>
        <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 px-1 text-xs text-muted">
          <Link href="/compte/securite" className="underline hover:text-ink">{tr("app.compte")}</Link>
          <LangSwitch lang={lang} back="/" only={["fr", "en"]} className="text-xs" />
          {styleSwitch}
          <form action={signOut}><button className="underline hover:text-ink">{tr("app.deconnexion")}</button></form>
        </div>
      </div>
    </>
  );
  const demoForm = (
    <>
          {staff.clinic.is_demo && (
            <form action={switchDemoRole} className="hidden items-center gap-1.5 rounded-[10px] border border-warn/30 bg-warn-soft py-1 pl-2.5 pr-1 md:flex" data-demo-role>
              <label className="text-xs font-semibold text-warn" htmlFor="demo-role">Démo · rôle</label>
              <select id="demo-role" name="role" defaultValue={staff.role} className="rounded-md bg-surface px-1.5 py-1 text-xs text-ink">
                {Object.entries(ROLE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
              <button className="rounded-md bg-surface px-2 py-1 text-xs font-semibold text-ink hover:bg-bg">Voir</button>
            </form>
          )}
    </>
  );
  const bell = (
    <>
          <Link href="/notifications" data-bell aria-label={`${critical ? tr("app.critique") : tr("app.alertes")} : ${unread ?? 0}`}
            className={`relative flex h-10 items-center gap-2 rounded-[10px] px-3 text-sm font-semibold ${critical ? "bg-danger text-white" : "border border-line-strong text-ink hover:bg-bg"}`}>
            <Icon name="cloche" size={18} />
            <span className={critical ? "max-sm:sr-only" : "sr-only"}>{(critical ? tr("app.critique") : tr("app.alertes")).replace(/^⚠\s*/, "")}</span>
            {(unread ?? 0) > 0 && <span className={`min-w-5 rounded-full px-1.5 text-center text-xs font-bold tabular-nums ${critical ? "bg-white/25" : "bg-primary text-white"}`}>{unread}</span>}
          </Link>
    </>
  );
  const content = (
    <>
          {staff.clinic.is_demo && <div className="no-print -mt-2 mb-5 rounded-[10px] bg-warn-soft px-3 py-1.5 text-xs text-warn">Établissement de démonstration : toutes les données sont fictives. Rôle affiché : <b>{ROLE_LABEL[staff.role]}</b>.</div>}
          <OfflineStatus />
          {mci && <Link href="/urgences/plan-blanc" className="no-print mb-4 block rounded-[10px] bg-red-600 px-3 py-2 text-sm font-semibold text-white" data-bandeau-plan-blanc>PLAN BLANC EN COURS — {mci.code} : {mci.title}. Rejoignez votre poste ; consignes et rappel du personnel →</Link>}
          {children}
    </>
  );
  const help = <HelpPanel onOpen={markStep.bind(null, "aide")} labels={{ open: tr("app.aide"), close: tr("app.fermer"), path: tr("app.parcours") }} />;
  const scopeBanner = staff.clinic.scope_mode === "avertir" && can(staff, ["admin"])
    ? <Link href="/parametres/cloisonnement" className="no-print mb-4 block rounded-[10px] bg-info-soft px-3 py-1.5 text-xs text-info" data-scope-banner>Cloisonnement par service en mode « avertir » depuis le {new Date(staff.clinic.scope_since ?? Date.now()).toLocaleDateString("fr-FR")} : les accès hors périmètre sont signalés sans être bloqués. Voir le bilan →</Link> : null;
  const palette = <CommandPalette screens={screens.concat(wsList.map((w) => ({ href: `/espace/${w.key}`, label: `Espace ${w.label}`, space: "Espaces" })))} actions={actions} />;

  if (style === "expanse") {
    return (
      <div className="min-h-screen" data-shell="expanse">
        <IdleLogout minutes={staff.clinic.idle_minutes ?? 15} action={idleSignOut} />
        <header className="no-print sticky top-0 z-30 bg-primary-strong text-white">
          <div className="flex h-14 items-center gap-3 px-4 md:px-6">
            <Link href="/espace" className="flex items-center gap-2"><span className="flex h-8 w-8 items-center justify-center rounded-[9px] bg-white font-[family-name:var(--font-display)] font-bold text-primary-strong">G</span><span className="hidden font-[family-name:var(--font-display)] font-bold sm:inline">Gravity Santé</span></Link>
            <nav className="ml-2 flex min-w-0 flex-1 gap-1 overflow-x-auto" aria-label="Espaces de travail" data-ws-tabs>
              {wsList.map((w) => <Link key={w.key} href={`/espace/${w.key}`} className={`shrink-0 rounded-full px-3 py-1.5 text-sm font-semibold ${w.key === ws?.key ? "bg-white text-primary-strong" : "text-white/85 hover:bg-white/15"}`} data-ws-link={w.key}>{w.short}</Link>)}
            </nav>
            <div className="hidden w-72 md:block [&_button]:text-ink">{palette}</div>
            <div className="[&_a]:border-white/30 [&_a]:text-white">{bell}</div>
            <Link href="/mon-espace" className="flex h-9 w-9 items-center justify-center rounded-full bg-white/20 text-[13px] font-semibold" title={staff.full_name}>{initials}</Link>
          </div>
          {ws && (
            <nav className="flex gap-1 overflow-x-auto border-t border-white/15 bg-primary px-3 md:px-5" aria-label={`Espace ${ws.label}`} data-ws-nav>
              <Link href={`/espace/${ws.key}`} className="shrink-0 px-3 py-2.5 text-sm font-semibold text-white hover:bg-white/10">Ma file</Link>
              {wsNav.map((n) => <Link key={n.href} href={n.href} className="shrink-0 px-3 py-2.5 text-sm text-white/90 hover:bg-white/10">{n.label}</Link>)}
            </nav>)}
        </header>
        <div className="no-print flex flex-wrap items-center gap-3 border-b border-line bg-surface px-4 py-1.5 text-xs text-muted md:px-6">
          <span>{staff.clinic.name} · {staff.full_name} · {ROLE_LABEL[staff.role]}</span>
          <span className="ml-auto flex items-center gap-3">{demoForm}{styleSwitch}<Link href="/compte/securite" className="underline">{tr("app.compte")}</Link><form action={signOut}><button className="underline">{tr("app.deconnexion")}</button></form></span>
        </div>
        <main className="mx-auto w-full max-w-[1500px] px-4 py-6 md:px-6">{scopeBanner}{content}</main>
        {help}
      </div>
    );
  }

  if (style === "epic") {
    return (
      <div className="min-h-screen" data-shell="epic">
        <IdleLogout minutes={staff.clinic.idle_minutes ?? 15} action={idleSignOut} />
        <div className="no-print flex h-8 items-center gap-4 bg-ink px-3 text-xs text-white/90" data-title-bar>
          <span className="font-semibold text-white">Gravity Santé</span>
          <span>{staff.clinic.is_demo ? "DÉMONSTRATION" : "PRODUCTION"}</span>
          <span data-login-department>Service : <b className="text-white">{ws?.label ?? "—"}</b></span>
          <span className="hidden sm:inline">{staff.full_name} ({ROLE_LABEL[staff.role]})</span>
          <span className="ml-auto flex items-center gap-3">
            <form action={idleSignOut}><button className="rounded bg-white/15 px-2 py-0.5 font-semibold hover:bg-white/25" data-lock>Verrouiller</button></form>
            <form action={signOut}><button className="underline">{tr("app.deconnexion")}</button></form>
          </span>
        </div>
        <div className="no-print flex items-stretch gap-1 overflow-x-auto border-b border-line bg-surface px-2" data-activity-toolbar>
          {ws && <Link href={`/espace/${ws.key}`} className="flex min-w-20 flex-col items-center justify-center gap-0.5 px-2 py-1.5 text-[11.5px] font-semibold text-primary hover:bg-bg"><Icon name="journee" size={20} />Ma liste</Link>}
          {wsNav.map((n) => <Link key={n.href} href={n.href} className="flex min-w-20 flex-col items-center justify-center gap-0.5 px-2 py-1.5 text-center text-[11.5px] text-ink-2 hover:bg-bg"><Icon name={ws?.icon ?? "soins"} size={20} />{n.label}</Link>)}
          <div className="ml-auto flex items-center gap-2 py-1.5 pl-2">
            {wsList.length > 1 && (
              <details className="relative">
                <summary className="cursor-pointer list-none rounded border border-line-strong px-2 py-1 text-xs font-semibold [&::-webkit-details-marker]:hidden" data-change-department>Changer de service</summary>
                <div className="absolute right-0 z-40 mt-1 w-56 rounded-lg border border-line bg-surface p-1 shadow-xl">{wsList.map((w) => <Link key={w.key} href={`/espace/${w.key}`} className="block rounded px-2 py-1.5 text-sm hover:bg-bg" data-ws-link={w.key}>{w.label}</Link>)}</div>
              </details>)}
            <div className="w-64">{palette}</div>
            {bell}
          </div>
        </div>
        <EpicTabs home={ws ? `/espace/${ws.key}` : "/"} homeLabel={ws ? `Ma liste — ${ws.short}` : "Accueil"} />
        <div className="no-print flex items-center justify-end gap-3 px-4 pt-2 text-xs text-muted">{demoForm}{styleSwitch}</div>
        <main className="w-full px-4 py-4">{scopeBanner}{content}</main>
        {help}
      </div>
    );
  }

  return (
    <div className="flex min-h-screen" data-shell="gravity">
      <IdleLogout minutes={staff.clinic.idle_minutes ?? 15} action={idleSignOut} />
      <aside className="no-print sticky top-0 hidden h-screen w-[264px] shrink-0 flex-col overflow-y-auto border-r border-line bg-surface px-3 pb-5 lg:flex">
        <Link href="/espace" className="mb-3 flex h-16 items-center gap-3 px-2">
          <span className="flex h-8 w-8 items-center justify-center rounded-[9px] bg-primary font-[family-name:var(--font-display)] text-base font-bold text-white">G</span>
          <span className="min-w-0 leading-tight"><span className="block font-[family-name:var(--font-display)] text-[15px] font-bold">Gravity Santé</span><span className="block truncate text-xs text-muted" title={staff.clinic.name}>{staff.clinic.name}</span></span>
        </Link>
        {sidebar}
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="no-print sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-line bg-surface/95 px-4 backdrop-blur md:px-6">
          <details className="relative lg:hidden">
            <summary className="flex h-10 w-10 cursor-pointer list-none items-center justify-center rounded-[10px] border border-line-strong [&::-webkit-details-marker]:hidden" aria-label={tr("app.menu")}><Icon name="menu" /></summary>
            <div className="absolute left-0 z-40 mt-2 max-h-[80vh] w-72 overflow-y-auto rounded-2xl border border-line bg-surface p-3 shadow-xl">{sidebar}</div>
          </details>
          <div className="flex min-w-0 flex-1 justify-start">{palette}</div>
          {demoForm}
          {bell}
        </header>
        <main className="mx-auto w-full max-w-[1320px] flex-1 px-4 py-6 md:px-8 md:py-8">
          {scopeBanner}{content}
        </main>
        {help}
      </div>
    </div>
  );
}
