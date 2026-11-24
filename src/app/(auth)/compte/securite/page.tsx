import Link from "next/link";
import { redirect } from "next/navigation";
import { Card, Field, Input, Notice } from "@/components/ui";
import { Submit } from "@/components/submit";
import { createClient } from "@/lib/supabase/server";
import { changePassword, removeTotp } from "../../mfa-actions";
import { signOut } from "../../actions";
import { Enroll } from "./enroll";

export const metadata = { title: "Sécurité du compte" };
const OK: Record<string, string> = { retire: "Double authentification retirée.", motdepasse: "Mot de passe modifié." };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const sp = await searchParams;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/connexion");
  const { data: factors } = await supabase.auth.mfa.listFactors();
  const totp = factors?.totp?.[0];
  const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (totp && aal?.currentLevel !== "aal2") redirect("/connexion/verification");
  return (
    <div className="flex flex-col gap-4">
      {sp.obligatoire && <Notice tone="warn">{sp.suite === "/plateforme" ? "La double authentification est obligatoire pour la console de la plateforme. Activez-la avec une application d'authentification (Google Authenticator, Microsoft Authenticator…)." : "Votre établissement exige la double authentification pour votre fonction. Activez-la pour continuer."}</Notice>}
      {totp && sp.suite?.startsWith("/") && !sp.suite.startsWith("//") && <Link href={sp.suite} className="rounded-lg bg-primary px-4 py-2 text-center text-sm font-semibold text-white" data-continue>Continuer</Link>}
      {sp.ok && <Notice tone="ok">{OK[sp.ok]}</Notice>}
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      <Card title="Double authentification">
        {totp ? (
          <div className="flex flex-col gap-3 text-sm">
            <p>Activée depuis le {new Date(totp.created_at).toLocaleDateString("fr-FR")}. Un code à 6 chiffres vous est demandé à chaque connexion.</p>
            <form action={removeTotp.bind(null, totp.id)}><Submit variant="ghost">Retirer</Submit></form>
          </div>
        ) : <Enroll />}
      </Card>
      <Card title="Changer de mot de passe">
        <form action={changePassword} className="flex flex-col gap-3">
          <Field label="Nouveau mot de passe" hint="10 caractères minimum, au moins une lettre et un chiffre"><Input name="password" type="password" required minLength={10} autoComplete="new-password" /></Field>
          <Field label="Confirmation"><Input name="confirm" type="password" required autoComplete="new-password" /></Field>
          <Submit variant="secondary">Modifier</Submit>
        </form>
      </Card>
      <div className="flex justify-between text-sm">
        <Link className="text-primary" href="/">← Retour à l&apos;application</Link>
        <form action={signOut}><button className="text-muted underline">Se déconnecter</button></form>
      </div>
    </div>
  );
}
