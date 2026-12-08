import Link from "next/link";
import { cx } from "@/components/ui";

export function PurchasingNav({ current, full, showIssues = false }: { current: string; full: boolean; showIssues?: boolean }) {
  const tabs = full
    ? [["/achats", "Tableau de bord"], ["/achats/demandes", "Demandes"], ["/achats/commandes", "Bons de commande"], ...(showIssues ? [["/achats/ecarts", "Écarts fournisseurs"]] : []), ["/achats/fournisseurs", "Fournisseurs"], ["/achats/marches", "Marchés publics"], ["/achats/inventaires", "Inventaires"]]
    : [["/achats/demandes", "Mes demandes d'achat"]];
  return (
    <div className="mb-6 flex gap-1 overflow-x-auto border-b border-line print:hidden">
      {tabs.map(([href, label]) => (
        <Link key={href} href={href} className={cx("whitespace-nowrap border-b-2 px-4 py-2 text-sm font-semibold", href === current ? "border-primary text-primary" : "border-transparent text-muted hover:text-ink")}>{label}</Link>
      ))}
    </div>
  );
}
