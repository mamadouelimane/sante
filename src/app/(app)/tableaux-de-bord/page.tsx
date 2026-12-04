import Link from "next/link";
import { Card, PageHeader } from "@/components/ui";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Tableaux de bord de l'encadrement" };

export default async function Page() {
  const staff = await requireRole(["admin", "direction", "comptable", "medecin", "infirmier"]);
  const supabase = await createClient();
  const dir = can(staff, ["admin", "direction"]);
  const [{ data: mine }, { data: all }] = await Promise.all([
    supabase.rpc("my_departments"),
    dir ? supabase.from("departments").select("id, name, pole").eq("active", true).order("sort").order("name") : Promise.resolve({ data: [] }),
  ]);
  type D = { id: string; name: string; pole: string | null; is_head?: boolean };
  const own = (mine ?? []) as D[];
  const list = (dir ? all ?? [] : own) as D[];
  const poles = [...new Set(list.map((d) => d.pole ?? "Autres"))];
  return (
    <>
      <PageHeader title="Tableaux de bord de l'encadrement" subtitle="Chaque responsable voit les chiffres qui relèvent de sa décision, mis à jour en temps réel" />
      <div className="mb-8 grid gap-4 md:grid-cols-3">
        {dir && (
          <Link href="/tableaux-de-bord/direction-generale" className="rounded-[var(--radius-card)] border border-line bg-surface p-5 transition hover:border-primary" data-board="dg">
            <div className="text-lg font-semibold">Direction générale</div>
            <p className="mt-1 text-sm text-muted">L&apos;hôpital en un écran : situation du moment, indicateurs du mois face aux objectifs, tendances sur 12 mois et classement des services.</p>
          </Link>
        )}
        {can(staff, ["admin", "direction", "comptable"]) && (
          <Link href="/tableaux-de-bord/finances" className="rounded-[var(--radius-card)] border border-line bg-surface p-5 transition hover:border-primary" data-board="daf">
            <div className="text-lg font-semibold">Direction administrative et financière</div>
            <p className="mt-1 text-sm text-muted">Chiffre d&apos;affaires et recouvrement, encaissements par mode de paiement, créances par ancienneté, délais des organismes, recettes des services.</p>
          </Link>
        )}
        {dir && (
          <Link href="/tableaux-de-bord/objectifs" className="rounded-[var(--radius-card)] border border-line bg-surface p-5 transition hover:border-primary" data-board="objectifs">
            <div className="text-lg font-semibold">Objectifs de l&apos;année</div>
            <p className="mt-1 text-sm text-muted">Les cibles de l&apos;établissement et les objectifs de recettes de chaque service, qui servent de repère dans tous les tableaux de bord.</p>
          </Link>
        )}
        {(dir || list.length > 0) && (
          <Link href="/tableaux-de-bord/contrats" className="rounded-[var(--radius-card)] border border-line bg-surface p-5 transition hover:border-primary" data-board="contrats">
            <div className="text-lg font-semibold">Contrats d&apos;objectifs des services</div>
            <p className="mt-1 text-sm text-muted">Objectifs pondérés et moyens accordés à chaque service, double signature, relevés trimestriels et évaluation annuelle.</p>
          </Link>
        )}
      </div>
      <Card title={dir ? "Tableau de bord d'un service" : "Mes services"}>
        {list.length === 0 ? (
          <p className="text-sm text-muted" data-no-dept>Vous n&apos;êtes désigné chef de service ni major d&apos;aucun service. La direction vous désigne depuis la fiche du service.</p>
        ) : poles.map((p) => (
          <div key={p} className="mb-4 last:mb-0">
            <div className="mb-2 text-sm font-semibold text-primary">{p}</div>
            <div className="flex flex-wrap gap-2">
              {list.filter((d) => (d.pole ?? "Autres") === p).map((d) => (
                <Link key={d.id} href={`/tableaux-de-bord/service?id=${d.id}`} className="rounded-lg border border-line px-3 py-1.5 text-sm hover:border-primary" data-dept-link={d.name}>{d.name}</Link>
              ))}
            </div>
          </div>
        ))}
      </Card>
    </>
  );
}
