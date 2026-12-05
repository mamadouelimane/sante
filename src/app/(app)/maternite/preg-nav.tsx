import Link from "next/link";
import { cx } from "@/components/ui";

/** Onglets d'une grossesse : suivi prénatal, travail, accouchement sûr, suites de couches. */
export function PregnancyNav({ id, current }: { id: string; current: "suivi" | "echographies" | "travail" | "accouchement" | "suites" }) {
  const tabs: [string, string, string][] = [["suivi", "Suivi prénatal", `/maternite/${id}`], ["echographies", "Échographies", `/maternite/${id}/echographies`], ["travail", "Travail", `/maternite/${id}/partogramme`],
    ["accouchement", "Accouchement sûr", `/maternite/${id}/accouchement`], ["suites", "Suites de couches", `/maternite/${id}/suites`]];
  return (
    <div className="mb-6 flex gap-1 overflow-x-auto border-b border-line print:hidden" data-preg-nav>
      {tabs.map(([k, l, h]) => <Link key={k} href={h} className={cx("whitespace-nowrap border-b-2 px-4 py-2 text-sm font-semibold", k === current ? "border-primary text-primary" : "border-transparent text-muted hover:text-ink")}>{l}</Link>)}
    </div>
  );
}
