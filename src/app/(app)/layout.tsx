import Link from "next/link";
import { getStaff, can } from "@/lib/session";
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
  const initials = staff.full_name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase();
  const sidebar = (
    <>
      <Sidebar top={top} spaces={spaces} topIcons={["journee", "patients"]} />
      <div className="mt-6 border-t border-line px-2 pt-4 text-sm">
        <Link href="/mon-espace" className="flex items-center gap-3 rounded-[10px] p-1 hover:bg-bg">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary-soft text-[13px] font-semibold text-primary">{initials}</span>
          <span className="min-w-0"><span className="block truncate font-semibold">{staff.full_name}</span><span className="block text-xs text-muted">{ROLE_LABEL[staff.role]}</span></span>
        </Link>
        <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 px-1 text-xs text-muted">
          <Link href="/compte/securite" className="underline hover:text-ink">{tr("app.compte")}</Link>
          <LangSwitch lang={lang} back="/" only={["fr", "en"]} className="text-xs" />
          <form action={signOut}><button className="underline hover:text-ink">{tr("app.deconnexion")}</button></form>
        </div>
      </div>
    </>
  );
  return (
    <div className="flex min-h-screen">
      <IdleLogout minutes={staff.clinic.idle_minutes ?? 15} action={idleSignOut} />
      <aside className="no-print sticky top-0 hidden h-screen w-[264px] shrink-0 flex-col overflow-y-auto border-r border-line bg-surface px-3 pb-5 lg:flex">
        <Link href="/" className="mb-3 flex h-16 items-center gap-3 px-2">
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
          <div className="flex min-w-0 flex-1 justify-start"><CommandPalette screens={screens} actions={actions} /></div>
          {staff.clinic.is_demo && (
            <form action={switchDemoRole} className="hidden items-center gap-1.5 rounded-[10px] border border-warn/30 bg-warn-soft py-1 pl-2.5 pr-1 md:flex" data-demo-role>
              <label className="text-xs font-semibold text-warn" htmlFor="demo-role">Démo · rôle</label>
              <select id="demo-role" name="role" defaultValue={staff.role} className="rounded-md bg-surface px-1.5 py-1 text-xs text-ink">
                {Object.entries(ROLE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
              <button className="rounded-md bg-surface px-2 py-1 text-xs font-semibold text-ink hover:bg-bg">Voir</button>
            </form>
          )}
          <Link href="/notifications" data-bell aria-label={`${critical ? tr("app.critique") : tr("app.alertes")} : ${unread ?? 0}`}
            className={`relative flex h-10 items-center gap-2 rounded-[10px] px-3 text-sm font-semibold ${critical ? "bg-danger text-white" : "border border-line-strong text-ink hover:bg-bg"}`}>
            <Icon name="cloche" size={18} />
            <span className={critical ? "max-sm:sr-only" : "sr-only"}>{(critical ? tr("app.critique") : tr("app.alertes")).replace(/^⚠\s*/, "")}</span>
            {(unread ?? 0) > 0 && <span className={`min-w-5 rounded-full px-1.5 text-center text-xs font-bold tabular-nums ${critical ? "bg-white/25" : "bg-primary text-white"}`}>{unread}</span>}
          </Link>
        </header>
        <main className="mx-auto w-full max-w-[1320px] flex-1 px-4 py-6 md:px-8 md:py-8">
          {staff.clinic.is_demo && <div className="no-print -mt-2 mb-5 rounded-[10px] bg-warn-soft px-3 py-1.5 text-xs text-warn">Établissement de démonstration : toutes les données sont fictives. Rôle affiché : <b>{ROLE_LABEL[staff.role]}</b>.</div>}
          <OfflineStatus />
          {mci && <Link href="/urgences/plan-blanc" className="no-print mb-4 block rounded-[10px] bg-red-600 px-3 py-2 text-sm font-semibold text-white" data-bandeau-plan-blanc>PLAN BLANC EN COURS — {mci.code} : {mci.title}. Rejoignez votre poste ; consignes et rappel du personnel →</Link>}
          {children}
        </main>
        <HelpPanel onOpen={markStep.bind(null, "aide")} labels={{ open: tr("app.aide"), close: tr("app.fermer"), path: tr("app.parcours") }} />
      </div>
    </div>
  );
}
