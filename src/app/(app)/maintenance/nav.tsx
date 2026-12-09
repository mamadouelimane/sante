import Link from "next/link";
import { cx } from "@/components/ui";

/** Rubriques de la maintenance et des services techniques (seuls les écrans livrés sont affichés). */
const GROUPS: { label: string; tabs: [string, string][] }[] = [
  { label: "Interventions", tabs: [["/maintenance", "Tableau de bord"], ["/maintenance/planning", "Planning des techniciens"], ["/maintenance/signaler", "Signaler une panne"]] },
  { label: "Parc", tabs: [["/maintenance/equipements", "Équipements"], ["/maintenance/atelier", "Atelier biomédical"], ["/maintenance/renouvellement", "Renouvellement"], ["/maintenance/materiovigilance", "Matériovigilance"]] },
  { label: "Préventif et contrôles", tabs: [["/maintenance/echeancier", "Échéancier préventif"], ["/maintenance/controles", "Contrôles réglementaires"], ["/maintenance/rondes", "Rondes techniques"]] },
  { label: "Énergie et fluides", tabs: [["/maintenance/energie", "Compteurs et coupures"]] },
  { label: "Pilotage", tabs: [["/maintenance/indicateurs", "Indicateurs"], ["/maintenance/contrats", "Contrats"], ["/maintenance/pieces", "Pièces détachées"]] },
];
/** Écrans livrés (les autres rubriques apparaissent au fur et à mesure des lots). */
const READY = new Set(["/maintenance/atelier", "/maintenance", "/maintenance/signaler", "/maintenance/equipements", "/maintenance/echeancier", "/maintenance/contrats", "/maintenance/pieces", "/maintenance/indicateurs", "/maintenance/renouvellement", "/maintenance/controles", "/maintenance/energie", "/maintenance/rondes", "/maintenance/planning", "/maintenance/materiovigilance"]);
const built = (href: string) => READY.has(href);

export function MaintenanceNav({ current }: { current: string }) {
  const groups = GROUPS.map((g) => ({ ...g, tabs: g.tabs.filter(([h]) => built(h)) })).filter((g) => g.tabs.length);
  const group = groups.find((g) => g.tabs.some(([h]) => h === current)) ?? groups[0];
  return (
    <nav className="mb-6 print:hidden" data-maintenance-nav>
      <div className="flex gap-1 overflow-x-auto rounded-lg bg-primary-soft p-1">
        {groups.map((g) => <Link key={g.label} href={g.tabs[0][0]} className={cx("whitespace-nowrap rounded-md px-3 py-1.5 text-sm font-semibold", g === group ? "bg-surface text-primary shadow-sm" : "text-muted hover:text-ink")}>{g.label}</Link>)}
      </div>
      <div className="mt-2 flex gap-1 overflow-x-auto border-b border-line">
        {group.tabs.map(([href, label]) => <Link key={href} href={href} className={cx("whitespace-nowrap border-b-2 px-4 py-2 text-sm font-semibold", href === current ? "border-primary text-primary" : "border-transparent text-muted hover:text-ink")}>{label}</Link>)}
      </div>
    </nav>
  );
}
