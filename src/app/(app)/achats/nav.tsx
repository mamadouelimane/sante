import Link from "next/link";
import { cx } from "@/components/ui";

export function PurchasingNav({ current, full, showIssues = false }: { current: string; full: boolean; showIssues?: boolean }) {
  const tabs = full
    ? [["/achats", "Tableau de bord"], ["/achats/demandes", "Demandes"], ["/achats/commandes", "Bons de commande"], ...(showIssues ? [["/achats/ecarts", "Écarts fournisseurs"]] : []), ["/achats/fournisseurs", "Fournisseurs"], ["/achats/marches", "Marchés publics"], ["/achats/inventaires", "Inventaires"]]
    : [["/achats/demandes", "Mes demandes d'achat"]];
  return (
    <nav aria-label="Navigation des achats" className="mb-6 flex min-w-0 max-w-full gap-1 overflow-x-auto overscroll-x-contain border-b border-line print:hidden">
      {tabs.map(([href, label]) => (
        <Link key={href} href={href} aria-current={href === current ? "page" : undefined} className={cx("whitespace-nowrap border-b-2 px-4 py-2 text-sm font-semibold", href === current ? "border-primary text-primary" : "border-transparent text-muted hover:text-ink")}>{label}</Link>
      ))}
    </nav>
  );
}
