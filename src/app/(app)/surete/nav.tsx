import Link from "next/link";
import { cx } from "@/components/ui";

const TABS = [["/surete", "Gardiennage et rondes"], ["/surete/incidents", "Incidents"], ["/surete/acces", "Zones, badges et accès"], ["/surete/declarer", "Déclarer un incident"]];
export function SureteNav({ current }: { current: string }) {
  return (
    <div className="mb-6 flex gap-1 overflow-x-auto border-b border-line print:hidden">
      {TABS.map(([h, l]) => <Link key={h} href={h} className={cx("whitespace-nowrap border-b-2 px-4 py-2 text-sm font-semibold", h === current ? "border-primary text-primary" : "border-transparent text-muted hover:text-ink")}>{l}</Link>)}
    </div>
  );
}
