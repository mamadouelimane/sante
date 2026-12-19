import { Badge, Card, LinkButton, Notice, PageHeader } from "@/components/ui";
import { Submit } from "@/components/submit";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateTimeFr } from "@/lib/format";
import { TRANSFER_STATUS } from "@/lib/tension";
import { confirmIncomingTransfer } from "./actions";

export const metadata = { title: "Transferts entrants" };
type Transfer = { id: string; number: string; origin: string; status: string; created_at: string; departure_at: string | null; received_at: string | null };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requireRole(["admin", "medecin", "infirmier"]);
  const sp = await searchParams;
  const { data, error } = await (await createClient()).rpc("incoming_er_transfers");
  return <>
    <PageHeader title="Transferts entrants" subtitle="Accords et arrivées à confirmer par votre établissement."
      actions={<LinkButton variant="secondary" href="/lits/transferts-externes">Tous les transferts</LinkButton>} />
    {error ? <Notice tone="danger">Impossible de charger les transferts entrants.</Notice> : null}
    {sp.erreur ? <Notice tone="danger">{sp.erreur}</Notice> : null}
    {sp.ok ? <Notice tone="ok">Confirmation enregistrée.</Notice> : null}
    {!error && !data?.length && <Notice>Aucun transfert entrant.</Notice>}
    <div className="grid gap-4 sm:grid-cols-2">
      {((data ?? []) as Transfer[]).map(t => <Card key={t.id} title={t.number}>
        <div className="space-y-2 break-words">
          <Badge tone={TRANSFER_STATUS[t.status][1]}>{TRANSFER_STATUS[t.status][0]}</Badge>
          <p>Provenance · {t.origin}</p>
          <p>Demande · {dateTimeFr(t.created_at)}</p>
          {t.departure_at && <p>Départ · {dateTimeFr(t.departure_at)}</p>}
          {t.received_at && <p>Arrivée confirmée · {dateTimeFr(t.received_at)}</p>}
          {t.status === "recherche" && <form action={confirmIncomingTransfer.bind(null, t.id, "accepte")}><Submit>Accepter le transfert</Submit></form>}
          {t.status === "parti" && <form action={confirmIncomingTransfer.bind(null, t.id, "recu")}><Submit>Confirmer l’arrivée</Submit></form>}
        </div>
      </Card>)}
    </div>
  </>;
}
