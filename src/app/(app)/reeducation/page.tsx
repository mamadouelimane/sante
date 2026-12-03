import Link from "next/link";
import { Badge, Card, Field, Input, Notice, PageHeader, Select, Table, Td, Textarea } from "@/components/ui";
import { Submit } from "@/components/submit";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, fullName } from "@/lib/format";
import { DEVICES, IMPAIRMENT, barthelLevel } from "@/lib/specialties";
import { addPlan } from "./actions";

export const metadata = { title: "Rééducation et handicap" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requireRole(["admin", "medecin", "infirmier", "direction", "qualite"]);
  const sp = await searchParams;
  const supabase = await createClient();
  const { data: plans } = await supabase.from("rehab_plans").select("id, condition, impairment, devices, status, started_on, equal_opportunity_card, patient:patients(first_name, last_name, file_number), ev:rehab_assessments(barthel, assessed_at)").order("started_on", { ascending: false }).limit(200);
  return (
    <>
      <PageHeader title="Rééducation et handicap" subtitle="Plans de rééducation, autonomie (indice de Barthel), aides techniques et carte d’égalité des chances" actions={<Link className="text-sm font-semibold text-primary" href="/reeducation/seances">Séances et agenda</Link>} />
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <Table head={["Patient", "Atteinte", "Début", "Autonomie (Barthel)", "Aides techniques", "État"]} empty="Aucun plan de rééducation.">
            {(plans ?? []).map((r) => {
              const p = r.patient as unknown as { first_name: string; last_name: string; file_number: string };
              const ev = ((r.ev ?? []) as { barthel: number; assessed_at: string }[]).sort((a, b) => a.assessed_at.localeCompare(b.assessed_at));
              const first = ev[0]?.barthel, last = ev[ev.length - 1]?.barthel;
              return (
                <tr key={r.id} data-plan={p.file_number}>
                  <Td><Link className="font-semibold text-primary" href={`/reeducation/${r.id}`}>{fullName(p)}</Link><div className="text-xs text-muted">{p.file_number}{r.equal_opportunity_card ? " · carte d’égalité des chances" : ""}</div></Td>
                  <Td>{r.condition}<div className="text-xs text-muted">{IMPAIRMENT[r.impairment]}</div></Td>
                  <Td>{dateFr(r.started_on)}</Td>
                  <Td>{last !== undefined ? <>{last}/100 <span className="text-xs text-muted">{barthelLevel(last)}{ev.length > 1 ? ` · ${last - first! >= 0 ? "+" : ""}${last - first!}` : ""}</span></> : "—"}</Td>
                  <Td className="text-xs">{(r.devices ?? []).join(", ") || "—"}</Td>
                  <Td><Badge tone={r.status === "en_cours" ? "info" : r.status === "objectifs_atteints" ? "ok" : "neutral"}>{r.status === "en_cours" ? "En cours" : r.status === "objectifs_atteints" ? "Objectifs atteints" : "Arrêté"}</Badge></Td>
                </tr>);
            })}
          </Table>
        </div>
        <Card title="Nouveau plan de rééducation">
          <form action={addPlan} className="flex flex-col gap-3">
            <Field label="Numéro de dossier"><Input name="file" required /></Field>
            <Field label="Affection"><Input name="condition" required placeholder="Hémiplégie droite après AVC" /></Field>
            <Field label="Type d’atteinte"><Select name="impairment">{Object.entries(IMPAIRMENT).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
            <Field label="Objectifs fonctionnels"><Textarea name="goals" rows={3} required placeholder="Marcher seul avec une canne sur 50 m ; s’habiller sans aide" /></Field>
            <fieldset className="flex flex-wrap gap-2 text-sm"><legend className="mb-1 font-medium">Aides techniques à prescrire</legend>{DEVICES.map((d) => <label key={d} className="flex items-center gap-1"><input type="checkbox" name="device" value={d} />{d}</label>)}</fieldset>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="card" value="1" />Dossier de carte d’égalité des chances à constituer</label>
            <Submit data-add-plan>Créer le plan</Submit>
          </form>
        </Card>
      </div>
    </>
  );
}
