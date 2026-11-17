import { Button, Card, Field, Input, Notice, PageHeader, Select, Textarea } from "@/components/ui";
import { can, getStaff } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { todayISO } from "@/lib/format";
import { QUALITY_VIEW } from "@/lib/types";
import { CATEGORY, SEVERITY, SITE } from "@/lib/quality";
import { QualityNav } from "../nav";
import { declareIncident } from "../actions";

export const metadata = { title: "Déclarer un événement indésirable" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await getStaff();
  const sp = await searchParams;
  const supabase = await createClient();
  const [{ data: deps }, { data: me }] = await Promise.all([supabase.from("departments").select("id, code, name").order("sort").order("name"),
    supabase.from("profiles").select("department_id").eq("id", staff.id).maybeSingle()]);
  return (
    <>
      <PageHeader title="Déclarer un événement indésirable" subtitle="Déclarer, c'est protéger les patients : la démarche est non punitive" />
      <QualityNav current="/qualite/declarer" full={can(staff, QUALITY_VIEW)} />
      {sp.ok === "anonyme" && <Notice tone="ok">Merci. Votre déclaration anonyme a été transmise à la cellule qualité.</Notice>}
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      <form action={declareIncident} className="space-y-6">
        <Card title="L'événement">
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Type d'événement"><Select name="category" required defaultValue="">{[<option key="" value="" disabled>Choisir…</option>, ...Object.entries(CATEGORY).map(([k, l]) => <option key={k} value={k}>{l}</option>)]}</Select></Field>
            <Field label="Date"><Input type="date" name="date" defaultValue={todayISO()} max={todayISO()} required /></Field>
            <Field label="Heure"><Input type="time" name="time" /></Field>
            <Field label="Service"><Select name="department_id" defaultValue={me?.department_id ?? ""}><option value="">—</option>{(deps ?? []).map((d) => <option key={d.id} value={d.id}>{d.code ? `${d.code} — ` : ""}{d.name}</option>)}</Select></Field>
            <Field label="Lieu précis"><Input name="location" placeholder="Chambre 12, salle de soins…" /></Field>
            <Field label="N° de dossier du patient (facultatif)"><Input name="file_number" /></Field>
          </div>
          <fieldset className="mt-4">
            <legend className="mb-2 text-sm font-medium">Gravité constatée</legend>
            <div className="grid gap-2 sm:grid-cols-5">{[1, 2, 3, 4, 5].map((g) => (
              <label key={g} className="flex cursor-pointer flex-col rounded-lg border border-line p-3 text-sm has-[:checked]:border-primary has-[:checked]:bg-primary/5">
                <span className="flex items-center gap-2 font-semibold"><input type="radio" name="severity" value={g} defaultChecked={g === 1} required />{SEVERITY[g].label}</span>
                <span className="text-xs text-muted">{SEVERITY[g].hint}</span></label>))}</div>
          </fieldset>
          <div className="mt-4 grid gap-4">
            <Field label="Que s'est-il passé ?"><Textarea name="description" rows={4} required minLength={15} placeholder="Faits observés, sans jugement ni nom de collègue" /></Field>
            <Field label="Mesures prises immédiatement"><Textarea name="immediate_actions" rows={2} /></Field>
          </div>
        </Card>
        <Card title="Infection associée aux soins (si concerné)">
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Site de l'infection"><Select name="infection_site" defaultValue=""><option value="">—</option>{Object.entries(SITE).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Field>
            <Field label="Germe identifié"><Input name="germ" placeholder="Ex. Klebsiella pneumoniae" /></Field>
            <label className="mt-6 flex items-center gap-2 text-sm"><input type="checkbox" name="multiresistant" value="1" /> Bactérie multirésistante (BMR)</label>
          </div>
        </Card>
        <Card>
          <label className="flex items-start gap-2 text-sm"><input type="checkbox" name="anonymous" value="1" className="mt-1" />
            <span><b>Déclaration anonyme.</b> Votre nom ne sera enregistré nulle part ; vous ne pourrez pas suivre la déclaration ensuite.</span></label>
        </Card>
        <Button data-declare>Envoyer la déclaration</Button>
      </form>
    </>
  );
}
