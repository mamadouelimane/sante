import Link from "next/link";
import { cx } from "@/components/ui";

const TABS = [["/maintenance", "Tableau de bord"], ["/maintenance/equipements", "Équipements"], ["/maintenance/echeancier", "Échéancier préventif"], ["/maintenance/contrats", "Contrats"], ["/maintenance/pieces", "Pièces détachées"], ["/maintenance/signaler", "Signaler une panne"]] as const;

export function MaintenanceNav({ current }: { current: string }) {
  return (
    <div className="mb-6 flex gap-1 overflow-x-auto border-b border-line">
      {TABS.map(([href, label]) => (
        <Link key={href} href={href} className={cx("whitespace-nowrap border-b-2 px-4 py-2 text-sm font-semibold", href === current ? "border-primary text-primary" : "border-transparent text-muted hover:text-ink")}>{label}</Link>
      ))}
    </div>
  );
}
