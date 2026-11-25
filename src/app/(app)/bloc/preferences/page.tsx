import { Card, Field, Input, LinkButton, Notice, PageHeader, Select, Table, Td, Textarea } from "@/components/ui";
import { Submit } from "@/components/submit";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { savePreference } from "../safety-actions";

export const metadata = { title: "Fiches de préférences" };
export const dynamic = "force-dynamic";

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "medecin", "infirmier", "direction"]);
  const sp = await searchParams;
  const supabase = await createClient();
  const [{ data: cards }, { data: sets }, { data: surgeons }] = await Promise.all([
    supabase.from("preference_cards").select("id, procedure, positioning, sets, instruments, consumables, implants, notes, surgeon:profiles(full_name)").order("procedure"),
    supabase.from("steril_sets").select("id, code, name").order("code"),
    supabase.from("profiles").select("id, full_name").eq("role", "medecin").eq("active", true).order("full_name"),
  ]);
  const setName = new Map((sets ?? []).map((s) => [s.id, `${s.code} ${s.name}`]));
  return (
    <>
      <PageHeader title="Fiches de préférences des chirurgiens" subtitle="Installation, plateaux, instruments, consommables et implants par chirurgien et par intervention ; le magasin et la stérilisation préparent à partir du programme" actions={<><LinkButton variant="secondary" href="/bloc/preparation">Préparation de demain</LinkButton><LinkButton variant="secondary" href="/bloc">Programme</LinkButton></>} />
      {sp.ok && <Notice tone="ok">Fiche enregistrée.</Notice>}
      {sp.erreur && <Notice tone="danger"><span data-erreur>{sp.erreur}</span></Notice>}
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <Card>
          <Table head={["Chirurgien", "Intervention", "Plateaux", "Consommables", "Implants"]} empty="Aucune fiche.">
            {((cards ?? []) as unknown as { id: string; procedure: string; sets: string[]; consumables: string | null; implants: string | null; surgeon: { full_name: string } | null }[]).map((c) => (
              <tr key={c.id} data-card={c.procedure}><Td className="text-sm">{c.surgeon?.full_name}</Td><Td className="text-sm font-medium">{c.procedure}</Td><Td className="text-xs">{c.sets.map((s) => setName.get(s)).join(", ") || "—"}</Td>
                <Td className="whitespace-pre-line text-xs">{c.consumables ?? "—"}</Td><Td className="text-xs">{c.implants ?? "—"}</Td></tr>))}
          </Table>
        </Card>
        <Card title="Nouvelle fiche (ou mise à jour)">
          <form action={savePreference} className="flex flex-col gap-2" data-pref-form>
            {staff.role !== "medecin" && <Field label="Chirurgien"><Select name="surgeon_id" required defaultValue="">{[<option key="" value="">—</option>, ...(surgeons ?? []).map((s) => <option key={s.id} value={s.id}>{s.full_name}</option>)]}</Select></Field>}
            <Field label="Intervention"><Input name="procedure" required placeholder="Hernie inguinale" /></Field>
            <Field label="Installation"><Input name="positioning" placeholder="Décubitus dorsal, bras en croix" /></Field>
            <fieldset className="text-sm"><legend className="mb-1 font-medium">Plateaux stériles</legend>{(sets ?? []).map((s) => <label key={s.id} className="mr-3 inline-flex items-center gap-1"><input type="checkbox" name="sets" value={s.id} /> {s.code} {s.name}</label>)}</fieldset>
            <Field label="Instruments supplémentaires"><Input name="instruments" /></Field>
            <Field label="Consommables (une ligne par article)"><Textarea name="consumables" rows={3} placeholder={"2 × Fil Vicryl 2/0\n1 × Plaque prothétique 10 × 15"} /></Field>
            <Field label="Implants"><Input name="implants" /></Field>
            <Field label="Remarques"><Input name="notes" /></Field>
            <Submit>Enregistrer la fiche</Submit>
          </form>
        </Card>
      </div>
    </>
  );
}
