import Link from "next/link";
import { cx } from "@/components/ui";

export function StoreNav({ current, keeper }: { current: string; keeper: boolean }) {
  const tabs = keeper
    ? [["/logistique", "Tableau de bord"], ["/logistique/demandes", "Demandes des services"], ["/logistique/articles", "Articles et stock"], ["/logistique/consommation", "Consommation par service"], ["/logistique/dotations", "Dotations des services"]]
    : [["/logistique/demandes", "Demandes de mon service"], ["/logistique/demandes/nouvelle", "Nouvelle demande"], ["/logistique/articles", "Catalogue du magasin"], ["/logistique/dotations", "Armoire du service"]];
  return (
    <div className="mb-6 flex gap-1 overflow-x-auto border-b border-line print:hidden">
      {tabs.map(([href, label]) => (
        <Link key={href} href={href} className={cx("whitespace-nowrap border-b-2 px-4 py-2 text-sm font-semibold", href === current ? "border-primary text-primary" : "border-transparent text-muted hover:text-ink")}>{label}</Link>
      ))}
    </div>
  );
}
