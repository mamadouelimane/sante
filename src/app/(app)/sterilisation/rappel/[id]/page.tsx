import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, Card, Field, Input, LinkButton, Notice, PageHeader, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateTimeFr, fullName } from "@/lib/format";
import { recallCycle } from "../../../hygiene/ipc-actions";

export const metadata = { title: "Rappel d'un cycle de stérilisation" };
export const dynamic = "force-dynamic";

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "technique", "infirmier", "medecin", "qualite"]);
  const { id } = await params; const sp = await searchParams;
  const supabase = await createClient();
  const { data: c } = await supabase.from("steril_cycles").select("*").eq("id", id).maybeSingle();
  if (!c) notFound();
  const { data: uses } = await supabase.from("steril_uses").select("id, used_at, set:steril_sets(code, name), patient:patients(id, first_name, last_name, file_number)").eq("cycle_id", id).order("used_at");
  return (
    <>
      <PageHeader title={`Cycle n° ${c.number} · ${c.autoclave}`} subtitle={`${c.program} · ${dateTimeFr(c.started_at)}`} actions={<LinkButton variant="secondary" href="/sterilisation">Stérilisation</LinkButton>} />
      {sp.ok && <Notice tone="warn">Cycle rappelé : {sp.ok} patient(s) exposé(s) signalé(s) aux médecins et à l&apos;équipe d&apos;hygiène.</Notice>}
      {sp.erreur && <Notice tone="danger"><span data-erreur>{sp.erreur}</span></Notice>}
      {c.recalled_at && <Notice tone="danger">Rappelé le {dateTimeFr(c.recalled_at)} : {c.recall_reason}</Notice>}
      <Card title={`Boîtes utilisées et patients exposés (${(uses ?? []).length})`} className="mb-6">
        <Table head={["Utilisée le", "Boîte", "Patient"]} empty="Aucune boîte de ce cycle n'a été utilisée.">
          {(uses ?? []).map((u) => { const p = u.patient as unknown as { id: string; first_name: string; last_name: string; file_number: string } | null; const s = u.set as unknown as { code: string; name: string };
            return <tr key={u.id} data-exposed><Td>{dateTimeFr(u.used_at)}</Td><Td>{s.code} · {s.name}</Td><Td>{p ? <Link className="text-primary" href={`/patients/${p.id}`}>{fullName(p)} ({p.file_number})</Link> : "—"}</Td></tr>; })}
        </Table>
      </Card>
      {c.status === "libere" && !c.recalled_at && can(staff, ["admin", "technique", "infirmier"]) && (
        <Card title="Rappeler ce cycle">
          <form action={recallCycle.bind(null, id)} className="flex flex-wrap items-end gap-2" data-recall-form>
            <Field label="Motif"><Input name="reason" placeholder="Indicateur biologique positif à 48 h" className="w-96" /></Field>
            <Submit>Rappeler et alerter</Submit>
          </form>
          <p className="mt-2 text-xs text-muted"><Badge tone="warn">Effet</Badge> Les boîtes encore stériles repartent en stérilisation ; chaque patient opéré avec une boîte du cycle est signalé.</p>
        </Card>
      )}
    </>
  );
}
