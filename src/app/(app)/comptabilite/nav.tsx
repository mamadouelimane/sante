import Link from "next/link";
import { cx } from "@/components/ui";

/** Navigation en rubriques, comme dans un logiciel de comptabilité : chaque rubrique ouvre ses écrans. */
const GROUPS: { label: string; tabs: [string, string][] }[] = [
  { label: "Saisie", tabs: [["/comptabilite", "Tableau de bord"], ["/comptabilite/saisie", "Saisie par journal"], ["/comptabilite/ecritures", "Écritures"], ["/comptabilite/depenses", "Dépenses"], ["/comptabilite/modeles", "Modèles et abonnements"]] },
  { label: "Tiers", tabs: [["/comptabilite/tiers", "Comptes de tiers"], ["/comptabilite/lettrage", "Lettrage"], ["/comptabilite/echeancier", "Échéancier et relances"], ["/comptabilite/recouvrement", "Recouvrement"], ["/comptabilite/depreciations", "Créances douteuses"]] },
  { label: "Éditions", tabs: [["/comptabilite/editions", "Éditions"], ["/comptabilite/interrogation", "Interrogation"], ["/comptabilite/balance", "Balance"], ["/comptabilite/grand-livre", "Grand livre"]] },
  { label: "États financiers", tabs: [["/comptabilite/etats", "Bilan et flux"], ["/comptabilite/resultat", "Compte de résultat"], ["/comptabilite/annexes", "Notes annexes"], ["/comptabilite/tva", "TVA"], ["/comptabilite/couts", "Coût par séjour"], ["/comptabilite/consolidation", "Groupe"]] },
  { label: "Trésorerie", tabs: [["/comptabilite/tresorerie", "Trésorerie"], ["/comptabilite/previsions", "Prévision 13 semaines"], ["/comptabilite/rapprochement", "Rapprochement"]] },
  { label: "Budget et patrimoine", tabs: [["/comptabilite/budget", "Budget"], ["/comptabilite/depense-publique", "Dépense publique"], ["/comptabilite/immobilisations", "Immobilisations"], ["/comptabilite/immobilisations/inventaires", "Inventaires"], ["/comptabilite/immobilisations/rapprochement", "Rapprochement des actifs"], ["/comptabilite/stocks", "Stocks"]] },
  { label: "Audit et contrôle", tabs: [["/comptabilite/controle", "Audit et contrôle de gestion"]] },
  { label: "Clôture et paramètres", tabs: [["/comptabilite/periodes", "Clôtures"], ["/comptabilite/exercices", "Exercices"], ["/comptabilite/journaux", "Journaux"], ["/comptabilite/plan", "Plan comptable"], ["/comptabilite/import-export", "Import et export"]] },
];

export function AccountingNav({ current }: { current: string }) {
  const group = GROUPS.find((g) => g.tabs.some(([h]) => h === current)) ?? GROUPS[0];
  return (
    <nav className="mb-6 print:hidden" data-compta-nav>
      <div className="flex gap-1 overflow-x-auto rounded-lg bg-primary-soft p-1">
        {GROUPS.map((g) => (
          <Link key={g.label} href={g.tabs[0][0]} className={cx("whitespace-nowrap rounded-md px-3 py-1.5 text-sm font-semibold", g === group ? "bg-surface text-primary shadow-sm" : "text-muted hover:text-ink")}>{g.label}</Link>
        ))}
      </div>
      <div className="mt-2 flex gap-1 overflow-x-auto border-b border-line">
        {group.tabs.map(([href, label]) => (
          <Link key={href} href={href} className={cx("whitespace-nowrap border-b-2 px-4 py-2 text-sm font-semibold", href === current ? "border-primary text-primary" : "border-transparent text-muted hover:text-ink")}>{label}</Link>
        ))}
      </div>
    </nav>
  );
}

/** Sélecteur de période (du / au) commun aux états. */
export function PeriodForm({ du, au, extra }: { du: string; au: string; extra?: React.ReactNode }) {
  return (
    <form className="mb-4 flex flex-wrap items-end gap-3 print:hidden">
      <label className="flex flex-col gap-1 text-sm font-medium">Du<input type="date" name="du" defaultValue={du} className="rounded-lg border border-line px-3 py-2" /></label>
      <label className="flex flex-col gap-1 text-sm font-medium">Au<input type="date" name="au" defaultValue={au} className="rounded-lg border border-line px-3 py-2" /></label>
      {extra}
      <button className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-white">Afficher</button>
    </form>
  );
}
