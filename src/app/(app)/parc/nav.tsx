import Link from "next/link";
import { cx } from "@/components/ui";

const TABS = [["/parc", "Véhicules"], ["/parc/missions", "Ordres de mission"], ["/parc/conducteurs", "Conducteurs"], ["/samu/ambulances", "Ambulances (régulation)"]];
export function FleetNav({ current }: { current: string }) {
  return (
    <div className="mb-6 flex gap-1 overflow-x-auto border-b border-line print:hidden">
      {TABS.map(([h, l]) => <Link key={h} href={h} className={cx("whitespace-nowrap border-b-2 px-4 py-2 text-sm font-semibold", h === current ? "border-primary text-primary" : "border-transparent text-muted hover:text-ink")}>{l}</Link>)}
    </div>
  );
}
