import Link from "next/link";
import { Badge, Card, Field, Input, Notice, PageHeader, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr } from "@/lib/format";
import { addKey, rotateKey } from "../../protection-donnees/actions";

export const metadata = { title: "Registre des clés de chiffrement" };
export const dynamic = "force-dynamic";
const OK: Record<string, string> = { cle: "Clé inscrite au registre.", rotation: "Renouvellement enregistré." };

/** Où sont les clés et qui les détient : sans la clé, une sauvegarde chiffrée est perdue. Jamais la valeur de la clé. */
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "direction"]);
  const sp = await searchParams;
  const supabase = await createClient();
  const { data } = await supabase.from("security_keys").select("*").eq("active", true).order("name");
  const due = (k: { rotated_on: string | null; rotation_months: number | null }) => (k.rotation_months && k.rotated_on ? new Date(+new Date(k.rotated_on) + k.rotation_months * 30.4 * 864e5) : null);
  return (
    <>
      <PageHeader title="Registre des clés de chiffrement" subtitle="Emplacement, détenteurs et renouvellement de chaque clé — jamais la clé elle-même"
        actions={<Link className="text-sm text-primary" href="/protection-donnees">← Protection des données</Link>} />
      {sp.ok && OK[sp.ok] && <Notice tone="ok">{OK[sp.ok]}</Notice>}
      {sp.erreur && <Notice tone="danger"><span data-erreur>{sp.erreur}</span></Notice>}
      <Notice tone="warn">Ne saisissez jamais ici la clé, un mot de passe ou un code. Une clé perdue rend les sauvegardes chiffrées illisibles : gardez-en deux exemplaires, en deux lieux, sous la garde de deux personnes.</Notice>
      <Table head={["Clé", "Usage", "Emplacement", "Détenteurs", "Dernier renouvellement", ""]} empty="Aucune clé au registre.">
        {(data ?? []).map((k) => { const d = due(k); const late = d && d < new Date(); return (
          <tr key={k.id} data-cle={k.name}>
            <Td className="font-semibold">{k.name}</Td><Td>{k.purpose}</Td><Td>{k.location}</Td><Td>{k.custodians}</Td>
            <Td>{k.rotated_on ? dateFr(k.rotated_on) : "—"}{d && <span className="block text-xs">{late ? <Badge tone="danger">À renouveler depuis le {dateFr(d.toISOString())}</Badge> : `prochain : ${dateFr(d.toISOString())}`}</span>}</Td>
            <Td>{can(staff, ["admin"]) && <form action={rotateKey.bind(null, k.id)}><Submit variant="ghost" pendingText="…">Renouvelée aujourd&apos;hui</Submit></form>}</Td>
          </tr>
        ); })}
      </Table>
      {can(staff, ["admin"]) && (
        <Card title="Inscrire une clé" className="mt-6">
          <form action={addKey} className="grid gap-3 sm:grid-cols-3" data-cle-form>
            <Field label="Nom *"><Input name="name" required placeholder="Clé des sauvegardes" /></Field>
            <Field label="Usage *"><Input name="purpose" required /></Field>
            <Field label="Emplacement *" hint="Coffre, enveloppe scellée, gestionnaire de secrets…"><Input name="location" required /></Field>
            <Field label="Détenteurs *"><Input name="custodians" required placeholder="Fonctions, pas de mot de passe" /></Field>
            <Field label="Créée le"><Input name="created_on" type="date" /></Field>
            <Field label="À renouveler tous les (mois)"><Input name="rotation_months" type="number" min={1} max={120} /></Field>
            <div><Submit>Inscrire</Submit></div>
          </form>
        </Card>
      )}
    </>
  );
}
