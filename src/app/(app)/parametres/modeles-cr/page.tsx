import { Badge, Card, Field, Input, Notice, Select, Table, Td, Textarea } from "@/components/ui";
import { Submit } from "@/components/submit";
import { createClient } from "@/lib/supabase/server";
import { PLACEHOLDERS, REPORT_KIND } from "@/lib/clinical-reports";
import { saveTemplate } from "../../comptes-rendus/actions";

export const metadata = { title: "Modèles de comptes rendus" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const sp = await searchParams;
  const supabase = await createClient();
  const { data } = await supabase.from("report_templates").select("id, name, specialty, kind, body, active").order("specialty").order("name");
  const Form = ({ t }: { t?: { id: string; name: string; specialty: string; kind: string; body: string; active: boolean } }) => (
    <form action={saveTemplate} className="grid gap-2 sm:grid-cols-3">
      {t && <input type="hidden" name="id" value={t.id} />}
      <Field label="Nom"><Input name="name" required defaultValue={t?.name} /></Field>
      <Field label="Spécialité"><Input name="specialty" required defaultValue={t?.specialty} placeholder="Gynécologie-obstétrique" /></Field>
      <Field label="Type"><Select name="kind" defaultValue={t?.kind ?? "consultation"}>{Object.entries(REPORT_KIND).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Field>
      <Field label="Texte du modèle" className="sm:col-span-3"><Textarea name="body" required defaultValue={t?.body} className="min-h-64 font-mono text-sm" /></Field>
      {t && <Field label="État"><Select name="active" defaultValue={t.active ? "1" : "0"}><option value="1">Actif</option><option value="0">Retiré</option></Select></Field>}
      <div className="flex items-end"><Submit>{t ? "Enregistrer" : "Créer le modèle"}</Submit></div>
    </form>
  );
  return (
    <div className="flex flex-col gap-4">
      {sp.ok && <Notice tone="ok">Modèle enregistré.</Notice>}
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      <p className="text-sm text-muted">Champs remplis automatiquement : {PLACEHOLDERS.map((x) => <code key={x} className="mr-1 rounded bg-bg px-1">{`{{${x}}}`}</code>)}</p>
      <Card title="Modèles de l'établissement">
        <Table head={["Modèle", "Spécialité", "Type", ""]}>
          {(data ?? []).map((t) => (
            <tr key={t.id} data-modele={t.name} className={t.active ? "" : "opacity-50"}>
              <Td className="font-semibold">{t.name}{!t.active && <Badge>retiré</Badge>}</Td><Td>{t.specialty}</Td><Td>{REPORT_KIND[t.kind]}</Td>
              <Td><details><summary className="cursor-pointer text-sm text-primary">Modifier</summary><div className="mt-2 w-[40rem] max-w-full"><Form t={t} /></div></details></Td>
            </tr>
          ))}
        </Table>
      </Card>
      <Card title="Nouveau modèle"><Form /></Card>
    </div>
  );
}
