import Link from "next/link";
import { Badge, Input, Notice, PageHeader, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { createClient } from "@/lib/supabase/server";
import { since } from "@/lib/platform";
import { setClinicSuspension } from "../actions";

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
