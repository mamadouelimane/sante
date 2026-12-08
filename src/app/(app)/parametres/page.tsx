import { Card, Field, Input, LinkButton, Notice } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, getStaff } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { seedCatalog, updateClinic } from "./actions";

export const metadata = { title: "Paramètres" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const sp = await searchParams;
  const staff = await getStaff();
  const supabase = await createClient();
  const [{ count: nStaff }, { count: nServices }, { count: nTests }, { count: nDepartments }, { data: dsi }] = await Promise.all([
    supabase.from("profiles").select("id", { count: "exact", head: true }),
    supabase.from("services").select("id", { count: "exact", head: true }),
    supabase.from("lab_tests").select("id", { count: "exact", head: true }),
    supabase.from("departments").select("id", { count: "exact", head: true }).eq("active", true),
    supabase.from("departments").select("id").eq("code", "DSI").eq("active", true).maybeSingle(),
  ]);
  const c = staff.clinic;
  const steps = [
    { done: !!(c.address && c.phone), label: "Compléter les informations de la clinique (en-tête des factures)" },
    { done: (nServices ?? 0) > 0 && (nTests ?? 0) > 0, label: "Créer le catalogue des services et des examens", href: "/parametres/services" },
    ...(can(staff, ["admin"]) ? [
      { done: (nDepartments ?? 0) > 0, label: "Créer l’organigramme et rattacher les services", href: "/parametres/departements" },
      { done: (nStaff ?? 0) > 1, label: "Inviter et affecter le personnel", href: "/parametres/utilisateurs?vue=inviter" },
      { done: !!dsi, label: "Installer la DSI et répartir ses profils", href: "/parametres/dsi" },
      { done: !!c.require_mfa, label: "Configurer la double authentification de l’établissement", href: "/parametres/utilisateurs?vue=securite" },
    ] : []),
  ];
  return (
    <div className="grid gap-6 lg:grid-cols-3">
      <div className="lg:col-span-2">
        {sp.bienvenue && <Notice tone="ok">Bienvenue ! Votre établissement est créé. Le parcours de démarrage réunit l’organigramme, les comptes et les paramètres de sécurité.</Notice>}
        {sp.ok && <Notice tone="ok">Enregistré.</Notice>}
        {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
        <Card title="Informations de la clinique">
          <form action={updateClinic} className="grid gap-4 sm:grid-cols-2">
            <Field label="Nom" className="sm:col-span-2"><Input name="name" defaultValue={c.name} required /></Field>
            <Field label="Adresse" className="sm:col-span-2"><Input name="address" defaultValue={c.address ?? ""} placeholder="Sacré-Cœur 3, Dakar" /></Field>
            <Field label="Téléphone"><Input name="phone" defaultValue={c.phone ?? ""} /></Field>
            <Field label="Email"><Input name="email" type="email" defaultValue={c.email ?? ""} /></Field>
            <Field label="URL du logo" hint="Lien vers une image (PNG/JPG). Apparaît sur les documents imprimés." className="sm:col-span-2"><Input name="logo_url" type="url" defaultValue={c.logo_url ?? ""} /></Field>
            <div className="sm:col-span-2"><Submit>Enregistrer</Submit></div>
          </form>
        </Card>
      </div>
      <div className="flex flex-col gap-6">
        <Card title="Démarrage">
          <ol className="flex flex-col gap-3 text-sm">
            {steps.map((s, i) => (
              <li key={i} className="flex gap-2">
                <span className={s.done ? "text-ok" : "text-muted"}>{s.done ? "✔" : `${i + 1}.`}</span>
                <span className={s.done ? "text-muted line-through" : ""}>{s.label}</span>
              </li>
            ))}
          </ol>
        </Card>
        {(nTests ?? 0) === 0 && (
          <Card title="Catalogue de départ">
            <p className="mb-3 text-sm text-muted">Ajoute 10 examens de laboratoire courants (NFS, goutte épaisse, glycémie…) et les soins infirmiers de base, avec des prix indicatifs en FCFA, modifiables ensuite. Les 60 services de l&apos;hôpital et leurs actes sont déjà installés.</p>
            <form action={seedCatalog}><Submit variant="secondary">Charger le catalogue</Submit></form>
          </Card>
        )}
        <LinkButton variant="secondary" href="/parametres/personnel">Gérer le personnel →</LinkButton> <LinkButton variant="secondary" href="/parametres/circuits">Circuits de validation →</LinkButton>
      </div>
    </div>
  );
}
