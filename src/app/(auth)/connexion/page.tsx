import { ClearDeviceData } from "@/components/offline-status";
import Link from "next/link";
import { Button, Card, Field, Input, Notice } from "@/components/ui";
import { registrationOpen, signIn } from "../actions";

export const metadata = { title: "Connexion" };

const ERR: Record<string, string> = {
  identifiants: "Email ou mot de passe incorrect.",
  "compte-desactive": "Ce compte a été désactivé. Contactez l'administrateur de la clinique.",
  "etablissement-suspendu": "L'accès à cet établissement est suspendu par l'équipe de la plateforme. Contactez votre direction.",
  inactivite: "Session fermée après une période d'inactivité, pour protéger les dossiers patients.",
};

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const sp = await searchParams;
  const open = await registrationOpen();
  return (
    <Card>
      <ClearDeviceData />
      <Link href="/bienvenue" className="mb-3 inline-block text-sm text-primary">← Hôpital Excellence</Link>
      <h1 className="mb-4 text-lg font-bold">Connexion du personnel</h1>
      {sp.erreur && <Notice tone="danger">{sp.erreur === "bloque" ? `Trop de tentatives échouées : ce compte est bloqué pendant ${sp.min ?? 15} minute(s).` : ERR[sp.erreur] ?? sp.erreur}</Notice>}
      {sp.info === "confirmez-email" && <Notice tone="info">Compte créé. Confirmez votre email puis connectez-vous.</Notice>}
      <form action={signIn} className="flex flex-col gap-4">
        <Field label="Email"><Input name="email" type="email" required autoComplete="email" /></Field>
        <Field label="Mot de passe"><Input name="password" type="password" required autoComplete="current-password" /></Field>
        <Button type="submit">Se connecter</Button>
      </form>
      <p className="mt-4 text-sm"><Link href="/espace-professionnel" className="font-semibold text-primary">Retour à l’espace professionnel</Link></p>
      <p className="mt-2 text-sm text-muted" data-forgot>Mot de passe oublié ? Demandez à l&apos;administrateur de votre établissement un nouveau lien d&apos;activation : vous choisirez vous-même un nouveau mot de passe.</p>
      {open && (
        <p className="mt-5 text-center text-sm text-muted">
          Nouvelle clinique ? <Link href="/inscription" className="font-semibold text-primary">Créer un compte</Link>
        </p>)}
    </Card>
  );
}
