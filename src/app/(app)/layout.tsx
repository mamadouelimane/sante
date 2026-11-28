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
import { ResponsiveTables } from "@/components/shell/responsive-tables";
import { KeyboardShortcuts } from "@/components/shell/keyboard-shortcuts";
import { CriticalInterrupt, type CriticalAlert } from "@/components/shell/critical-interrupt";
import { TaskTimer } from "@/components/shell/task-timer";
import { VoiceCommand } from "@/components/shell/voice-command";
import { PatientHover } from "@/components/shell/patient-hover";
import { Suspense } from "react";

const VOICE_ROLES = ["admin", "medecin", "infirmier", "imagerie", "labo"];
const STYLE_SHORT: Record<string, string> = { gravity: "Gravity", expanse: "Expanse", epic: "Epic" };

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
  // alertes à trois niveaux : « information » ne sollicite pas (listée seulement), « attention » est comptée dans la cloche,
  // « critique » concernant un patient interrompt l'écran tant qu'elle n'est pas prise en charge (reportable 15 min), sur les dernières 24 h ;
  // une alerte critique de gestion (événement indésirable, panne, seuil épidémique) reste en rouge dans la cloche sans interrompre
  const since24 = new Date(Date.now() - 24 * 3600_000).toISOString(), nowIso = new Date().toISOString();
  const [{ count: unread }, { count: critical }, { data: mci }, { data: crit, count: critN }] = await Promise.all([
    supabase.from("notifications").select("id", { count: "exact", head: true }).is("acknowledged_at", null).is("read_at", null).neq("level", "info"),
    supabase.from("notifications").select("id", { count: "exact", head: true }).eq("level", "critical").is("acknowledged_at", null),
    supabase.from("mci_events").select("code, title").is("ended_at", null).maybeSingle(),
    supabase.from("notifications").select("id, title, body, created_at, patient:patients(first_name, last_name, file_number)", { count: "exact" })
      .eq("user_id", staff.id).eq("level", "critical").not("patient_id", "is", null).is("acknowledged_at", null).gte("created_at", since24)
      .or(`snoozed_until.is.null,snoozed_until.lt.${nowIso}`).order("created_at", { ascending: true }).limit(1),
  ]);
  const critRow = (crit ?? [])[0] as unknown as { id: string; title: string; body: string | null; created_at: string; patient: { first_name: string; last_name: string; file_number: string } | null } | undefined;
  const critAlert: CriticalAlert | null = critRow ? { id: critRow.id, title: critRow.title, body: critRow.body, created_at: critRow.created_at, patient: critRow.patient ? `${critRow.patient.last_name.toUpperCase()} ${critRow.patient.first_name} · ${critRow.patient.file_number}` : null } : null;
  const allowed = NAV.filter((n) => can(staff, n.roles));
  const byHref = new Map(allowed.map((n) => [n.href, n]));
  const top = TOP_HREFS.filter((h) => byHref.has(h)).map((h) => ({ href: h, label: h === "/" ? (lang === "en" ? "My day" : "Ma journée") : label(byHref.get(h)!) }));
  const spaces = SPACES.map((s) => ({ key: s.key, label: lang === "en" ? s.en : s.label, items: s.hrefs.filter((h) => byHref.has(h)).map((h) => ({ href: h, label: label(byHref.get(h)!) })) })).filter((s) => s.items.length);
  const screens = spaces.flatMap((s) => s.items.map((i) => ({ ...i, space: s.label }))).concat(top.map((t) => ({ ...t, space: "" })), [{ href: "/mon-espace", label: "Mon espace", space: "" }]);
  const actions = ACTIONS.filter((a) => can(staff, a.roles)).map(({ label: l, href }) => ({ label: l, href }));
  const { list: wsList, active: ws, style, density, densityPref, theme } = await getWorkspaceContext(staff);
  const wsNav = (ws?.nav ?? []).filter((n) => !byHref.size || byHref.has(n.href) || byHref.has("/" + n.href.split("/")[1]) || n.href.startsWith("/parametres"));
  const initials = staff.full_name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase();
  // affichage du poste : style, densité, thème — un seul formulaire, présent une fois par écran (id distinct par emplacement)
  const displayForm = (where: string) => (
    <form action={setUiStyle} className="flex flex-wrap items-center gap-1" data-style-switch>
      <label htmlFor={`ui-style-${where}`} className="sr-only">Interface</label>
      <select id={`ui-style-${where}`} name="style" defaultValue={style} className="w-24 rounded-md border border-line bg-surface px-1.5 py-1 text-xs text-ink" title="Style d'interface">
        {Object.keys(UI_STYLES).map((k) => <option key={k} value={k}>{STYLE_SHORT[k] ?? k}</option>)}
      </select>
      <label htmlFor={`ui-density-${where}`} className="sr-only">Densité</label>
      <select id={`ui-density-${where}`} name="density" defaultValue={densityPref} className="w-[6.5rem] rounded-md border border-line bg-surface px-1.5 py-1 text-xs text-ink" title="Densité d'affichage" data-density-select>
        <option value="auto">Densité auto</option><option value="confort">Confortable</option><option value="standard">Standard</option><option value="compact">Compacte</option>
      </select>
      <label htmlFor={`ui-theme-${where}`} className="sr-only">Thème</label>
      <select id={`ui-theme-${where}`} name="theme" defaultValue={theme} className="w-20 rounded-md border border-line bg-surface px-1.5 py-1 text-xs text-ink" title="Clair ou nuit (services de garde)" data-theme-select>
        <option value="clair">Clair</option><option value="nuit">Nuit</option>
      </select>
      <button className="rounded-md border border-line bg-surface px-2 py-1 text-xs font-semibold text-ink hover:bg-bg">Appliquer</button>
    </form>
  );
  const styleSwitch = displayForm("bar");
  const sidebarFor = (where: string) => (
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
          {displayForm(where)}
          <form action={signOut}><button className="underline hover:text-ink">{tr("app.deconnexion")}</button></form>
        </div>
      </div>
    </>
  );
  const demoFormFor = (mobile: boolean, wide = "md:flex") => (
    <>
          {staff.clinic.is_demo && (
            <form action={switchDemoRole} className={mobile ? "flex w-full min-w-0 items-center gap-1.5 rounded-[10px] border border-warn/30 bg-warn-soft py-1 pl-2.5 pr-1" : `hidden items-center gap-1.5 rounded-[10px] border border-warn/30 bg-warn-soft py-1 pl-2.5 pr-1 ${wide}`} data-demo-role={mobile ? "mobile" : ""}>
              <label className="whitespace-nowrap text-xs font-semibold text-warn" htmlFor={mobile ? "demo-role-m" : "demo-role"}>Démo · rôle</label>
              <select id={mobile ? "demo-role-m" : "demo-role"} name="role" defaultValue={staff.role} className={`${mobile ? "min-w-0 flex-1 " : ""}rounded-md bg-surface px-1.5 py-1 text-xs text-ink`}>
                {Object.entries(ROLE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
              <button className="rounded-md bg-surface px-2 py-1 text-xs font-semibold text-ink hover:bg-bg">Voir</button>
            </form>
          )}
    </>
  );
  const demoForm = demoFormFor(false);
  // menu du compte sur téléphone (styles Expanse et Epic) : ce que la barre d'informations montre sur grand écran
  const mobileMenu = (tone: "light" | "dark") => (
    <details className="relative md:hidden" data-mobile-menu>
      <summary className={`flex h-9 w-9 cursor-pointer list-none items-center justify-center rounded-full text-[13px] font-semibold [&::-webkit-details-marker]:hidden ${tone === "dark" ? "bg-white/20 text-white" : "bg-primary-soft text-primary"}`} aria-label="Mon compte et options">{initials}</summary>
      <div className="absolute right-0 z-50 mt-2 w-[min(18rem,calc(100vw-1.5rem))] rounded-2xl border border-line bg-surface p-3 text-sm text-ink shadow-xl">
        <Link href="/mon-espace" className="block rounded-lg px-2 py-1.5 hover:bg-bg"><span className="block font-semibold">{staff.full_name}</span><span className="block text-xs text-muted">{ROLE_LABEL[staff.role]} · {staff.clinic.name}</span></Link>
        {wsList.length > 1 && <div className="mt-2 border-t border-line pt-2"><p className="px-2 pb-1 text-xs font-semibold text-muted">Changer de service</p><div className="flex flex-wrap gap-1 px-1">{wsList.map((w) => <Link key={w.key} href={`/espace/${w.key}`} className={`rounded-full border px-2.5 py-1 text-xs ${w.key === ws?.key ? "border-primary bg-primary-soft font-semibold text-primary" : "border-line"}`}>{w.short}</Link>)}</div></div>}
        <div className="mt-2 flex flex-col gap-2 border-t border-line px-2 pt-3">
          {demoFormFor(true)}
          {displayForm("menu")}
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs"><Link href="/compte/securite" className="underline">{tr("app.compte")}</Link><LangSwitch lang={lang} back="/" only={["fr", "en"]} className="text-xs" /><form action={signOut}><button className="underline">{tr("app.deconnexion")}</button></form></div>
        </div>
      </div>
    </details>
  );
  const voice = VOICE_ROLES.includes(staff.role) ? <VoiceCommand home={ws ? `/espace/${ws.key}` : "/"} /> : null;
  const shellExtras = (
    <>
      <Suspense fallback={null}><TaskTimer enabled={staff.clinic.ux_measure !== false} /></Suspense>
      {critAlert && <CriticalInterrupt alert={critAlert} more={Math.max(0, (critN ?? 1) - 1)} />}
      <PatientHover />
    </>
  );
  const bell = (
    <>
          {voice}
          <Link href="/notifications" data-bell title={`${(critical ? tr("app.critique") : tr("app.alertes")).replace(/^⚠\s*/, "")} : ${unread ?? 0} en attente`}
            className={`relative flex h-10 items-center gap-2 rounded-[10px] px-3 text-sm font-semibold ${critical ? "bg-danger text-white" : "border border-line-strong text-ink hover:bg-bg"}`}>
            <Icon name="cloche" size={18} />
            <span className={critical ? "max-sm:sr-only" : "sr-only"}>{(critical ? tr("app.critique") : tr("app.alertes")).replace(/^⚠\s*/, "")}</span>
            {(unread ?? 0) > 0 && <span className={`min-w-5 rounded-full px-1.5 text-center text-xs font-bold tabular-nums ${critical ? "bg-white text-danger" : "bg-primary text-white"}`}>{unread}<span className="sr-only"> en attente</span></span>}
          </Link>
    </>
  );
  const content = (
    <>
          {staff.clinic.is_demo && <div className="no-print -mt-2 mb-5 rounded-[10px] bg-warn-soft px-3 py-1.5 text-xs text-warn max-sm:mb-3"><span className="max-sm:hidden">Établissement de démonstration : toutes les données sont fictives. Rôle affiché : </span><span className="sm:hidden">Démonstration, données fictives · </span><b>{ROLE_LABEL[staff.role]}</b><span className="max-sm:hidden">.</span></div>}
          <OfflineStatus />
          {mci && <Link href="/urgences/plan-blanc" className="no-print mb-4 block rounded-[10px] bg-red-600 px-3 py-2 text-sm font-semibold text-white" data-bandeau-plan-blanc>PLAN BLANC EN COURS — {mci.code} : {mci.title}. Rejoignez votre poste ; consignes et rappel du personnel →</Link>}
          {children}
    </>
  );
  const help = <HelpPanel onOpen={markStep.bind(null, "aide")} labels={{ open: tr("app.aide"), close: tr("app.fermer"), path: tr("app.parcours") }} />;
  const scopeBanner = staff.clinic.scope_mode === "avertir" && can(staff, ["admin"])
    ? <Link href="/parametres/cloisonnement" className="no-print mb-4 block rounded-[10px] bg-info-soft px-3 py-1.5 text-xs text-info" data-scope-banner><span className="max-sm:hidden">Cloisonnement par service en mode « avertir » depuis le {new Date(staff.clinic.scope_since ?? Date.now()).toLocaleDateString("fr-FR", { timeZone: "Africa/Dakar" })} : les accès hors périmètre sont signalés sans être bloqués. Voir le bilan →</span><span className="sm:hidden">Cloisonnement : mode « avertir ». Voir le bilan →</span></Link> : null;
  const palette = <CommandPalette screens={screens.concat(wsList.map((w) => ({ href: `/espace/${w.key}`, label: `Espace ${w.label}`, space: "Espaces" })))} actions={actions} />;

  if (style === "expanse") {
    return (
      <div className="min-h-screen" data-shell="expanse" data-density={density} data-theme={theme}>
        <IdleLogout minutes={staff.clinic.idle_minutes ?? 15} action={idleSignOut} />
        <header className="no-print sticky top-0 z-30 bg-primary-strong text-white">
          <div className="flex h-14 items-center gap-3 px-4 md:px-6">
            <Link href="/espace" className="flex items-center gap-2"><span className="flex h-8 w-8 items-center justify-center rounded-[9px] bg-white font-[family-name:var(--font-display)] font-bold text-primary-strong">G</span><span className="hidden font-[family-name:var(--font-display)] font-bold lg:inline">Gravity Santé</span></Link>
            <nav className="ml-2 flex min-w-0 flex-1 gap-1 overflow-x-auto" aria-label="Espaces de travail" data-ws-tabs>
              {wsList.map((w) => <Link key={w.key} href={`/espace/${w.key}`} className={`shrink-0 rounded-full px-3 py-1.5 text-sm font-semibold ${w.key === ws?.key ? "bg-white text-primary-strong" : "text-white/85 hover:bg-white/15"}`} data-ws-link={w.key}>{w.short}</Link>)}
            </nav>
            <div className="hidden w-72 md:block [&_button]:text-ink">{palette}</div>
            <div className="[&_a]:border-white/30 [&_a]:text-white">{bell}</div>
            <Link href="/mon-espace" className="hidden h-9 w-9 items-center justify-center rounded-full bg-white/20 text-[13px] font-semibold md:flex" title={staff.full_name}>{initials}</Link>
            {mobileMenu("dark")}
          </div>
          {ws && (
            <nav className="flex gap-1 overflow-x-auto border-t border-white/15 bg-primary px-3 md:px-5" aria-label={`Espace ${ws.label}`} data-ws-nav>
              <Link href={`/espace/${ws.key}`} className="shrink-0 px-3 py-2.5 text-sm font-semibold text-white hover:bg-white/10">Ma file</Link>
              {wsNav.map((n) => <Link key={n.href} href={n.href} className="shrink-0 px-3 py-2.5 text-sm text-white/90 hover:bg-white/10">{n.label}</Link>)}
            </nav>)}
        </header>
        <div className="no-print hidden flex-wrap items-center gap-3 border-b border-line bg-surface px-4 py-1.5 text-xs text-muted md:flex md:px-6">
          <span>{staff.clinic.name} · {staff.full_name} · {ROLE_LABEL[staff.role]}</span>
          <span className="ml-auto flex items-center gap-3">{demoForm}{styleSwitch}<Link href="/compte/securite" className="underline">{tr("app.compte")}</Link><form action={signOut}><button className="underline">{tr("app.deconnexion")}</button></form></span>
        </div>
        <main className="mx-auto w-full max-w-[1500px] px-3 py-4 sm:px-4 md:px-6 md:py-6">{scopeBanner}{content}</main>
        <ResponsiveTables />
        <KeyboardShortcuts home={ws ? `/espace/${ws.key}` : "/"} nav={wsNav.map((n) => ({ href: n.href, label: n.label }))} />
        {shellExtras}
        {help}
      </div>
    );
  }

  if (style === "epic") {
    return (
      <div className="min-h-screen" data-shell="epic" data-density={density} data-theme={theme}>
        <IdleLogout minutes={staff.clinic.idle_minutes ?? 15} action={idleSignOut} />
        <div className="no-print flex min-h-8 items-center gap-3 bg-ink px-3 text-xs text-white/90 max-md:py-1 sm:gap-4" data-title-bar>
          <span className="shrink-0 font-semibold text-white">Gravity Santé</span>
          <span className="hidden sm:inline">{staff.clinic.is_demo ? "DÉMONSTRATION" : "PRODUCTION"}</span>
          <span data-login-department className="min-w-0 truncate"><span className="max-sm:hidden">Service : </span><b className="text-white"><span className="max-sm:hidden">{ws?.label ?? "—"}</span><span className="sm:hidden">{ws?.short ?? "—"}</span></b></span>
          <span className="hidden lg:inline">{staff.full_name} ({ROLE_LABEL[staff.role]})</span>
          <span className="ml-auto flex shrink-0 items-center gap-3">
            <form action={idleSignOut}><button className="rounded bg-white/15 px-2 py-0.5 font-semibold hover:bg-white/25" data-lock>Verrouiller</button></form>
            <form action={signOut} className="max-md:hidden"><button className="underline">{tr("app.deconnexion")}</button></form>
            {mobileMenu("dark")}
          </span>
        </div>
        <div className="no-print flex items-stretch gap-1 overflow-x-auto border-b border-line bg-surface px-2" data-activity-toolbar>
          {ws && <Link href={`/espace/${ws.key}`} className="flex min-w-20 flex-col items-center justify-center gap-0.5 px-2 py-1.5 text-[11.5px] font-semibold text-primary hover:bg-bg"><Icon name="journee" size={20} />Ma liste</Link>}
          {wsNav.map((n) => <Link key={n.href} href={n.href} className="flex min-w-20 flex-col items-center justify-center gap-0.5 px-2 py-1.5 text-center text-[11.5px] text-ink-2 hover:bg-bg"><Icon name={ws?.icon ?? "soins"} size={20} />{n.label}</Link>)}
          <div className="ml-auto flex items-center gap-2 py-1.5 pl-2">
            {wsList.length > 1 && (
              <details className="relative">
                <summary className="cursor-pointer list-none whitespace-nowrap rounded border border-line-strong px-2 py-1 text-xs font-semibold [&::-webkit-details-marker]:hidden" data-change-department><span className="max-sm:hidden">Changer de service</span><span className="sm:hidden">Service</span></summary>
                <div className="absolute right-0 z-40 mt-1 w-56 rounded-lg border border-line bg-surface p-1 shadow-xl">{wsList.map((w) => <Link key={w.key} href={`/espace/${w.key}`} className="block rounded px-2 py-1.5 text-sm hover:bg-bg" data-ws-link={w.key}>{w.label}</Link>)}</div>
              </details>)}
            <div className="w-10 sm:w-64 max-sm:[&_[data-palette-open]>span]:hidden max-sm:[&_[data-palette-open]]:justify-center">{palette}</div>
            {bell}
          </div>
        </div>
        <EpicTabs home={ws ? `/espace/${ws.key}` : "/"} homeLabel={ws ? `Ma liste — ${ws.short}` : "Accueil"} />
        <div className="no-print hidden items-center justify-end gap-3 px-4 pt-2 text-xs text-muted md:flex">{demoForm}{styleSwitch}</div>
        <main className="w-full px-3 py-3 sm:px-4 sm:py-4">{scopeBanner}{content}</main>
        <ResponsiveTables />
        <KeyboardShortcuts home={ws ? `/espace/${ws.key}` : "/"} nav={wsNav.map((n) => ({ href: n.href, label: n.label }))} />
        {shellExtras}
        {help}
      </div>
    );
  }

  return (
    <div className="flex min-h-screen" data-shell="gravity" data-density={density} data-theme={theme}>
      <IdleLogout minutes={staff.clinic.idle_minutes ?? 15} action={idleSignOut} />
      <aside className="no-print sticky top-0 hidden h-screen w-[264px] shrink-0 flex-col overflow-y-auto border-r border-line bg-surface px-3 pb-5 lg:flex">
        <Link href="/espace" className="mb-3 flex h-16 items-center gap-3 px-2">
          <span className="flex h-8 w-8 items-center justify-center rounded-[9px] bg-primary font-[family-name:var(--font-display)] text-base font-bold text-white">G</span>
          <span className="min-w-0 leading-tight"><span className="block font-[family-name:var(--font-display)] text-[15px] font-bold">Gravity Santé</span><span className="block truncate text-xs text-muted" title={staff.clinic.name}>{staff.clinic.name}</span></span>
        </Link>
        {sidebarFor("side")}
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="no-print sticky top-0 z-30 flex h-14 items-center gap-2 border-b border-line bg-surface/95 px-3 backdrop-blur sm:h-16 sm:gap-3 sm:px-4 md:px-6">
          <details className="relative lg:hidden">
            <summary className="flex h-10 w-10 cursor-pointer list-none items-center justify-center rounded-[10px] border border-line-strong [&::-webkit-details-marker]:hidden" aria-label={tr("app.menu")}><Icon name="menu" /></summary>
            <div className="absolute left-0 z-40 mt-2 max-h-[80vh] w-72 overflow-y-auto rounded-2xl border border-line bg-surface p-3 shadow-xl">{staff.clinic.is_demo && <div className="mb-3">{demoFormFor(true)}</div>}{sidebarFor("drawer")}</div>
          </details>
          <div className="flex min-w-0 flex-1 justify-start">{palette}</div>
          {demoFormFor(false, "lg:flex")}
          {bell}
        </header>
        <main className="mx-auto w-full max-w-[1320px] flex-1 px-3 py-4 pb-24 sm:px-4 md:px-8 md:py-8 lg:pb-8">
          {scopeBanner}{content}
        </main>
        <ResponsiveTables />
        <KeyboardShortcuts home={ws ? `/espace/${ws.key}` : "/"} nav={wsNav.map((n) => ({ href: n.href, label: n.label }))} />
        {shellExtras}
        {ws && (
          <nav className="no-print fixed inset-x-0 bottom-0 z-30 flex border-t border-line bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden" aria-label="Raccourcis de l'espace" data-bottom-bar>
            <Link href={`/espace/${ws.key}`} className="flex flex-1 flex-col items-center gap-0.5 px-1 py-2 text-[11px] font-semibold text-primary"><Icon name="journee" size={20} />Ma file</Link>
            {wsNav.filter((n) => n.href !== "/patients").slice(0, 3).map((n) => <Link key={n.href} href={n.href} className="flex min-w-0 flex-1 flex-col items-center gap-0.5 px-1 py-2 text-[11px] text-ink-2"><Icon name={ws.icon} size={20} /><span className="w-full truncate text-center">{n.label}</span></Link>)}
            <Link href="/patients" className="flex flex-1 flex-col items-center gap-0.5 px-1 py-2 text-[11px] text-ink-2"><Icon name="patients" size={20} />Patients</Link>
          </nav>)}
        {help}
      </div>
    </div>
  );
}
