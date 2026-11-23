import Link from "next/link";
import { Card, Field, Input, Notice, PageHeader, Select, Textarea } from "@/components/ui";
import { Submit } from "@/components/submit";
import { requireRole } from "@/lib/session";
import { takeCall } from "../../actions";

export const metadata = { title: "Nouvel appel d'urgence" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requireRole(["admin", "medecin", "infirmier", "accueil"]);
  const sp = await searchParams;
  return (
    <>
      <PageHeader title="Nouvel appel d'urgence" subtitle="Notez d'abord où, puis quoi : l'appel peut être régulé dès son enregistrement." actions={<Link href="/samu" className="text-sm text-primary">← Régulation</Link>} />
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      <Card>
        <form action={takeCall} className="grid gap-4 md:grid-cols-2" data-appel-form>
          <Field label="Adresse ou lieu exact (quartier, repère)"><Input name="address" required placeholder="Ex. : Keur Massar, unité 3, près de la mosquée" /></Field>
          <Field label="Motif de l'appel"><Input name="complaint" required placeholder="Ex. : homme inconscient, ne respire plus" /></Field>
          <Field label="Nom de l'appelant"><Input name="caller_name" /></Field>
          <Field label="Téléphone de l'appelant (pour rappeler)"><Input name="caller_phone" inputMode="tel" /></Field>
          <Field label="Nom de la victime"><Input name="patient_name" /></Field>
          <div className="grid grid-cols-3 gap-3">
            <Field label="Âge"><Input name="age" inputMode="numeric" /></Field>
            <Field label="Sexe"><Select name="sex"><option value="">—</option><option value="F">F</option><option value="M">M</option></Select></Field>
            <Field label="Victimes"><Input name="victims" inputMode="numeric" defaultValue="1" /></Field>
          </div>
          <Field label="Latitude (si connue)"><Input name="lat" inputMode="decimal" /></Field>
          <Field label="Longitude (si connue)"><Input name="lng" inputMode="decimal" /></Field>
          <div className="md:col-span-2"><Submit>Enregistrer l&apos;appel</Submit></div>
        </form>
      </Card>
    </>
  );
}
