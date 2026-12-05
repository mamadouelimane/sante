import Link from "next/link";
import { Badge, LinkButton, PageHeader, Stat, Table, Td, cx } from "@/components/ui";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateTimeFr, fullName, todayISO } from "@/lib/format";
import { IMAGING_STATUS, MODALITY } from "@/lib/labels";

export const metadata = { title: "Imagerie" };
const TABS = [
  { key: "a-faire", label: "À réaliser", statuses: ["demandee", "planifiee"] },
  { key: "a-interpreter", label: "À interpréter", statuses: ["realisee"] },
  { key: "validees", label: "Comptes rendus validés", statuses: ["validee"] },
  { key: "toutes", label: "Toutes", statuses: ["demandee", "planifiee", "realisee", "validee", "annulee"] },
];

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "medecin", "infirmier", "imagerie", "direction"]);
  const sp = await searchParams;
  const tab = TABS.find((t) => t.key === sp.vue) ?? TABS[0];
  const supabase = await createClient();
  const today = todayISO();
  const [{ data }, { count: urgent }, { count: toRead }, { count: doneToday }] = await Promise.all([
    supabase.from("imaging_orders")
      .select("id, number, exam_name, modality, urgency, status, scheduled_at, created_at, critical, patient:patients(id, first_name, last_name, file_number), requester:profiles!imaging_orders_requested_by_fkey(full_name)")
      .in("status", tab.statuses).order("urgency", { ascending: false }).order("created_at", { ascending: tab.key !== "validees" && tab.key !== "toutes" }).limit(200),
    supabase.from("imaging_orders").select("id", { count: "exact", head: true }).eq("urgency", "urgente").in("status", ["demandee", "planifiee", "realisee"]),
    supabase.from("imaging_orders").select("id", { count: "exact", head: true }).eq("status", "realisee"),
    supabase.from("imaging_orders").select("id", { count: "exact", head: true }).gte("performed_at", `${today}T00:00:00`),
  ]);
  type O = { id: string; number: string; exam_name: string; modality: string; urgency: string; status: string; scheduled_at: string | null; created_at: string; critical: boolean;
    patient: { id: string; first_name: string; last_name: string; file_number: string } | null; requester: { full_name: string } | null };
  return (
    <>
      <PageHeader title="Imagerie médicale" subtitle="Demandes, rendez-vous, réalisation, compte rendu et validation"
        actions={<>
          <LinkButton href="/imagerie/salles">Salles en temps réel</LinkButton>
          {can(staff, ["admin"]) && <LinkButton variant="secondary" href="/imagerie/catalogue">Catalogue et tarifs</LinkButton>}
          {can(staff, ["admin", "imagerie"]) && <LinkButton variant="secondary" href="/imagerie/pacs">PACS / DICOM</LinkButton>}
          <LinkButton variant="secondary" href="/imagerie/planning">Planning</LinkButton>
          {can(staff, ["admin", "medecin", "imagerie", "direction"]) && <LinkButton variant="secondary" href="/imagerie/suivis">Suivis</LinkButton>}
          <LinkButton variant="secondary" href="/imagerie/doses">Doses</LinkButton>
          {can(staff, ["admin", "medecin", "imagerie"]) && <LinkButton variant="secondary" href="/imagerie/irm">Sécurité IRM</LinkButton>}
          <LinkButton variant="secondary" href="/imagerie/qualite">Qualité des clichés</LinkButton>
          <LinkButton variant="secondary" href="/imagerie/indicateurs">Indicateurs</LinkButton>
          {can(staff, ["admin", "medecin", "infirmier"]) && <LinkButton href="/imagerie/nouvelle">+ Demande d&apos;examen</LinkButton>}
        </>} />
      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <Stat label="Urgences en cours" value={urgent ?? 0} />
        <Stat label="À interpréter" value={toRead ?? 0} />
        <Stat label="Réalisés aujourd'hui" value={doneToday ?? 0} />
      </div>
      <div className="mb-4 flex gap-1 overflow-x-auto border-b border-line">
        {TABS.map((t) => (
          <Link key={t.key} href={`?vue=${t.key}`} className={cx("whitespace-nowrap border-b-2 px-4 py-2 text-sm font-semibold", t.key === tab.key ? "border-primary text-primary" : "border-transparent text-muted hover:text-ink")}>{t.label}</Link>
        ))}
      </div>
      <Table head={["N°", "Patient", "Examen", "Rendez-vous", "Demandeur", "Statut"]} empty="Aucune demande.">
        {((data ?? []) as unknown as O[]).map((o) => (
          <tr key={o.id} className="hover:bg-bg/60" data-imaging={o.number}>
            <Td><Link className="font-semibold text-primary" href={`/imagerie/${o.id}`}>{o.number}</Link><div className="text-xs text-muted">{dateTimeFr(o.created_at)}</div></Td>
            <Td>{fullName(o.patient)}<div className="text-xs text-muted">{o.patient?.file_number}</div></Td>
            <Td>{o.exam_name}<div className="text-xs text-muted">{MODALITY[o.modality]}</div></Td>
            <Td>{o.scheduled_at ? dateTimeFr(o.scheduled_at) : "—"}</Td>
            <Td className="text-muted">{o.requester?.full_name ?? "—"}</Td>
            <Td>
              <div className="flex flex-wrap gap-1">
                {o.urgency === "urgente" && <Badge tone="danger">Urgent</Badge>}
                <Badge tone={IMAGING_STATUS[o.status]?.tone}>{IMAGING_STATUS[o.status]?.label}</Badge>
                {o.critical && <Badge tone="danger">Critique</Badge>}
              </div>
            </Td>
          </tr>
        ))}
      </Table>
    </>
  );
}
