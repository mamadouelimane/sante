import Link from "next/link";
import { cx } from "@/components/ui";

const TABS = [["/comptabilite", "Tableau de bord"], ["/comptabilite/ecritures", "Écritures"], ["/comptabilite/depenses", "Dépenses"], ["/comptabilite/balance", "Balance"],
  ["/comptabilite/grand-livre", "Grand livre"], ["/comptabilite/resultat", "Compte de résultat"], ["/comptabilite/etats", "États financiers"], ["/comptabilite/budget", "Budget"], ["/comptabilite/depense-publique", "Dépense publique"], ["/comptabilite/tresorerie", "Trésorerie"], ["/comptabilite/previsions", "Prévision 13 semaines"], ["/comptabilite/recouvrement", "Recouvrement"], ["/comptabilite/rapprochement", "Rapprochement"], ["/comptabilite/lettrage", "Lettrage"], ["/comptabilite/depreciations", "Créances douteuses"], ["/comptabilite/immobilisations", "Immobilisations"], ["/comptabilite/stocks", "Stocks"], ["/comptabilite/couts", "Coût par séjour"], ["/comptabilite/periodes", "Clôtures"], ["/comptabilite/exercices", "Exercices"], ["/comptabilite/consolidation", "Groupe"], ["/comptabilite/plan", "Plan comptable"]] as const;

export function AccountingNav({ current }: { current: string }) {
  return (
    <div className="mb-6 flex gap-1 overflow-x-auto border-b border-line">
      {TABS.map(([href, label]) => (
        <Link key={href} href={href} className={cx("whitespace-nowrap border-b-2 px-4 py-2 text-sm font-semibold", href === current ? "border-primary text-primary" : "border-transparent text-muted hover:text-ink")}>{label}</Link>
      ))}
    </div>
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
