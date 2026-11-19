import Link from "next/link";
import { Button, Card, Field, Input, PageHeader, Stat, Table, Td } from "@/components/ui";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, fullName } from "@/lib/format";
import { FP_METHOD } from "@/lib/fp";

export const metadata = { title: "Planification familiale" };
type R = { visites: number; nouvelles: number; par_methode: { method: string; nouvelles: number; renouvellements: number; quantite: number; cap: number }[]; cap: number; post_partum: number; jeunes: number; utilisatrices_actives: number; perdues_de_vue: number };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requireRole(["admin", "medecin", "infirmier", "direction"]);
  const sp = await searchParams;
  const now = new Date();
  const from = /^\d{4}-\d{2}-\d{2}$/.test(sp.du ?? "") ? sp.du : new Date(now.getFullYear(), now.getMonth(), 1).toISOString().slice(0, 10);
  const to = /^\d{4}-\d{2}-\d{2}$/.test(sp.au ?? "") ? sp.au : now.toISOString().slice(0, 10);
  const supabase = await createClient();
  const [{ data }, { data: last }] = await Promise.all([
    supabase.rpc("fp_report", { p_from: from, p_to: to }),
    supabase.from("fp_visits").select("patient_id, visit_date, kind, method, next_visit, created_at, patient:patients(first_name, last_name, file_number, phone)").order("visit_date", { ascending: false }).order("created_at", { ascending: false }).limit(2000),
  ]);
  const r = data as R;
  type L = { patient_id: string; visit_date: string; kind: string; method: string | null; next_visit: string | null; patient: { first_name: string; last_name: string; file_number: string; phone: string | null } | null };
  const latest = new Map<string, L>();
  for (const v of (last ?? []) as unknown as L[]) if (!latest.has(v.patient_id)) latest.set(v.patient_id, v);
  const limit = new Date(Date.now() - 14 * 86_400_000).toISOString().slice(0, 10);
  const lost = [...latest.values()].filter((v) => v.kind !== "arret" && v.kind !== "conseil" && v.next_visit && v.next_visit < limit).sort((a, b) => a.next_visit!.localeCompare(b.next_visit!));
  return (
    <>
      <PageHeader title="Planification familiale" subtitle="Registre, rapport mensuel et relance des perdues de vue" actions={<Link className="text-sm text-primary" href="/maternite">Mère et enfant</Link>} />
      <form className="mb-3 flex flex-wrap items-end gap-2">
        <Field label="Du"><Input type="date" name="du" defaultValue={from} /></Field>
        <Field label="Au"><Input type="date" name="au" defaultValue={to} /></Field>
        <Button variant="secondary">Afficher</Button>
      </form>
      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4" data-pf-rapport>
        <Stat label="Visites" value={r.visites} hint={`${r.nouvelles} nouvelles utilisatrices`} />
        <Stat label="Couple-années de protection" value={<span data-cap={r.cap}>{String(r.cap).replace(".", ",")}</span>} hint="facteurs de conversion USAID" />
        <Stat label="Utilisatrices actives" value={r.utilisatrices_actives} hint={`${r.post_partum} en post-partum · ${r.jeunes} de moins de 25 ans`} />
        <Stat label="Perdues de vue" value={<span data-perdues={r.perdues_de_vue}>{r.perdues_de_vue}</span>} hint="rendez-vous dépassé de plus de 14 jours" />
      </div>
      <Card title="Rapport par méthode" className="mb-4">
        <Table head={["Méthode", "Nouvelles", "Renouvellements", "Quantité remise", "CAP"]} empty="Aucune visite sur la période.">
          {r.par_methode.map((m) => <tr key={m.method} data-methode={m.method}><Td>{FP_METHOD[m.method]?.label ?? m.method}</Td><Td>{m.nouvelles}</Td><Td>{m.renouvellements}</Td><Td>{m.quantite}</Td><Td>{String(m.cap).replace(".", ",")}</Td></tr>)}
        </Table>
      </Card>
      <Card title="Perdues de vue à relancer">
        <Table head={["Cliente", "Téléphone", "Méthode", "Rendez-vous manqué"]} empty="Aucune perdue de vue.">
          {lost.map((v) => (
            <tr key={v.patient_id} data-perdue={v.patient?.file_number}>
              <Td><Link className="font-semibold text-primary" href={`/patients/${v.patient_id}/planification`}>{fullName(v.patient)}</Link><div className="text-xs text-muted">{v.patient?.file_number}</div></Td>
              <Td>{v.patient?.phone ?? "—"}</Td><Td>{v.method ? FP_METHOD[v.method]?.label : "—"}</Td><Td className="text-danger">{dateFr(v.next_visit!)}</Td>
            </tr>
          ))}
        </Table>
      </Card>
    </>
  );
}
