import Link from "next/link";
import { Card, Notice, PageHeader, Stat } from "@/components/ui";
import { Submit } from "@/components/submit";
import { createClient } from "@/lib/supabase/server";
import { ROLE_LABEL } from "@/lib/labels";
import type { Role } from "@/lib/types";
import { ACTION_LABEL, since } from "@/lib/platform";
import { setOperatorMfa, setRegistration } from "./actions";

export const metadata = { title: "Vue d'ensemble" };
type O = Record<string, number> & { inscriptions_ouvertes: boolean; par_role: Record<string, number> };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const sp = await searchParams;
  const supabase = await createClient();
  const [{ data, error }, { data: last }, { data: mfaReq }] = await Promise.all([
    supabase.rpc("platform_overview"),
    supabase.from("admin_actions").select("id, at, actor_email, action, target_label, scope").order("at", { ascending: false }).limit(8),
    supabase.rpc("platform_mfa_required"),
  ]);
  if (error || !data) return <Notice tone="danger">{error?.message ?? "Indisponible."}</Notice>;
  const o = data as O;
  const pct = o.comptes_actifs ? Math.round((100 * o.avec_mfa) / o.comptes_actifs) : 0;
  return (
    <>
      <PageHeader title="Vue d'ensemble de la plateforme" subtitle="Tous les établissements, tous les comptes, la sécurité et les actions d'administration" />
      {sp.ok && <Notice tone="ok">Enregistré.</Notice>}
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4" data-overview>
        <Stat label="Établissements" value={o.etablissements} hint={`${o.demonstration} de démonstration · ${o.etablissements_suspendus} suspendu(s)`} />
        <Stat label="Comptes actifs" value={o.comptes_actifs} hint={`${o.connectes_30j} connectés ces 30 jours · ${o.comptes - o.comptes_actifs} suspendus`} />
        <Stat label="Double authentification" value={`${pct} %`} hint={`${o.avec_mfa} comptes protégés · ${o.admins_sans_mfa} administrateur(s) sans`} />
        <Stat label="Patients enregistrés" value={o.patients.toLocaleString("fr-FR")} hint={`${o.incidents_ouverts} incident(s) ouvert(s) · ${o.actions_7j} action(s) d'administration en 7 j`} />
      </div>
      <div className="grid gap-6 lg:grid-cols-3">
        <Card title="Comptes par rôle">
          <ul className="space-y-1.5 text-sm">
            {Object.entries(o.par_role).sort((a, b) => b[1] - a[1]).map(([r, n]) => <li key={r} className="flex justify-between"><span>{ROLE_LABEL[r as Role] ?? r}</span><span className="tabular-nums font-semibold">{n}</span></li>)}
          </ul>
        </Card>
        <Card title="Inscriptions de nouveaux établissements">
          <p className="mb-3 text-sm text-muted">{o.inscriptions_ouvertes ? "Ouvertes : tout visiteur peut créer un établissement depuis la page d'inscription." : "Fermées : seuls les opérateurs ouvrent de nouveaux établissements."}</p>
          <form action={setRegistration}>
            <input type="hidden" name="open" value={o.inscriptions_ouvertes ? "0" : "1"} />
            <Submit variant={o.inscriptions_ouvertes ? "secondary" : "primary"}>{o.inscriptions_ouvertes ? "Fermer les inscriptions" : "Ouvrir les inscriptions"}</Submit>
          </form>
          <div className="mt-4 border-t border-line pt-3" data-operator-mfa={mfaReq ? "1" : "0"}>
            <p className="mb-2 text-sm">Double authentification des opérateurs : <b>{mfaReq ? "obligatoire" : "facultative"}</b></p>
            <form action={setOperatorMfa}><input type="hidden" name="required" value={mfaReq ? "0" : "1"} />
              <Submit variant="secondary">{mfaReq ? "La rendre facultative" : "La rendre obligatoire"}</Submit></form>
          </div>
          <p className="mt-3 text-xs text-muted">{o.operateurs} opérateur(s) de la plateforme. <Link className="text-primary" href="/plateforme/operateurs">Gérer</Link></p>
        </Card>
        <Card title="Dernières actions d'administration" actions={<Link className="text-sm text-primary" href="/plateforme/journal">Tout le journal</Link>}>
          <ul className="space-y-2 text-sm">
            {(last ?? []).length === 0 && <li className="text-muted">Aucune action pour l&apos;instant.</li>}
            {(last ?? []).map((a) => <li key={a.id}><span className="font-medium">{ACTION_LABEL[a.action] ?? a.action}</span> · {a.target_label}<div className="text-xs text-muted">{a.actor_email ?? "système"} · {since(a.at)}</div></li>)}
          </ul>
        </Card>
      </div>
    </>
  );
}
