import { Badge, Card, Field, Input, Notice, PageHeader, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { ActivationLink } from "@/components/activation-link";
import { createClient } from "@/lib/supabase/server";
import { requireOperator, since } from "@/lib/platform";
import { inviteOperator, removeOperator } from "../actions";

export const metadata = { title: "Opérateurs" };
type O = { user_id: string | null; email: string; since: string; last_sign_in_at: string | null; mfa: boolean; pending: boolean };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const sp = await searchParams;
  const me = await requireOperator();
  const supabase = await createClient();
  const { data } = await supabase.rpc("platform_operators_list");
  return (
    <>
      <PageHeader title="Opérateurs de la plateforme" subtitle="Les personnes qui administrent l'ensemble des établissements. Double authentification obligatoire." />
      {sp.lien && <ActivationLink link={sp.lien} who={sp.pour ?? "l'opérateur"} />}
      {sp.ok && <Notice tone="ok">Accès retiré.</Notice>}
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <Table head={["Opérateur", "Depuis", "Dernière connexion", "Sécurité", ""]}>
            {((data ?? []) as O[]).map((o) => (
              <tr key={o.email} data-op={o.email}>
                <Td className="font-medium">{o.email}{o.user_id === me.id && <span className="text-muted"> (vous)</span>}</Td>
                <Td>{since(o.since)}</Td>
                <Td>{o.pending ? <Badge tone="warn">Invitation en attente</Badge> : since(o.last_sign_in_at)}</Td>
                <Td>{o.pending ? "—" : o.mfa ? <Badge tone="ok">2 facteurs</Badge> : <Badge tone="danger">Sans second facteur</Badge>}</Td>
                <Td>{o.user_id !== me.id && (
                  <form action={removeOperator}><input type="hidden" name="id" value={o.user_id ?? ""} /><input type="hidden" name="email" value={o.email} />
                    <Submit variant="ghost" className="py-1">{o.pending ? "Annuler l'invitation" : "Retirer l'accès"}</Submit></form>)}</Td>
              </tr>
            ))}
          </Table>
        </div>
        <Card title="Inviter un opérateur" className="h-fit">
          <form action={inviteOperator} className="flex flex-col gap-3">
            <Field label="Adresse e-mail"><Input name="email" type="email" required /></Field>
            <Submit>Créer le lien d&apos;invitation</Submit>
          </form>
          <p className="mt-3 text-xs text-muted">Un lien à usage unique (72 h) est créé : transmettez-le. La personne choisit son mot de passe puis active obligatoirement la double authentification.</p>
        </Card>
      </div>
    </>
  );
}
