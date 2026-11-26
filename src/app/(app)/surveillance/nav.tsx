import Link from "next/link";
import { cx } from "@/components/ui";

export function SurveillanceNav({ current, edit }: { current: string; edit: boolean }) {
  const tabs = [["/surveillance", "Cas et alertes"], ["/surveillance/semaine", "Rapport hebdomadaire"], ["/surveillance/tendances", "Tendances et seuils"], ...(edit ? [["/surveillance/declarer", "Déclarer un cas"]] : [])];
  return (
    <div className="mb-6 flex gap-1 overflow-x-auto border-b border-line print:hidden">
      {tabs.map(([href, label]) => (
        <Link key={href} href={href} className={cx("whitespace-nowrap border-b-2 px-4 py-2 text-sm font-semibold", href === current ? "border-primary text-primary" : "border-transparent text-muted hover:text-ink")}>{label}</Link>
      ))}
    </div>
  );
}
