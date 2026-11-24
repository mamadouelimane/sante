import Link from "next/link";
import { Badge, Field, Input, Notice, PageHeader, Table, Td } from "@/components/ui";
import { ActivationLink } from "@/components/activation-link";
import { Submit } from "@/components/submit";
import { createClient } from "@/lib/supabase/server";
import { since } from "@/lib/platform";
import { createClinic, setClinicSuspension } from "../actions";

export const metadata = { title: "Établissements" };
type C = { id: string; name: string; region: string | null; facility_level: string | null; is_demo: boolean; created_at: string; suspended_at: string | null; suspended_reason: string | null;
  comptes: number; admins: number; patients: number; derniere_activite: string | null; require_mfa: boolean; mfa_roles: string[] };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const sp = await searchParams;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("platform_clinics");
  return (
    <>
      <PageHeader title="Établissements" subtitle="Activité, comptes et politique de sécurité de chaque établissement ; suspension en cas d'impayé, d'incident ou de fermeture" />
      {sp.lien && <ActivationLink link={sp.lien} who={sp.pour ?? "l'administrateur"} />}
      <details className="mb-6 rounded-[var(--radius-card)] border border-line bg-surface p-4" data-create-clinic>
        <summary className="cursor-pointer font-semibold text-primary">+ Ouvrir un nouvel établissement</summary>
        <form action={createClinic} className="mt-4 grid gap-3 sm:grid-cols-2">
          <Field label="Nom de l'établissement"><Input name="name" required placeholder="Centre de santé de Pikine" /></Field>
          <Field label="Téléphone"><Input name="phone" type="tel" /></Field>
          <Field label="Nom de l'administrateur"><Input name="full_name" required placeholder="M. Ousmane Fall" /></Field>
          <Field label="E-mail de l'administrateur"><Input name="email" type="email" required /></Field>
          <div className="sm:col-span-2"><Submit>Créer l&apos;établissement et le lien d&apos;activation de son administrateur</Submit></div>
        </form>
        <p className="mt-2 text-xs text-muted">L&apos;établissement est créé avec ses 60 services, ses référentiels et son plan comptable ; son administrateur choisit son mot de passe avec le lien.</p>
      </details>
      {sp.ok && <Notice tone="ok">{sp.ok === "suspendu" ? "Établissement suspendu : plus aucun de ses comptes ne peut se connecter." : "Établissement réactivé."}</Notice>}
      {(sp.erreur || error) && <Notice tone="danger">{sp.erreur ?? error?.message}</Notice>}
      <Table head={["Établissement", "Comptes", "Patients", "Dernière connexion", "Double authentification", "État"]}>
        {((data ?? []) as C[]).map((c) => (
          <tr key={c.id} data-clinic={c.name}>
            <Td><div className="font-medium">{c.name}</div><div className="text-xs text-muted">{[c.region, c.facility_level].filter(Boolean).join(" · ") || "—"} · ouvert {since(c.created_at)}</div>
              {c.is_demo && <Badge tone="warn">Démonstration</Badge>}</Td>
            <Td className="tabular-nums">{c.comptes}<div className="text-xs text-muted">{c.admins} admin.</div>{c.admins === 0 && <Badge tone="danger">Aucun administrateur</Badge>}</Td>
            <Td className="tabular-nums">{c.patients.toLocaleString("fr-FR")}</Td>
            <Td>{since(c.derniere_activite)}</Td>
            <Td className="text-xs">{c.is_demo ? "Non imposée (démonstration)" : c.require_mfa ? "Tous les comptes" : `Rôles : ${c.mfa_roles.join(", ") || "aucun"}`}</Td>
            <Td>
              {c.suspended_at ? <div><Badge tone="danger">Suspendu</Badge><div className="mt-1 max-w-[14rem] text-xs text-muted">{c.suspended_reason}</div></div> : <Badge tone="ok">Actif</Badge>}
              <details className="mt-1">
                <summary className="cursor-pointer text-xs text-primary">{c.suspended_at ? "Réactiver" : "Suspendre"}</summary>
                <form action={setClinicSuspension} className="mt-2 flex w-56 flex-col gap-2">
                  <input type="hidden" name="id" value={c.id} /><input type="hidden" name="suspend" value={c.suspended_at ? "0" : "1"} />
                  {!c.suspended_at && <Input name="reason" required placeholder="Motif (obligatoire)" />}
                  <Submit variant={c.suspended_at ? "primary" : "danger"} className="py-1">{c.suspended_at ? "Réactiver l'établissement" : "Suspendre l'établissement"}</Submit>
                </form>
              </details>
            </Td>
          </tr>
        ))}
      </Table>
      <p className="mt-3 text-xs text-muted">Pour voir les comptes d&apos;un établissement : <Link className="text-primary" href="/plateforme/utilisateurs">Utilisateurs</Link>, filtre par établissement.</p>
    </>
  );
}
