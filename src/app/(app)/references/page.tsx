import Link from "next/link";
import { Badge, LinkButton, PageHeader, Stat, Table, Td, cx } from "@/components/ui";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateTimeFr } from "@/lib/format";
import { REF_RECEIVE, REF_SEND, REF_STATUS, REF_VIEW, type Snapshot } from "@/lib/referrals";

export const metadata = { title: "Références" };

type R = { id: string; number: number; direction: string; urgency: string; reason: string; facility_name: string; referred_at: string; status: string; counter_at: string | null;
  source_referral_id: string | null; target_referral_id: string | null; patient_snapshot: Snapshot; patient: { id: string; first_name: string; last_name: string; file_number: string } | null };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(REF_VIEW);
  const sp = await searchParams;
  const sens = sp.sens === "entrante" ? "entrante" : "sortante";
  const supabase = await createClient();
  const [{ data }, { count: toReceive }, { count: waitingCounter }, { count: toAnswer }] = await Promise.all([
    supabase.from("referrals").select("id, number, direction, urgency, reason, facility_name, referred_at, status, counter_at, source_referral_id, target_referral_id, patient_snapshot, patient:patients(id, first_name, last_name, file_number)")
      .eq("direction", sens).order("referred_at", { ascending: false }).limit(300),
    supabase.from("referrals").select("id", { count: "exact", head: true }).eq("direction", "entrante").eq("status", "envoyee"),
    supabase.from("referrals").select("id", { count: "exact", head: true }).eq("direction", "sortante").in("status", ["envoyee", "recue", "prise_en_charge"]),
    supabase.from("referrals").select("id", { count: "exact", head: true }).eq("direction", "entrante").in("status", ["recue", "prise_en_charge"]),
  ]);
  const list = (data ?? []) as unknown as R[];
  const tab = (k: string, l: string) => <Link href={`/references?sens=${k}`} className={cx("-mb-px whitespace-nowrap border-b-2 px-4 py-2 text-sm font-semibold", sens === k ? "border-primary text-primary" : "border-transparent text-muted")}>{l}</Link>;

  return (
    <>
      <PageHeader title="Références et contre-références" subtitle="Patients adressés à d'autres établissements, et patients qui nous sont adressés"
        actions={<>
          {can(staff, REF_RECEIVE) && <LinkButton variant="secondary" href="/references/nouvelle?sens=entrante">Enregistrer une référence reçue</LinkButton>}
          {can(staff, REF_SEND) && <LinkButton href="/references/nouvelle">Référer un patient</LinkButton>}
        </>} />
      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <Stat label="Patients annoncés à accueillir" value={toReceive ?? 0} />
        <Stat label="Contre-références à rédiger" value={toAnswer ?? 0} hint="patients reçus, suite à renvoyer" />
        <Stat label="Contre-références attendues" value={waitingCounter ?? 0} hint="patients que nous avons référés" />
      </div>
      <div className="mb-4 flex gap-1 border-b border-line">{tab("sortante", "Envoyées")}{tab("entrante", "Reçues")}</div>
      <Table head={["N°", "Date", "Patient", sens === "sortante" ? "Vers" : "De", "Motif", "Statut"]} empty="Aucune référence.">
        {list.map((r) => {
          const s = r.patient_snapshot ?? {};
          return (
            <tr key={r.id} data-ref={r.number} className={r.urgency === "urgente" && r.status === "envoyee" ? "bg-danger-soft" : ""}>
              <Td><Link prefetch={false} className="font-semibold text-primary" href={`/references/${r.id}`}>{r.number}</Link>{r.urgency === "urgente" && <div><Badge tone="danger">Urgente</Badge></div>}</Td>
              <Td>{dateTimeFr(r.referred_at)}</Td>
              <Td>{r.patient ? <Link prefetch={false} className="text-primary" href={`/patients/${r.patient.id}`}>{r.patient.first_name} {r.patient.last_name}</Link> : `${s.first_name ?? ""} ${s.last_name ?? ""}`}
                <div className="text-xs text-muted">{r.patient?.file_number ?? (s.file_number ? `dossier d'origine ${s.file_number}` : "")}</div></Td>
              <Td>{r.facility_name}{(r.source_referral_id || r.target_referral_id) && <div className="text-xs text-ok">via la plateforme</div>}</Td>
              <Td className="max-w-xs">{r.reason}</Td>
              <Td><Badge tone={REF_STATUS[r.status]?.tone}>{REF_STATUS[r.status]?.label}</Badge></Td>
            </tr>
          );
        })}
      </Table>
    </>
  );
}
