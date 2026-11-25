import { notFound } from "next/navigation";
import { Card, Field, Input, Notice, PageHeader, Select } from "@/components/ui";
import { Submit } from "@/components/submit";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { PRODUCT, URGENCY } from "@/lib/blood";
import { requestBlood } from "../actions";

export const metadata = { title: "Demande de produits sanguins" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requireRole(["admin", "medecin"]);
  const sp = await searchParams;
  const supabase = await createClient();
  const { data: p } = await supabase.from("patients").select("id, first_name, last_name, file_number, blood_group").eq("id", sp.patient ?? "").maybeSingle();
  if (!p) notFound();
  const { data: adm } = await supabase.from("admissions").select("id").eq("patient_id", p.id).eq("status", "en_cours").maybeSingle();
  return (
    <>
      <PageHeader title="Demande de produits sanguins" subtitle={`${p.first_name} ${p.last_name} — ${p.file_number} — groupe au dossier : ${p.blood_group ?? "inconnu (groupage à faire)"}`} />
      {sp.erreur && <div className="mb-4"><Notice tone="danger"><span data-erreur>{sp.erreur}</span></Notice></div>}
      <Card>
        <form action={requestBlood} className="grid gap-3 sm:grid-cols-2">
          <input type="hidden" name="patient_id" value={p.id} />
          {adm && <input type="hidden" name="admission_id" value={adm.id} />}
          <Field label="Produit"><Select name="product" defaultValue="CGR">{Object.entries(PRODUCT).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Field>
          <Field label="Nombre de poches"><Input name="quantity" type="number" min={1} max={10} defaultValue={1} /></Field>
          <Field label="Urgence"><Select name="urgency" defaultValue="programmee">{Object.entries(URGENCY).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Field>
          <Field label="Hémoglobine (g/dL)"><Input name="hb" inputMode="decimal" placeholder="ex. 6,2" /></Field>
          <Field label="Si Hb ≥ 8 g/dL : justification" hint="Stratégie restrictive : cardiopathie, saignement actif, symptômes mal tolérés." className="sm:col-span-2"><Input name="hb_justification" /></Field>
          <Field label="Indication" className="sm:col-span-2"><Input name="indication" required minLength={3} placeholder="Anémie sévère mal tolérée, hémorragie de la délivrance…" /></Field>
          <div className="sm:col-span-2"><Submit>Envoyer à la banque de sang</Submit></div>
        </form>
      </Card>
    </>
  );
}
