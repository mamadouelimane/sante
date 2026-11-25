import { notFound } from "next/navigation";
import { Badge, Card, Field, Input, LinkButton, Notice, PageHeader, Select, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, dateTimeFr, fullName } from "@/lib/format";
import { CLASS, OUTCOME } from "@/lib/malnutrition";
import { addVisit, closeCase } from "../../actions";

export const metadata = { title: "Suivi nutritionnel de l'enfant" };
export const dynamic = "force-dynamic";
const OK: Record<string, string> = { ouvert: "Enfant classé et admis dans le programme.", visite: "Visite enregistrée.", clos: "Prise en charge close." };

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "medecin", "infirmier", "direction", "qualite"]);
  const { id } = await params;
  const sp = await searchParams;
  const supabase = await createClient();
  const { data: c } = await supabase.from("malnutrition_cases").select("*, patient:patients(id, first_name, last_name, file_number, sex)").eq("id", id).maybeSingle();
  if (!c) notFound();
  const { data: visits } = await supabase.from("malnutrition_visits").select("*").eq("case_id", id).order("visited_at");
  const p = c.patient as { id: string; first_name: string; last_name: string; file_number: string };
  const last = (visits ?? []).at(-1);
  const gain = last ? Math.round(((Number(last.weight_kg) - Number(c.weight_kg)) / Number(c.weight_kg)) * 1000) / 10 : 0;
  const care = can(staff, ["admin", "medecin", "infirmier"]) && c.status === "en_cours";
  return (
    <>
      <PageHeader title={fullName(p)} subtitle={`${p.file_number} · ${c.age_months} mois · admis le ${dateFr(c.opened_at)}`} actions={<><LinkButton variant="secondary" href={`/patients/${p.id}/courbes`}>Courbes de croissance</LinkButton><LinkButton variant="secondary" href="/pediatrie/malnutrition">Malnutrition</LinkButton></>} />
      {sp.ok && OK[sp.ok] && <Notice tone="ok">{OK[sp.ok]}</Notice>}
      {sp.erreur && <Notice tone="danger"><span data-erreur>{sp.erreur}</span></Notice>}
      <Card title="Classification" className="mb-6">
        <div className="flex flex-col gap-1 text-sm" data-classification={c.classification}>
          <p><Badge tone={CLASS[c.classification].tone}>{CLASS[c.classification].label}</Badge> <b>{OUTCOME[c.status]}</b></p>
          <p>{CLASS[c.classification].program}</p>
          <p className="text-muted">À l&apos;admission : {c.weight_kg} kg · PB {c.muac_mm ?? "—"} mm · z {c.whz ?? "—"} · œdèmes {c.oedema} · appétit {c.appetite}{c.complications ? ` · ${c.complications}` : ""}</p>
          {c.target_weight && <p data-target>Poids de sortie visé (+15 %) : <b>{c.target_weight} kg</b> · gain actuel {gain} %</p>}
          {c.close_note && <p>Clôture : {c.close_note}</p>}
        </div>
      </Card>
      <Card title="Suivi" className="mb-6">
        <Table head={["Date", "Poids", "PB", "Œdèmes", "Note"]}>
          {(visits ?? []).map((v) => <tr key={v.id} data-visit><Td>{dateTimeFr(v.visited_at)}</Td><Td>{v.weight_kg} kg</Td><Td>{v.muac_mm ?? "—"}</Td><Td>{v.oedema}</Td><Td>{v.note ?? ""}</Td></tr>)}
        </Table>
        {care && (
          <form action={addVisit.bind(null, id)} className="mt-4 flex flex-wrap items-end gap-2" data-visit-form>
            <Field label="Poids (kg)"><Input name="weight" inputMode="decimal" className="w-24" /></Field>
            <Field label="PB (mm)"><Input name="muac" inputMode="numeric" className="w-24" /></Field>
            <Field label="Œdèmes"><Select name="oedema" defaultValue="0">{["0", "+", "++", "+++"].map((o) => <option key={o} value={o}>{o === "0" ? "Aucun" : o}</option>)}</Select></Field>
            <Field label="Note"><Input name="note" className="w-64" /></Field>
            <Submit variant="secondary">Enregistrer la visite</Submit>
          </form>
        )}
      </Card>
      {care && (
        <Card title="Sortie du programme">
          <form action={closeCase.bind(null, id)} className="flex flex-wrap items-end gap-2" data-close-form>
            <Field label="Issue"><Select name="outcome">{["gueri", "abandon", "non_repondant", "transfere", "deces"].map((o) => <option key={o} value={o}>{OUTCOME[o]}</option>)}</Select></Field>
            <Field label="Précisions"><Input name="note" className="w-72" /></Field>
            <Submit variant="ghost">Clore</Submit>
          </form>
        </Card>
      )}
    </>
  );
}
