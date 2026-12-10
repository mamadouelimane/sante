import { redirect } from "next/navigation";
import { Card, Field, Input, Notice } from "@/components/ui";
import { Submit } from "@/components/submit";
import { createClient } from "@/lib/supabase/server";
import { verifyMfa } from "../../mfa-actions";
import { signOut } from "../../actions";

export const metadata = { title: "Vérification en deux étapes" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const sp = await searchParams;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/connexion");
  return (
    <Card title="Vérification en deux étapes">
      {sp.erreur && <Notice tone="danger">Code incorrect ou expiré.</Notice>}
      <p className="mb-4 text-sm text-muted">Saisissez le code à 6 chiffres affiché dans votre application d&apos;authentification (Google Authenticator, Microsoft Authenticator…).</p>
      <form action={verifyMfa} className="flex flex-col gap-3">
        <input type="hidden" name="service" value={sp.service ?? ""} />
        <input type="hidden" name="espace" value={sp.espace ?? ""} />
        <Field label="Code"><Input name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9 ]{6,7}" required autoFocus /></Field>
        <Submit>Valider</Submit>
      </form>
      <form action={signOut} className="mt-4"><button className="text-sm text-muted underline">Se déconnecter</button></form>
    </Card>
  );
}
