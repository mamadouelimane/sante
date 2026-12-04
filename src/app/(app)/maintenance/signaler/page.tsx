import Link from "next/link";
import { Card, Field, Input, Notice, PageHeader, Select, Textarea } from "@/components/ui";
import { Submit } from "@/components/submit";
import { getStaff } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { EQ_CATEGORY } from "@/lib/labels";
import { MaintenanceNav } from "../nav";
import { reportIssue } from "../actions";

export const metadata = { title: "Signaler une panne" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await getStaff();
  const sp = await searchParams;
  const supabase = await createClient();
  const { data: eqs } = await supabase.from("equipment").select("id, name, inventory_number, location, category").not("status", "in", "(reforme)").order("name");
  const groups = Object.entries(EQ_CATEGORY).map(([k, l]) => [l, (eqs ?? []).filter((e) => e.category === k)] as const).filter(([, l]) => l.length);
  const tech = ["admin", "technique", "direction"].includes(staff.role);
  return (
    <>
      <PageHeader title="Signaler une panne" subtitle="Un équipement, un local, l'électricité, l'eau, la climatisation… L'équipe technique est prévenue tout de suite." />
      {tech && <MaintenanceNav current="/maintenance/signaler" />}
      <p className="mb-4 text-sm">Un dispositif médical a causé ou failli causer un incident pour un patient ? <Link className="font-semibold text-primary underline" href="/maintenance/materiovigilance/declarer">Déclarez-le en matériovigilance</Link>.</p>
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      <Card className="max-w-2xl">
        <form action={reportIssue} className="flex flex-col gap-4">
          <Field label="Équipement concerné" hint="Laissez vide pour un problème de bâtiment (porte, fuite, électricité…).">
            <Select name="equipment_id" defaultValue={sp.eq ?? ""}>
              <option value="">— Aucun équipement précis —</option>
              {groups.map(([label, list]) => (
                <optgroup key={label} label={label}>{list.map((e) => <option key={e.id} value={e.id}>{e.name} · {e.inventory_number}{e.location ? ` · ${e.location}` : ""}</option>)}</optgroup>
              ))}
            </Select>
          </Field>
          <Field label="Problème constaté *"><Input name="title" required placeholder="Ex. : le concentrateur d'oxygène ne démarre plus" /></Field>
          <Field label="Détails"><Textarea name="description" rows={3} placeholder="Depuis quand, message d'erreur, ce qui a été essayé…" /></Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Lieu"><Input name="location" placeholder="Service, salle, étage" /></Field>
            <Field label="Urgence"><Select name="priority" defaultValue="normale"><option value="urgente">Urgente : un patient est en danger</option><option value="haute">Haute : le service est gêné</option><option value="normale">Normale</option><option value="basse">Basse</option></Select></Field>
          </div>
          <label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" name="equipment_down" value="1" className="h-4 w-4 accent-[var(--color-primary)]" />L&apos;équipement est arrêté et ne doit plus être utilisé</label>
          <div><Submit>Envoyer le signalement</Submit></div>
        </form>
      </Card>
    </>
  );
}
