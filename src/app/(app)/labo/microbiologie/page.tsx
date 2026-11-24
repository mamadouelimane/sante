import Link from "next/link";
import { Badge, Card, Field, Input, Notice, PageHeader, Select, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, fullName } from "@/lib/format";
import { ANTIBIOTICS, ORGANISMS, SPECIMENS } from "@/lib/micro";
import { recordIsolate } from "./actions";

export const metadata = { title: "Microbiologie" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "labo", "medecin", "pharmacie", "direction", "qualite"]);
  const sp = await searchParams;
  const supabase = await createClient();
  const { data: rows } = await supabase.from("micro_isolates").select("id, specimen, organism, ward_kind, collected_on, patient:patients(first_name, last_name, file_number), sus:micro_susceptibility(antibiotic, result)").order("created_at", { ascending: false }).limit(40);
  return (
    <>
      <PageHeader title="Microbiologie" subtitle="Germes isolés et résultats de sensibilité aux antibiotiques" actions={<Link className="text-sm font-semibold text-primary" href="/labo/antibiogramme">Antibiogramme de l’hôpital →</Link>} />
      {sp.ok && <Notice tone="ok">Isolat enregistré.</Notice>}
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <Table head={["Prélevé le", "Patient", "Prélèvement", "Germe", "Résistances"]} empty="Aucun isolat enregistré.">
            {(rows ?? []).map((r) => {
              const sus = (r.sus ?? []) as { antibiotic: string; result: string }[];
              const res = sus.filter((s) => s.result === "R").map((s) => s.antibiotic);
              const p = r.patient as unknown as { first_name: string; last_name: string; file_number: string } | null;
              return (
                <tr key={r.id} data-isolate={r.organism}>
                  <Td>{dateFr(r.collected_on)}</Td><Td>{p ? fullName(p) : "—"}<div className="text-xs text-muted">{p?.file_number} · {r.ward_kind === "hospitalise" ? "hospitalisé" : "externe"}</div></Td>
                  <Td>{SPECIMENS[r.specimen]}</Td><Td className="italic">{r.organism}</Td>
                  <Td className="text-sm">{res.length ? <Badge tone="danger">R : {res.join(", ")}</Badge> : <Badge tone="ok">Aucune résistance testée</Badge>}<div className="text-xs text-muted">{sus.length} antibiotique(s) testé(s)</div></Td>
                </tr>);
            })}
          </Table>
        </div>
        {can(staff, ["admin", "labo"]) && (
          <Card title="Saisir un isolat">
            <form action={recordIsolate} className="flex flex-col gap-3">
              <Field label="Numéro de dossier du patient"><Input name="file" required /></Field>
              <Field label="Prélèvement"><Select name="specimen">{Object.entries(SPECIMENS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
              <Field label="Germe isolé"><Input name="organism" list="organisms" required /></Field>
              <datalist id="organisms">{ORGANISMS.map((o) => <option key={o} value={o} />)}</datalist>
              <Field label="Date du prélèvement"><Input name="collected" type="date" defaultValue={new Date().toISOString().slice(0, 10)} /></Field>
              <fieldset className="grid grid-cols-1 gap-1 text-sm">
                <legend className="mb-1 font-medium">Sensibilité (laisser vide si non testé)</legend>
                {ANTIBIOTICS.map((a, i) => (
                  <label key={a} className="flex items-center justify-between gap-2"><span>{a}</span>
                    <select name={`ab_${i}`} defaultValue="" className="rounded border border-line px-1 py-0.5" data-ab={a}><option value="">—</option><option value="S">S</option><option value="I">I</option><option value="R">R</option></select></label>))}
              </fieldset>
              <Submit data-save-isolate>Enregistrer</Submit>
            </form>
          </Card>)}
      </div>
    </>
  );
}
