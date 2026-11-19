import { notFound } from "next/navigation";
import { Badge, Card, PageHeader } from "@/components/ui";
import { Submit } from "@/components/submit";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateTimeFr } from "@/lib/format";
import { enablePortal, revokePortal } from "./actions";
import { EnableForm } from "./enable-form";

export const metadata = { title: "Portail patient" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  await requireRole(["admin", "accueil", "medecin", "infirmier", "caisse"]);
  const { id } = await params;
  const supabase = await createClient();
  const [{ data: p }, { data: acc }] = await Promise.all([
    supabase.from("patients").select("id, first_name, last_name, file_number, phone, deceased_at").eq("id", id).maybeSingle(),
    supabase.from("patient_portal_accounts").select("active, created_at, last_login_at, logins, revoked_at").eq("patient_id", id).maybeSingle(),
  ]);
  if (!p) notFound();
  return (
    <>
      <PageHeader title="Portail patient" subtitle={`${p.first_name} ${p.last_name} — dossier ${p.file_number}`} />
      <Card className="mb-6">
        <div className="mb-4 flex flex-wrap gap-2 text-sm" data-etat-portail={acc?.active ? "actif" : acc ? "desactive" : "aucun"}>
          {acc?.active ? <Badge tone="ok">Accès ouvert depuis le {dateTimeFr(acc.created_at)}</Badge> : acc ? <Badge tone="neutral">Accès désactivé le {dateTimeFr(acc.revoked_at)}</Badge> : <Badge tone="neutral">Pas d&apos;accès</Badge>}
          {acc?.last_login_at && <Badge tone="info">Dernière connexion : {dateTimeFr(acc.last_login_at)} ({acc.logins})</Badge>}
        </div>
        <p className="mb-4 text-sm text-muted">
          Le patient consulte en ligne ses résultats validés, ses ordonnances, ses factures (avec paiement Wave / Orange Money si activé) et ses rendez-vous.
          Seule l&apos;empreinte du code est conservée : en cas de perte, générez un nouveau code.
        </p>
        {p.deceased_at ? <p className="text-sm text-muted">Patient décédé : accès impossible.</p> : <EnableForm action={enablePortal.bind(null, p.id)} hasPhone={!!p.phone} renew={!!acc?.active} />}
        {acc?.active && <form action={revokePortal.bind(null, p.id)} className="mt-4 border-t border-line pt-4"><Submit variant="secondary">Désactiver l&apos;accès</Submit></form>}
      </Card>
    </>
  );
}
