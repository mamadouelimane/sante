import Link from "next/link";
import { cx } from "@/components/ui";

export function CommNav({ current, team, unread }: { current: string; team: boolean; unread?: number }) {
  const tabs: [string, string][] = [["/communication", "Accueil"], ["/communication/messages", `Messagerie${unread ? ` (${unread})` : ""}`], ["/communication/reunions", "Réunions"],
    ["/communication/courrier", "Courrier"], ["/communication/notes", "Notes et informations"], ...(team ? [["/communication/externe", "Communication externe"] as [string, string]] : [])];
  return (
    <div className="mb-6 flex gap-1 overflow-x-auto border-b border-line print:hidden">
      {tabs.map(([href, label]) => (
        <Link key={href} href={href} className={cx("whitespace-nowrap border-b-2 px-4 py-2 text-sm font-semibold", href === current ? "border-primary text-primary" : "border-transparent text-muted hover:text-ink")}>{label}</Link>
      ))}
    </div>
  );
}
