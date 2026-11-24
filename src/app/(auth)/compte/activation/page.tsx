import Link from "next/link";
import { Card, Field, Input, Notice } from "@/components/ui";
import { Submit } from "@/components/submit";
import { createServiceClient } from "@/lib/supabase/server";
import { findActivation } from "@/lib/activation";
import { activateAccount } from "./actions";

export const metadata = { title: "Activer mon compte" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const sp = await searchParams;
  const code = sp.code ?? "";
  let a = null;
  try { a = code ? await findActivation(createServiceClient(), code) : null; } catch { a = null; }
  if (!a) return (
    <Card>
      <h1 className="mb-3 text-lg font-bold">Lien d&apos;activation</h1>
      <Notice tone="danger">Ce lien n&apos;est pas valide : il a déjà servi, il a expiré (72 heures) ou il est incomplet.</Notice>
      <p className="mt-3 text-sm text-muted">Demandez un nouveau lien à l&apos;administrateur de votre établissement{" "}
        (ou à l&apos;équipe de la plateforme pour un compte d&apos;opérateur).</p>
      <Link href="/connexion" className="mt-4 inline-block text-sm text-primary">← Connexion</Link>
    </Card>
  );
  return (
    <Card>
      <h1 className="mb-1 text-lg font-bold">{a.kind === "operateur" ? "Activer votre accès à la console de la plateforme" : "Activer votre compte"}</h1>
      <p className="mb-4 text-sm text-muted">Compte : <b className="text-ink" data-activation-email>{a.email}</b>. Choisissez votre mot de passe : il ne sera connu que de vous.</p>
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      <form action={activateAccount} className="flex flex-col gap-4" data-activation-form>
        <input type="hidden" name="code" value={code} />
        <Field label="Mot de passe" hint="10 caractères minimum, au moins une lettre et un chiffre"><Input name="password" type="password" required minLength={10} autoComplete="new-password" /></Field>
        <Field label="Confirmation"><Input name="confirm" type="password" required minLength={10} autoComplete="new-password" /></Field>
        <Submit>Activer mon compte</Submit>
      </form>
      {a.kind === "operateur" && <p className="mt-4 text-xs text-muted">Étape suivante : la double authentification (application d&apos;authentification sur votre téléphone) est obligatoire pour la console.</p>}
    </Card>
  );
}
