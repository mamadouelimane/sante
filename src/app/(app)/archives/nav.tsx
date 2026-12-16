import Link from "next/link";
import { cx } from "@/components/ui";

export function ArchivesNav({ current, archivist }: { current: string; archivist: boolean }) {
  const tabs: [string, string][] = [["/archives", "Recherche"], ["/archives/dossiers-patients", "Dossiers patients"], ["/archives/versements", "Versements"], ["/archives/prets", "Prêts de dossiers"],
    ...(archivist ? [["/archives/electronique", "Archivage électronique"], ["/archives/eliminations", "Éliminations"], ["/archives/referentiel", "Plan de classement"]] as [string, string][] : [])];
  return (
    <div className="mb-6 flex gap-1 overflow-x-auto border-b border-line print:hidden">
      {tabs.map(([href, label]) => <Link key={href} href={href} className={cx("whitespace-nowrap border-b-2 px-4 py-2 text-sm font-semibold", href === current ? "border-primary text-primary" : "border-transparent text-muted hover:text-ink")}>{label}</Link>)}
    </div>
  );
}
