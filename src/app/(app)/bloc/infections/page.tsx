import Link from "next/link";
import { Badge, Card, Input, LinkButton, Notice, PageHeader, Select, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, fullName } from "@/lib/format";
import { recordSsi } from "../safety-actions";

export const metadata = { title: "Infections du site opératoire" };
export const dynamic = "force-dynamic";
type F = { surgery_id: string; due_on: string; contacted_on: string | null; infection: boolean | null; depth: string | null; criteria: string | null;
  surgery: { number: number; procedure: string; ended_at: string; surgeon: { full_name: string } | null; patient: { first_name: string; last_name: string; file_number: string; phone: string | null } | null } | null };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requireRole(["admin", "medecin", "infirmier", "direction", "qualite"]);
  const sp = await searchParams;
  const supabase = await createClient();
  const sel = "surgery_id, due_on, contacted_on, infection, depth, criteria, surgery:surgeries(number, procedure, ended_at, surgeon:profiles!surgeries_surgeon_id_fkey(full_name), patient:patients(first_name, last_name, file_number, phone))";
  const [{ data: due }, { data: done }] = await Promise.all([
    supabase.from("ssi_followups").select(sel).is("contacted_on", null).order("due_on").limit(200),
    supabase.from("ssi_followups").select(sel).not("contacted_on", "is", null).order("contacted_on", { ascending: false }).limit(300),
  ]);
  const today = new Date().toISOString().slice(0, 10);
  const doneRows = (done ?? []) as unknown as F[];
  const bySurgeon = new Map<string, { n: number; inf: number }>();
  for (const r of doneRows) { const k = r.surgery?.surgeon?.full_name ?? "—"; const v = bySurgeon.get(k) ?? { n: 0, inf: 0 }; v.n++; if (r.infection) v.inf++; bySurgeon.set(k, v); }
  return (
    <>
      <PageHeader title="Surveillance des infections du site opératoire" subtitle="Chaque opéré est revu ou appelé à 30 jours (90 jours avec implant) ; critères CDC : superficielle, profonde, organe ou espace" actions={<LinkButton variant="secondary" href="/bloc/indicateurs">Indicateurs</LinkButton>} />
      {sp.ok && <Notice tone="ok">Suivi enregistré.</Notice>}
      {sp.erreur && <Notice tone="danger"><span data-erreur>{sp.erreur}</span></Notice>}
      <Card title={`Suivis à faire (${(due ?? []).length})`} className="mb-6">
        <Table head={["Patient", "Intervention", "Échéance", "Suivi"]} empty="Aucun suivi en attente.">
          {((due ?? []) as unknown as F[]).map((r) => (
            <tr key={r.surgery_id} data-ssi-due={r.due_on <= today ? "echu" : "a_venir"}>
              <Td className="text-sm">{r.surgery?.patient ? fullName(r.surgery.patient) : "—"}<div className="text-xs text-muted">{r.surgery?.patient?.phone ?? ""}</div></Td>
              <Td className="text-sm"><Link className="text-primary" href={`/bloc/${r.surgery_id}`}>{r.surgery?.procedure}</Link><div className="text-xs text-muted">{r.surgery?.surgeon?.full_name}</div></Td>
              <Td>{r.due_on <= today ? <Badge tone="warn">{dateFr(r.due_on)}</Badge> : dateFr(r.due_on)}</Td>
              <Td><form action={recordSsi.bind(null, r.surgery_id)} className="flex flex-wrap items-center gap-1 text-xs" data-ssi-form>
                <Select name="method" defaultValue="telephone" className="h-8 w-auto text-xs" aria-label="Moyen"><option value="telephone">Appel</option><option value="consultation">Consultation</option><option value="hospitalisation">Hospitalisation</option></Select>
                <label><input type="checkbox" name="infection" value="1" /> Infection</label>
                <Select name="depth" defaultValue="" className="h-8 w-auto text-xs" aria-label="Profondeur"><option value="">—</option><option value="superficielle">Superficielle</option><option value="profonde">Profonde</option><option value="organe_espace">Organe ou espace</option></Select>
                <Input name="criteria" placeholder="Critères (pus, germe…)" className="h-8 w-40 text-xs" aria-label="Critères" />
                <Submit variant="secondary" className="h-8 px-2 py-0 text-xs">Enregistrer</Submit></form></Td>
            </tr>))}
        </Table>
      </Card>
      <Card title="Taux d'infection par chirurgien (suivis faits)">
        <Table head={["Chirurgien", "Opérés suivis", "Infections", "Taux"]} empty="Aucun suivi fait.">
          {[...bySurgeon.entries()].map(([k, v]) => <tr key={k} data-ssi-rate><Td>{k}</Td><Td>{v.n}</Td><Td>{v.inf}</Td><Td>{Math.round((v.inf / v.n) * 1000) / 10} %</Td></tr>)}
        </Table>
      </Card>
    </>
  );
}
