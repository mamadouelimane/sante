import Link from "next/link";
import { cx } from "@/components/ui";

export function QualityNav({ current, full }: { current: string; full: boolean }) {
  const tabs = full
    ? [["/qualite", "Indicateurs"], ["/qualite/evenements", "Événements indésirables"], ["/qualite/audits", "Audits"], ["/qualite/plan-actions", "Plan d'actions"], ["/qualite/certification", "Certification"], ["/qualite/satisfaction", "Satisfaction des patients"], ["/qualite/reclamations", "Réclamations"], ["/process", "Processus et procédures"], ["/qualite/declarer", "Déclarer"]]
    : [["/qualite/declarer", "Déclarer un événement"], ["/qualite/evenements", "Mes déclarations"], ["/qualite/plan-actions", "Mes actions"], ["/process/documents", "Procédures"]];
  return (
    <div className="mb-6 flex gap-1 overflow-x-auto border-b border-line print:hidden">
      {tabs.map(([href, label]) => (
        <Link key={href} href={href} className={cx("whitespace-nowrap border-b-2 px-4 py-2 text-sm font-semibold", href === current ? "border-primary text-primary" : "border-transparent text-muted hover:text-ink")}>{label}</Link>
      ))}
    </div>
  );
}
