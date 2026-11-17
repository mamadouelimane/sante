import Link from "next/link";
import { Button, Card, Field, Input, Notice } from "@/components/ui";
import { createClinic, registrationOpen, signUp } from "../actions";

export const metadata = { title: "Créer ma clinique" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const sp = await searchParams;
  const clinicOnly = sp.etape === "clinique";
  if (!(await registrationOpen())) return (
    <Card>
      <h1 className="mb-2 text-lg font-bold">Inscriptions fermées</h1>
      <p className="text-sm text-muted" data-registration-closed>La création de nouveaux établissements est fermée pendant la phase de tests. Les comptes sont créés par l&apos;administrateur de la plateforme.</p>
      <p className="mt-5 text-center text-sm"><Link href="/connexion" className="font-semibold text-primary">Se connecter</Link></p>
    </Card>
  );
  return (
    <Card>
      <h1 className="mb-1 text-lg font-bold">{clinicOnly ? "Votre clinique" : "Créer votre clinique"}</h1>
      <p className="mb-4 text-sm text-muted">Vous serez l&apos;administrateur. Vous ajouterez ensuite votre personnel.</p>
      {sp.erreur && (
        <Notice tone="danger">{sp.erreur === "mot-de-passe" ? "Le mot de passe doit faire au moins 10 caractères." : sp.erreur}</Notice>
      )}
      <form action={clinicOnly ? createClinic : signUp} className="flex flex-col gap-4">
        <Field label="Nom de la clinique"><Input name="clinic" required placeholder="Clinique Sainte-Marie" /></Field>
        <Field label="Votre nom complet"><Input name="full_name" required placeholder="Dr Aminata Ndiaye" /></Field>
        <Field label="Téléphone"><Input name="phone" type="tel" placeholder="77 000 00 00" /></Field>
        {!clinicOnly && (
          <>
            <Field label="Email"><Input name="email" type="email" required autoComplete="email" /></Field>
            <Field label="Mot de passe" hint="10 caractères minimum, avec lettres et chiffres"><Input name="password" type="password" required minLength={10} autoComplete="new-password" /></Field>
          </>
        )}
        <Button type="submit">{clinicOnly ? "Créer la clinique" : "Créer mon compte"}</Button>
      </form>
      {!clinicOnly && (
        <p className="mt-5 text-center text-sm text-muted">
          Déjà inscrit ? <Link href="/connexion" className="font-semibold text-primary">Se connecter</Link>
        </p>
      )}
    </Card>
  );
}
