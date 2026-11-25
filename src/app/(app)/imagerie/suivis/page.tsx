import Link from "next/link";
import { Badge, Input, LinkButton, Notice, PageHeader, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, dateTimeFr, fullName } from "@/lib/format";
import { FOLLOWUP_STATUS } from "@/lib/imaging-safety";
import { followupStatus, runRelances } from "../safety-actions";

export const metadata = { title: "Suivis et résultats critiques d'imagerie" };
export const dynamic = "force-dynamic";

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requireRole(["admin", "medecin", "imagerie", "direction"]);
  const sp = await searchParams;
  const supabase = await createClient();
  const today = new Date().toISOString().slice(0, 10);
  const [{ data: fups }, { data: calls }] = await Promise.all([
    supabase.from("imaging_followups").select("id, recommendation, due_on, status, note, relanced_at, order:imaging_orders!imaging_followups_order_id_fkey(id, number, exam_name, rads_system, rads_category), patient:patients(id, first_name, last_name, file_number)")
      .in("status", sp.vue === "tous" ? ["a_programmer", "programme", "fait", "non_necessaire"] : ["a_programmer"]).order("due_on").limit(300),
    supabase.from("imaging_critical_calls").select("id, detail, detected_at, escalated_at, order_id, patient:patients(first_name, last_name, file_number)").eq("status", "a_appeler").order("detected_at"),
  ]);
  type P = { id: string; first_name: string; last_name: string; file_number: string };
  type O = { id: string; number: string; exam_name: string; rads_system: string | null; rads_category: string | null };
  return (
    <>
      <PageHeader title="Suivi des recommandations" subtitle="Aucune recommandation d'imagerie ne doit être perdue : relance à l'échéance, traçabilité de la décision"
        actions={<><form action={runRelances}><Submit variant="secondary">Lancer les relances</Submit></form><LinkButton variant="secondary" href={sp.vue === "tous" ? "/imagerie/suivis" : "/imagerie/suivis?vue=tous"}>{sp.vue === "tous" ? "À programmer" : "Tout l'historique"}</LinkButton><LinkButton variant="secondary" href="/imagerie">Imagerie</LinkButton></>} />
      {sp.ok && <Notice tone="ok">Suivi mis à jour.</Notice>}
      {sp.relances && <Notice tone="ok"><span data-relances>{sp.relances}</span> relance(s) envoyée(s).</Notice>}
      {sp.erreur && <Notice tone="danger"><span data-erreur>{sp.erreur}</span></Notice>}
      {(calls ?? []).length > 0 && (
        <div className="mb-6 rounded-xl border border-danger bg-danger-soft p-4 text-sm" data-critiques-ouverts>
          <b>Résultats critiques non transmis ({(calls ?? []).length})</b>
          <ul className="mt-2 list-disc pl-5">{(calls ?? []).map((c) => <li key={c.id}><Link className="underline" href={`/imagerie/${c.order_id}`}>{fullName(c.patient as unknown as P)}</Link> · {c.detail} · depuis {dateTimeFr(c.detected_at)}{c.escalated_at ? " · relancé" : ""}</li>)}</ul>
        </div>
      )}
      <Table head={["Échéance", "Patient", "Examen", "Recommandation", "Statut", ""]} empty="Aucun suivi en attente.">
        {(fups ?? []).map((u) => {
          const o = u.order as unknown as O, p = u.patient as unknown as P;
          return (
            <tr key={u.id} data-followup={u.status}>
              <Td><span className={u.status === "a_programmer" && u.due_on <= today ? "font-semibold text-danger" : ""}>{dateFr(u.due_on)}</span></Td>
              <Td><Link className="text-primary" href={`/patients/${p.id}`}>{fullName(p)}</Link><div className="text-xs text-muted">{p.file_number}</div></Td>
              <Td><Link className="text-primary" href={`/imagerie/${o.id}`}>{o.number}</Link> · {o.exam_name}{o.rads_system && <div><Badge>{o.rads_system} {o.rads_category}</Badge></div>}</Td>
              <Td>{u.recommendation}{u.note && <div className="text-xs text-muted">{u.note}</div>}</Td>
              <Td><Badge tone={FOLLOWUP_STATUS[u.status].tone}>{FOLLOWUP_STATUS[u.status].label}</Badge>{u.relanced_at && <div className="text-xs text-muted">relancé {dateFr(u.relanced_at)}</div>}</Td>
              <Td>{u.status === "a_programmer" && (
                <form action={followupStatus.bind(null, u.id)} className="flex flex-wrap items-center gap-1">
                  <select name="status" className="rounded-lg border border-line px-2 py-1 text-xs"><option value="programme">Programmé</option><option value="fait">Fait</option><option value="non_necessaire">Non nécessaire</option></select>
                  <Input name="note" placeholder="Note" className="h-8 w-32 text-xs" />
                  <Submit variant="ghost" pendingText="…">OK</Submit>
                </form>)}</Td>
            </tr>
          );
        })}
      </Table>
    </>
  );
}
