import Link from "next/link";
import { getStaff, can, getWorkspaceContext } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { ROLE_LABEL } from "@/lib/labels";
import { NAV, SPACES, TOP_HREFS } from "@/lib/nav";
import { canNavigate } from "@/lib/navigation-access";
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
import { NavigationDrawer } from "@/components/shell/navigation-drawer";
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
  const allowed = NAV.filter((n) => canNavigate(staff, n.href));
  const byHref = new Map(allowed.map((n) => [n.href, n]));
  const top = TOP_HREFS.filter((h) => byHref.has(h)).map((h) => ({ href: h, label: h === "/" ? (lang === "en" ? "My day" : "Ma journée") : label(byHref.get(h)!) }));
  const spaces = SPACES.map((s) => ({ key: s.key, label: lang === "en" ? s.en : s.label, items: s.hrefs.filter((h) => byHref.has(h)).map((h) => ({ href: h, label: label(byHref.get(h)!) })) })).filter((s) => s.items.length);
  const screens = spaces.flatMap((s) => s.items.map((i) => ({ ...i, space: s.label }))).concat(top.map((t) => ({ ...t, space: "" })), [{ href: "/mon-espace", label: "Mon espace", space: "" }]);
  const actions = ACTIONS.filter((a) => canNavigate(staff, a.href, a.roles)).map(({ label: l, href }) => ({ label: l, href }));
  const { list: wsList, active: ws, style, density, densityPref, theme } = await getWorkspaceContext(staff);
  const wsNav = (ws?.nav ?? []).filter((item) => canNavigate(staff, item.href));
  const home = ws ? `/espace/${ws.key}` : "/";
  const primary = [
    { href: home, label: lang === "en" ? "My workspace" : "Ma file de travail", icon: "journee" },
    ...wsNav.map((item) => ({ ...item, label: label(item), icon: ws?.icon ?? "accueil" })),
    ...top.filter((item) => item.href !== home && !wsNav.some((shortcut) => item.href === shortcut.href))
      .map((item) => ({ ...item, icon: item.href === "/patients" ? "patients" : item.href === "/communication" ? "cloche" : "journee" })),
  ];
  const primaryPaths = new Set(primary.map((item) => item.href));
  const sidebarSpaces = spaces.map((space) => ({ ...space, items: space.items.filter(({ href }) => !primaryPaths.has(href)) }))
    .filter(({ items }) => items.length);
  const workspaces = wsList.map((item) => ({ href: `/espace/${item.key}`, label: item.label, icon: item.icon }));
  const initials = staff.full_name.split(/\s+/).filter(Boolean).slice(0, 2).map((word) => word[0]).join("").toUpperCase();
  const { data: demoRoleAllowed } = staff.clinic.is_demo
    ? await supabase.rpc("demo_role_switch_allowed") : { data: false };
  // affichage du poste : style, densité, thème — un seul formulaire, présent une fois par écran (id distinct par emplacement)
  const displayForm = (where: string) => (
    <form action={setUiStyle} className="flex flex-wrap items-center gap-1" data-style-switch>
      <label htmlFor={`ui-style-${where}`} className="sr-only">Présentation de ma file</label>
      <select id={`ui-style-${where}`} name="style" defaultValue={style} className="w-24 rounded-md border border-line bg-surface px-1.5 py-1 text-xs text-ink" title="Présentation de ma file de travail">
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
  const sidebar = <Sidebar primary={primary} spaces={sidebarSpaces} workspaces={workspaces}
    currentWorkspace={ws?.label} lang={lang} />;
  const demoForm = demoRoleAllowed === true && (
    <form action={switchDemoRole} className="staff-demo-form" data-demo-role>
      <label htmlFor="staff-demo-role">Rôle de présentation</label>
      <div className="flex gap-2">
        <select className="min-w-0 flex-1 rounded-md border border-line bg-surface px-2 py-1.5 text-ink"
          id="staff-demo-role" name="role" defaultValue={staff.role}>
          {Object.entries(ROLE_LABEL).map(([key, name]) => <option key={key} value={key}>{name}</option>)}
        </select>
        <button className="rounded-md border border-line px-2 hover:bg-bg">Voir</button>
      </div>
    </form>
  );
  const voiceDestinations = [home, ...["/patients", "/patients/nouveau", "/prescriptions/nouvelle", "/rendez-vous",
    "/notifications", "/lits", "/labo", "/pharmacie", "/factures"].filter((href) => canNavigate(staff, href))];
  const voice = VOICE_ROLES.includes(staff.role)
    ? <VoiceCommand home={home} destinations={voiceDestinations} canReadVitals={can(staff, ["admin", "direction", "medecin", "infirmier"])} /> : null;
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
          {mci && canNavigate(staff, "/urgences/plan-blanc") && <Link href="/urgences/plan-blanc" className="no-print mb-4 block rounded-[10px] bg-red-600 px-3 py-2 text-sm font-semibold text-white" data-bandeau-plan-blanc>PLAN BLANC EN COURS — {mci.code} : {mci.title}. Rejoignez votre poste ; consignes et rappel du personnel →</Link>}
          {children}
    </>
  );
  const help = <HelpPanel onOpen={markStep.bind(null, "aide")} labels={{ open: tr("app.aide"), close: tr("app.fermer"), path: tr("app.parcours") }} />;
  const scopeBanner = staff.clinic.scope_mode === "avertir" && can(staff, ["admin"])
    ? <Link href="/parametres/cloisonnement" className="no-print mb-4 block rounded-[10px] bg-info-soft px-3 py-1.5 text-xs text-info" data-scope-banner><span className="max-sm:hidden">Cloisonnement par service en mode « avertir » depuis le {new Date(staff.clinic.scope_since ?? Date.now()).toLocaleDateString("fr-FR", { timeZone: "Africa/Dakar" })} : les accès hors périmètre sont signalés sans être bloqués. Voir le bilan →</span><span className="sm:hidden">Cloisonnement : mode « avertir ». Voir le bilan →</span></Link> : null;
  const palette = <CommandPalette screens={screens.concat(wsNav.map(({ href, label }) => ({ href, label, space: ws?.label ?? "Espaces" })), workspaces.map((w) => ({ ...w, space: "Espaces" })))} actions={actions} />;

  const brand = (
    <Link href={home} className="staff-brand">
      <span className="staff-brand-mark" aria-hidden>G</span>
      <span className="min-w-0"><b>Gravity Santé</b><small title={staff.clinic.name}>{staff.clinic.name}</small></span>
    </Link>
  );

  return (
    <div className="staff-shell" data-shell="gravity" data-workspace-style={style} data-density={density} data-theme={theme}>
      <IdleLogout minutes={staff.clinic.idle_minutes ?? 15} action={idleSignOut} />
      <a href="#staff-main" className="staff-skip">{lang === "en" ? "Skip to main content" : "Aller au contenu"}</a>
      <aside className="staff-sidebar staff-sidebar-desktop no-print">
        {brand}
        <div className="staff-sidebar-scroll">{sidebar}</div>
        <Link href="/mon-espace" className="staff-sidebar-profile">
          <span className="staff-avatar">{initials}</span>
          <span className="min-w-0"><b>{staff.full_name}</b><small>{ROLE_LABEL[staff.role]}</small></span>
          <Icon name="chevron" size={15} />
        </Link>
      </aside>
      <div className="staff-body">
        <header className="staff-toolbar no-print">
          <NavigationDrawer label={tr("app.menu")} closeLabel={tr("app.fermer")}>
            {brand}
            {sidebar}
            <Link href="/mon-espace" className="staff-sidebar-profile">
              <span className="staff-avatar">{initials}</span>
              <span className="min-w-0"><b>{staff.full_name}</b><small>{ROLE_LABEL[staff.role]}</small></span>
            </Link>
          </NavigationDrawer>
          <div className="staff-toolbar-context"><span>{staff.clinic.name}</span><b>{ws?.label ?? ROLE_LABEL[staff.role]}</b></div>
          <div className="staff-toolbar-search">{palette}</div>
          <div className="staff-toolbar-actions">{bell}</div>
          <details className="staff-account">
            <summary aria-label={lang === "en" ? "Account and display preferences" : "Compte et préférences d’affichage"}>
              <span className="staff-avatar">{initials}</span>
              <Icon name="chevron" size={14} className="staff-account-chevron" />
            </summary>
            <div className="staff-account-panel">
              <div className="staff-account-name"><b>{staff.full_name}</b><span>{ROLE_LABEL[staff.role]}</span></div>
              <div className="staff-account-links">
                <Link href="/mon-espace">{lang === "en" ? "My profile" : "Mon profil"}</Link>
                <Link href="/compte/securite">{tr("app.compte")}</Link>
                <LangSwitch lang={lang} back="/" only={["fr", "en"]} className="text-xs" />
              </div>
              {displayForm("account")}
              {demoForm}
              <div className="staff-account-links">
                <form action={idleSignOut}><button>{lang === "en" ? "Lock session" : "Verrouiller la session"}</button></form>
                <form action={signOut}><button>{tr("app.deconnexion")}</button></form>
              </div>
            </div>
          </details>
        </header>
        {style === "epic" && <EpicTabs home={home} homeLabel={ws ? `Ma liste — ${ws.short}` : "Accueil"} />}
        <main id="staff-main" tabIndex={-1} className="staff-main">
          {scopeBanner}{content}
        </main>
        <ResponsiveTables />
        <KeyboardShortcuts home={home} nav={wsNav.map((n) => ({ href: n.href, label: label(n) }))} />
        {shellExtras}
        {help}
      </div>
    </div>
  );
}
