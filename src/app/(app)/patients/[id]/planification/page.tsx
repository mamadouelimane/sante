import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, Card, Field, Input, Notice, PageHeader, Select, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, getStaff } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { age, dateFr, fullName } from "@/lib/format";
import { FP_KIND, FP_METHOD } from "@/lib/fp";
import { addFpVisit } from "./actions";

export const metadata = { title: "Planification familiale" };

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  const { id } = await params;
  const sp = await searchParams;
  const staff = await getStaff();
  if (!can(staff, ["admin", "medecin", "infirmier", "direction"])) notFound();
  const supabase = await createClient();
  const [{ data: p }, { data: visits }] = await Promise.all([
    supabase.from("patients").select("id, first_name, last_name, file_number, birth_date, sex, phone").eq("id", id).maybeSingle(),
    supabase.from("fp_visits").select("id, visit_date, kind, method, quantity, postpartum, side_effects, stop_reason, next_visit, provider:profiles(full_name)").eq("patient_id", id).order("visit_date", { ascending: false }).order("created_at", { ascending: false }),
  ]);
  if (!p) notFound();
  type V = { id: string; visit_date: string; kind: string; method: string | null; quantity: number; postpartum: boolean; side_effects: string | null; stop_reason: string | null; next_visit: string | null; provider: { full_name: string } | null };
  const list = (visits ?? []) as unknown as V[];
  const current = list.find((v) => v.kind !== "conseil");
  const active = current && current.kind !== "arret";
  const late = active && current!.next_visit && current!.next_visit < new Date(Date.now() - 14 * 86_400_000).toISOString().slice(0, 10);
  const write = can(staff, ["admin", "medecin", "infirmier"]);
  const a = age(p.birth_date);
  return (
    <>
      <PageHeader title="Planification familiale" subtitle={`${fullName(p)} · ${p.file_number}${a !== null ? ` · ${a} ans` : ""}${p.phone ? ` · ${p.phone}` : ""}`}
        actions={<Link className="text-sm text-primary" href={`/patients/${id}`}>Dossier patient</Link>} />
      {sp.ok && <Notice tone="ok">Visite enregistrée{sp.rdv ? ` : prochain rendez-vous le ${dateFr(sp.rdv)}` : ""}.</Notice>}
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      <div className="mb-4 flex flex-wrap gap-2" data-pf-statut={active ? (late ? "perdue" : "active") : "aucune"}>
        {active ? <Badge tone={late ? "danger" : "ok"}>{FP_METHOD[current!.method!]?.label}{current!.next_visit ? ` · prochain rendez-vous le ${dateFr(current!.next_visit)}` : ""}{late ? " · rendez-vous manqué" : ""}</Badge> : <Badge>Aucune méthode en cours</Badge>}
      </div>
      {write && (
        <Card title="Nouvelle visite" className="mb-4">
          <form action={addFpVisit.bind(null, id)} className="grid gap-3 sm:grid-cols-4">
            <Field label="Type"><Select name="kind" defaultValue={active ? "renouvellement" : "nouvelle"}>{Object.entries(FP_KIND).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Field>
            <Field label="Méthode"><Select name="method" defaultValue={current?.method ?? ""}><option value="">—</option>{Object.entries(FP_METHOD).map(([k, m]) => <option key={k} value={k}>{m.label}</option>)}</Select></Field>
            <Field label="Quantité remise"><Input type="number" name="quantity" min={0} defaultValue={1} /></Field>
            <Field label="Prochain rendez-vous" hint="Vide = calculé selon la méthode"><Input type="date" name="next_visit" /></Field>
            <Field label="Effets secondaires"><Input name="side_effects" placeholder="Saignements, céphalées…" /></Field>
            <Field label="Motif d'arrêt (si arrêt)"><Input name="stop_reason" placeholder="Désir de grossesse…" /></Field>
            <label className="flex items-end gap-2 pb-2 text-sm"><input type="checkbox" name="postpartum" value="1" /> Post-partum (moins d&apos;un an)</label>
            <div className="flex items-end"><Submit>Enregistrer</Submit></div>
          </form>
        </Card>
      )}
      <Card title="Historique">
        <Table head={["Date", "Visite", "Méthode", "Quantité", "Prochain RDV", "Observations"]} empty="Aucune visite de planification familiale.">
          {list.map((v) => (
            <tr key={v.id} data-pf={v.kind}>
              <Td>{dateFr(v.visit_date)}</Td><Td>{FP_KIND[v.kind]}{v.postpartum && <div className="text-xs text-info">post-partum</div>}</Td>
              <Td>{v.method ? FP_METHOD[v.method]?.label : "—"}</Td><Td>{v.method ? `${v.quantity} ${FP_METHOD[v.method]?.unit}` : "—"}</Td>
              <Td>{v.next_visit ? dateFr(v.next_visit) : "—"}</Td><Td className="text-sm">{[v.side_effects, v.stop_reason].filter(Boolean).join(" · ") || "—"}<div className="text-xs text-muted">{v.provider?.full_name}</div></Td>
            </tr>
          ))}
        </Table>
      </Card>
    </>
  );
}
