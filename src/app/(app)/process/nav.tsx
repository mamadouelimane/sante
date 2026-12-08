import Link from "next/link";
import { cx } from "@/components/ui";

export function ProcessNav({ current, unread }: { current: string; unread?: number }) {
  const tabs: [string, string][] = [["/process", "Cartographie des processus"], ["/process/coordination", "Coordination"], ["/process/documents", "Procédures et documents"], ["/process/documents?vue=a-lire", `À lire${unread ? ` (${unread})` : ""}`]];
  return (
    <div className="mb-6 flex gap-1 overflow-x-auto border-b border-line print:hidden">
      {tabs.map(([href, label]) => (
        <Link key={href} href={href} className={cx("whitespace-nowrap border-b-2 px-4 py-2 text-sm font-semibold", href === current ? "border-primary text-primary" : "border-transparent text-muted hover:text-ink")}>{label}</Link>
      ))}
    </div>
  );
}
