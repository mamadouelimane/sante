import { NavLink } from "@/components/nav-link";
import { getStaff } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { ROLE_LABEL } from "@/lib/labels";
import { ALL_ROLES, type Role } from "@/lib/types";
import { signOut } from "../(auth)/actions";
import { idleSignOut } from "../(auth)/idle-action";
import { IdleLogout } from "@/components/idle-logout";
import { OfflineStatus } from "@/components/offline-status";
import Link from "next/link";
import { switchDemoRole } from "./demo-actions";
import { HelpPanel } from "@/components/help-panel";
import { markStep } from "./formation/actions";
import { getLang } from "@/lib/lang";
import { NAV_EN, translator } from "@/lib/i18n";
import { LangSwitch } from "@/components/lang-switch";

const NAV: { href: string; label: string; icon: string; roles: Role[] }[] = [
  { href: "/", label: "Tableau de bord", icon: "▦", roles: ALL_ROLES },
  { href: "/modules", label: "Modules de l'hôpital", icon: "▧", roles: ALL_ROLES },
  { href: "/tableaux-de-bord", label: "Tableaux de bord de l'encadrement", icon: "▥", roles: ["admin", "direction", "comptable", "medecin", "infirmier"] },
  { href: "/pilotage", label: "Pilotage", icon: "◎", roles: ["admin", "direction"] },
  { href: "/previsions", label: "Prévisions", icon: "↗", roles: ["admin", "direction", "medecin", "infirmier", "pharmacie", "achats", "qualite"] },
  { href: "/recherche", label: "Recherche (langage courant)", icon: "?", roles: ["admin", "direction", "qualite", "comptable"] },
  { href: "/essais-cliniques", label: "Essais cliniques", icon: "⚲", roles: ["admin", "medecin", "direction", "qualite"] },
  { href: "/assistant", label: "Assistant clinique", icon: "✦", roles: ["admin", "direction", "medecin", "infirmier", "qualite"] },
  { href: "/patients", label: "Patients", icon: "☺", roles: ALL_ROLES },
  { href: "/services", label: "Services", icon: "⌂", roles: ["admin", "direction", "medecin", "infirmier", "accueil", "caisse", "technique"] },
  { href: "/urgences", label: "Urgences", icon: "✱", roles: ["admin", "medecin", "infirmier", "accueil", "direction"] },
  { href: "/samu", label: "SAMU et ambulances", icon: "✚", roles: ["admin", "medecin", "infirmier", "accueil", "direction"] },
  { href: "/messagerie", label: "Messagerie patients", icon: "✉", roles: ["admin", "medecin", "infirmier", "accueil"] },
  { href: "/rendez-vous", label: "Rendez-vous", icon: "◷", roles: ["admin", "medecin", "infirmier", "accueil"] },
  { href: "/opd", label: "Consultations", icon: "✚", roles: ["admin", "medecin", "infirmier", "accueil"] },
  { href: "/salle-attente", label: "Salle d'attente", icon: "▤", roles: ["admin", "accueil", "caisse", "medecin", "infirmier", "direction"] },
  { href: "/comptes-rendus", label: "Comptes rendus", icon: "✎", roles: ["admin", "medecin", "infirmier", "imagerie"] },
  { href: "/programmes", label: "Programmes de santé", icon: "◎", roles: ["admin", "medecin", "infirmier", "direction"] },
  { href: "/suivi-communautaire", label: "Perdus de vue", icon: "↺", roles: ["admin", "medecin", "infirmier", "accueil", "direction"] },
  { href: "/deces", label: "Décès et morgue", icon: "✝", roles: ["admin", "medecin", "infirmier", "direction", "accueil"] },
  { href: "/soins", label: "Soins infirmiers", icon: "♥", roles: ["admin", "medecin", "infirmier"] },
  { href: "/parcours", label: "Parcours de soins", icon: "➜", roles: ["admin", "medecin", "infirmier", "direction", "qualite"] },
  { href: "/oncologie", label: "Cancérologie", icon: "◎", roles: ["admin", "medecin", "infirmier", "pharmacie", "direction", "qualite"] },
  { href: "/sante-mentale", label: "Santé mentale", icon: "☁", roles: ["admin", "medecin", "infirmier"] },
  { href: "/reeducation", label: "Rééducation", icon: "♿", roles: ["admin", "medecin", "infirmier", "direction", "qualite"] },
  { href: "/chevet", label: "Chevet (mobile)", icon: "▣", roles: ["admin", "medecin", "infirmier"] },
  { href: "/maternite", label: "Mère et enfant", icon: "♀", roles: ["admin", "medecin", "infirmier", "direction"] },
  { href: "/banque-de-sang", label: "Banque de sang", icon: "◉", roles: ["admin", "labo", "medecin", "infirmier", "direction"] },
  { href: "/dialyse", label: "Hémodialyse", icon: "≈", roles: ["admin", "medecin", "infirmier", "direction"] },
  { href: "/bloc", label: "Bloc opératoire", icon: "✚", roles: ["admin", "medecin", "infirmier", "direction"] },
  { href: "/admissions", label: "Hospitalisations", icon: "▣", roles: ["admin", "medecin", "infirmier", "accueil", "direction"] },
  { href: "/lits", label: "Lits", icon: "▤", roles: ["admin", "medecin", "infirmier", "accueil", "direction"] },
  { href: "/pharmacie", label: "Pharmacie", icon: "℞", roles: ["admin", "pharmacie", "medecin", "infirmier", "direction"] },
  { href: "/labo", label: "Laboratoire", icon: "⚗", roles: ["admin", "medecin", "infirmier", "labo"] },
  { href: "/imagerie", label: "Imagerie", icon: "◐", roles: ["admin", "medecin", "infirmier", "imagerie", "direction"] },
  { href: "/factures", label: "Facturation", icon: "₣", roles: ["admin", "accueil", "caisse"] },
  { href: "/devis", label: "Devis", icon: "≡", roles: ["admin", "accueil", "caisse", "direction", "comptable"] },
  { href: "/caisse", label: "Caisse", icon: "◫", roles: ["admin", "accueil", "caisse", "direction"] },
  { href: "/tiers-payant", label: "Tiers payant", icon: "⇄", roles: ["admin", "caisse", "direction", "comptable"] },
  { href: "/qualite", label: "Qualité", icon: "✚", roles: ALL_ROLES },
  { href: "/references", label: "Références", icon: "⇆", roles: ["admin", "direction", "medecin", "infirmier", "accueil"] },
  { href: "/telesante", label: "Télésanté", icon: "☏", roles: ["admin", "medecin", "infirmier", "accueil"] },
  { href: "/surveillance", label: "Surveillance", icon: "⚠", roles: ["admin", "direction", "medecin", "infirmier", "qualite", "labo"] },
  { href: "/achats", label: "Achats", icon: "⇲", roles: ALL_ROLES },
  { href: "/garde", label: "Qui est de garde ?", icon: "☎", roles: ["admin", "medecin", "infirmier", "accueil", "labo", "caisse", "pharmacie", "direction", "imagerie", "technique", "comptable", "rh", "achats", "qualite"] },
  { href: "/rh", label: "Ressources humaines", icon: "♟", roles: ["admin", "rh", "direction", "comptable"] },
  { href: "/comptabilite", label: "Comptabilité", icon: "∑", roles: ["admin", "comptable", "direction"] },
  { href: "/maintenance", label: "Maintenance", icon: "⚒", roles: ALL_ROLES },
  { href: "/sterilisation", label: "Stérilisation", icon: "◎", roles: ["admin", "medecin", "infirmier", "technique", "qualite", "direction"] },
  { href: "/restauration", label: "Restauration", icon: "◔", roles: ["admin", "medecin", "infirmier", "technique", "direction"] },
  { href: "/hygiene", label: "Hygiène des locaux", icon: "✧", roles: ["admin", "qualite", "technique", "infirmier", "medecin", "direction"] },
  { href: "/mon-espace", label: "Mon espace", icon: "☻", roles: ALL_ROLES },
  { href: "/formation", label: "Formation à l'outil", icon: "✎", roles: ALL_ROLES },
  { href: "/formation-continue", label: "Formation continue", icon: "✎", roles: ALL_ROLES },
  { href: "/editions", label: "Éditions", icon: "⎙", roles: ALL_ROLES },
  { href: "/rapports", label: "Rapports", icon: "▤", roles: ["admin", "direction"] },
  { href: "/securite", label: "Sécurité", icon: "⚿", roles: ["admin", "direction"] },
  { href: "/parametres", label: "Paramètres", icon: "⚙", roles: ["admin"] },
];

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const staff = await getStaff();
  // personnel : français ou anglais (le wolof est proposé sur les écrans destinés aux patients)
  const lang = (await getLang()) === "en" ? "en" : "fr", tr = translator(lang);
  const label = (n: { href: string; label: string }) => (lang === "en" ? NAV_EN[n.href] ?? n.label : n.label);
  const supabase = await createClient();
  const { count: unread } = await supabase.from("notifications").select("id", { count: "exact", head: true }).is("acknowledged_at", null).is("read_at", null);
  const { count: critical } = await supabase.from("notifications").select("id", { count: "exact", head: true }).eq("level", "critical").is("acknowledged_at", null);
  const { data: mci } = await supabase.from("mci_events").select("code, title").is("ended_at", null).maybeSingle();
  return (
    <div className="flex min-h-screen">
      <IdleLogout minutes={staff.clinic.idle_minutes ?? 15} action={idleSignOut} />
      <aside className="no-print sticky top-0 hidden h-screen w-60 shrink-0 flex-col overflow-y-auto bg-primary-strong px-3 py-5 text-white md:flex">
        <div className="mb-6 px-2">
          <div className="text-xs uppercase tracking-widest text-white/60">Gravity Santé</div>
          <div className="mt-1 truncate font-bold" title={staff.clinic.name}>{staff.clinic.name}</div>
        </div>
          {staff.clinic.is_demo && (
            <form action={switchDemoRole} className="mb-4 flex flex-col gap-1 rounded-lg bg-white/10 p-2" data-demo-role>
              <label className="text-xs text-white/70" htmlFor="demo-role">Voir l&apos;application en tant que</label>
              <select id="demo-role" name="role" defaultValue={staff.role} className="rounded-md bg-white/10 px-2 py-1 text-sm text-white [&>option]:text-ink">
                {Object.entries(ROLE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
              <button className="rounded-md bg-white/15 px-2 py-1 text-xs font-semibold hover:bg-white/25">Changer de rôle</button>
            </form>
          )}
        <Link href="/notifications" data-bell className={`mb-4 flex items-center justify-between rounded-lg px-3 py-2 text-sm ${critical ? "bg-danger text-white" : "bg-white/10 text-white/90"}`}>
          <span>{critical ? tr("app.critique") : tr("app.alertes")}</span>
          <span className="rounded-full bg-white/20 px-2 text-xs font-bold">{unread ?? 0}</span>
        </Link>
        <nav className="flex flex-1 flex-col gap-1">
          {NAV.filter((n) => n.roles.includes(staff.role)).map((n) => (
            <NavLink key={n.href} href={n.href}>
              <span className="w-5 text-center" aria-hidden>{n.icon}</span>
              {label(n)}
            </NavLink>
          ))}
        </nav>
        <div className="border-t border-white/15 px-2 pt-4 text-sm">
          <div className="truncate font-semibold">{staff.full_name}</div>
          <div className="text-xs text-white/60">{ROLE_LABEL[staff.role]}</div>
          <Link href="/compte/securite" className="mt-2 block text-xs text-white/70 underline hover:text-white">{tr("app.compte")}</Link>
          <LangSwitch lang={lang} back="/" only={["fr", "en"]} className="mt-2 text-xs text-white/80" />
          <form action={signOut}>
            <button className="mt-3 text-xs text-white/70 underline hover:text-white">{tr("app.deconnexion")}</button>
          </form>
        </div>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="no-print flex items-center justify-between border-b border-line bg-surface px-4 py-3 md:hidden">
          <span className="font-bold">{staff.clinic.name}</span>
          <details className="relative">
            <summary className="cursor-pointer list-none rounded-lg border border-line px-3 py-1 text-sm">{tr("app.menu")}</summary>
            <nav className="absolute right-0 z-10 mt-2 flex w-56 flex-col gap-1 rounded-lg bg-primary-strong p-2 shadow-lg">
              {NAV.filter((n) => n.roles.includes(staff.role)).map((n) => (
                <NavLink key={n.href} href={n.href}>{label(n)}</NavLink>
              ))}
              {staff.clinic.is_demo && (
                <form action={switchDemoRole} className="flex gap-1 px-3 py-2">
                  <select name="role" defaultValue={staff.role} className="min-w-0 flex-1 rounded-md bg-white/10 px-2 py-1 text-sm text-white [&>option]:text-ink">
                    {Object.entries(ROLE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                  </select>
                  <button className="rounded-md bg-white/15 px-2 text-xs font-semibold text-white">OK</button>
                </form>
              )}
              <form action={signOut}><button className="px-3 py-2 text-left text-sm text-white/80">{tr("app.deconnexion")}</button></form>
            </nav>
          </details>
        </header>
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 md:px-8 md:py-8">
          {staff.clinic.is_demo && <div className="no-print mb-4 rounded-lg bg-warn-soft px-3 py-2 text-sm text-warn">Établissement de démonstration : toutes les données sont fictives. Rôle affiché : <b>{ROLE_LABEL[staff.role]}</b>.</div>}<OfflineStatus />
          {mci && <a href="/urgences/plan-blanc" className="no-print mb-4 block rounded-lg bg-red-600 px-3 py-2 text-sm font-semibold text-white" data-bandeau-plan-blanc>PLAN BLANC EN COURS — {mci.code} : {mci.title}. Rejoignez votre poste ; consignes et rappel du personnel →</a>}
          {children}</main>
        <HelpPanel onOpen={markStep.bind(null, "aide")} labels={{ open: tr("app.aide"), close: tr("app.fermer"), path: tr("app.parcours") }} />
      </div>
    </div>
  );
}
