import Link from "next/link";
import { cx } from "@/components/ui";

const TABS = [["/rh", "Tableau de bord"], ["/rh/personnel", "Personnel"], ["/rh/planning", "Planning et gardes"], ["/rh/pointage", "Pointage"], ["/rh/recrutement", "Recrutement"], ["/rh/evaluations", "Évaluations"], ["/rh/stagiaires", "Stagiaires"], ["/rh/remplacements", "Remplacements"], ["/rh/conges", "Congés et absences"], ["/rh/paie", "Paie"], ["/rh/registre", "Registre des professionnels"], ["/rh/habilitations", "Habilitations"], ["/formation-continue?vue=conformite", "Formation continue"], ["/rh/parametres", "Paramètres de paie"]] as const;

export function HrNav({ current }: { current: string }) {
  return (
    <div className="mb-6 flex gap-1 overflow-x-auto border-b border-line print:hidden">
      {TABS.map(([href, label]) => (
        <Link key={href} href={href} className={cx("whitespace-nowrap border-b-2 px-4 py-2 text-sm font-semibold", href === current ? "border-primary text-primary" : "border-transparent text-muted hover:text-ink")}>{label}</Link>
      ))}
    </div>
  );
}
