import Link from "next/link";
import { Badge, LinkButton, PageHeader, Table, Td, cx } from "@/components/ui";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateTimeFr, fullName } from "@/lib/format";
import { LAB_STATUS } from "@/lib/labels";
import { LAB_ROLES } from "@/lib/types";

export const metadata = { title: "Laboratoire" };
const TABS = [
  { key: "a-faire", label: "À traiter", statuses: ["demandee", "prelevee", "resultats"] },
  { key: "validees", label: "Validées", statuses: ["validee"] },
  { key: "toutes", label: "Toutes", statuses: ["demandee", "prelevee", "resultats", "validee", "annulee"] },
];

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(LAB_ROLES);
  const sp = await searchParams;
  const tab = TABS.find((t) => t.key === sp.vue) ?? TABS[0];
  const supabase = await createClient();
  const { data } = await supabase.from("lab_orders")
    .select("id, status, created_at, patient:patients(id, first_name, last_name, file_number), doctor:profiles(full_name), items:lab_order_items(test_name)")
    .in("status", tab.statuses).order("created_at", { ascending: tab.key === "a-faire" }).limit(100);
  type O = { id: string; status: string; created_at: string; patient: { id: string; first_name: string; last_name: string; file_number: string } | null; doctor: { full_name: string } | null; items: { test_name: string }[] };

  return (
    <>
      <PageHeader title="Laboratoire" subtitle="Demandes d'examens, saisie et validation des résultats"
        actions={can(staff, ["admin", "labo", "medecin"]) ? <div className="flex gap-2">
          {can(staff, ["admin", "labo"]) && <LinkButton variant="secondary" href="/labo/automates">Automates</LinkButton>}<LinkButton variant="secondary" href="/labo/microbiologie">Microbiologie</LinkButton><LinkButton variant="secondary" href="/labo/antibiogramme">Antibiogramme</LinkButton>
          <LinkButton variant="secondary" href="/labo/qualite">Contrôle qualité</LinkButton>
          <LinkButton variant="secondary" href="/labo/tournee">Tournée de prélèvements</LinkButton>
          {can(staff, ["admin", "labo"]) && <LinkButton variant="secondary" href="/labo/reception">Réception des tubes</LinkButton>}
          {can(staff, ["admin", "labo"]) && <LinkButton variant="secondary" href="/labo/paillasse">Paillasse</LinkButton>}
          {can(staff, ["admin", "labo"]) && <LinkButton variant="secondary" href="/labo/sous-traitance">Sous-traitance</LinkButton>}
          {can(staff, ["admin", "labo"]) && <LinkButton variant="secondary" href="/labo/serotheque">Sérothèque</LinkButton>}
          {can(staff, ["admin", "labo"]) && <LinkButton variant="secondary" href="/labo/reactifs">Réactifs</LinkButton>}
          <LinkButton variant="secondary" href="/labo/anapath">Anatomie pathologique</LinkButton>
          {can(staff, ["admin", "labo"]) && <LinkButton variant="secondary" href="/labo/indicateurs">Indicateurs</LinkButton>}</div> : undefined} />
      {can(staff, ["admin", "labo", "medecin"]) && (
        <div className="mb-4"><LinkButton href="/labo/alertes-critiques" variant="secondary">Suivi des alertes critiques</LinkButton></div>
      )}
      <div className="mb-4 flex gap-1 border-b border-line">
        {TABS.map((t) => (
          <Link key={t.key} href={`?vue=${t.key}`} className={cx("border-b-2 px-4 py-2 text-sm font-semibold", t.key === tab.key ? "border-primary text-primary" : "border-transparent text-muted hover:text-ink")}>{t.label}</Link>
        ))}
      </div>
      <Table head={["Demandé le", "Patient", "Examens", "Prescripteur", "Statut"]} empty="Aucune demande.">
        {((data ?? []) as unknown as O[]).map((o) => (
          <tr key={o.id} className="hover:bg-bg/60">
            <Td><Link className="font-semibold text-primary" href={`/labo/${o.id}`}>{dateTimeFr(o.created_at)}</Link></Td>
            <Td>{fullName(o.patient)}<div className="text-xs text-muted">{o.patient?.file_number}</div></Td>
            <Td>{o.items.map((i) => i.test_name).join(", ")}</Td>
            <Td>{o.doctor?.full_name ?? "—"}</Td>
            <Td><Badge tone={LAB_STATUS[o.status]?.tone}>{LAB_STATUS[o.status]?.label}</Badge></Td>
          </tr>
        ))}
      </Table>
    </>
  );
}
