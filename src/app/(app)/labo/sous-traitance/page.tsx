import Link from "next/link";
import { Badge, Card, Field, Input, Notice, PageHeader, Table } from "@/components/ui";
import { Submit } from "@/components/submit";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, fullName } from "@/lib/format";
import { referralStep, savePartner } from "./actions";

type Ref = { id: string; bordereau: string; status: string; sent_at: string; expected_at: string; item_ids: string[]; order_id: string;
  partner: { name: string } | null; order: { patient: { first_name: string; last_name: string; file_number: string } | null } | null };

/** Sous-traitance : laboratoires de référence et suivi des envois (retards en tête). */
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requireRole(["admin", "labo"]);
  const sp = await searchParams;
  const supabase = await createClient();
  const today = new Date().toISOString().slice(0, 10);
  const [{ data: partners }, { data: refs }] = await Promise.all([
    supabase.from("lab_partners").select("id, name, city, contact, tat_days").eq("active", true).order("name"),
    supabase.from("lab_referrals").select("id, bordereau, status, sent_at, expected_at, item_ids, order_id, partner:lab_partners(name), order:lab_orders(patient:patients(first_name, last_name, file_number))")
      .order("expected_at").limit(300),
  ]);
  const all = (refs ?? []) as unknown as Ref[];
  const open = all.filter((r) => r.status === "envoye");
  const late = open.filter((r) => r.expected_at < today);
  const itemIds = [...new Set(all.flatMap((r) => r.item_ids))];
  const { data: its } = itemIds.length ? await supabase.from("lab_order_items").select("id, test_name").in("id", itemIds) : { data: [] };
  const tn = new Map((its ?? []).map((i) => [i.id as string, i.test_name as string]));
  const row = (r: Ref) => (
    <tr key={r.id} data-referral={r.bordereau}>
      <td><Link href={`/labo/sous-traitance/${r.id}`} className="font-mono font-medium">{r.bordereau}</Link></td>
      <td>{r.order?.patient ? <Link href={`/labo/${r.order_id}`}>{fullName(r.order.patient)}</Link> : "—"}</td>
      <td>{r.partner?.name}</td><td>{r.item_ids.map((i) => tn.get(i)).filter(Boolean).join(", ")}</td>
      <td>{dateFr(r.sent_at)}</td>
      <td>{r.status === "envoye" ? (r.expected_at < today ? <Badge tone="danger">en retard · attendu le {dateFr(r.expected_at)}</Badge> : <>attendu le {dateFr(r.expected_at)}</>)
        : r.status === "resultat_recu" ? <Badge tone="ok">résultat reçu</Badge> : <Badge>annulé</Badge>}</td>
      <td>{r.status === "envoye" && <div className="flex gap-1">
        <form action={referralStep.bind(null, r.id, "resultat_recu")}><Submit variant="secondary" pendingText="…">Résultat reçu</Submit></form>
        <form action={referralStep.bind(null, r.id, "annule")}><Submit variant="ghost" pendingText="…">Annuler</Submit></form></div>}</td>
    </tr>);
  return (
    <>
      <PageHeader title="Sous-traitance" subtitle={`${open.length} envoi(s) en cours${late.length ? ` · ${late.length} en retard` : ""}`} />
      {sp.ok === "partenaire" && <Notice tone="ok">Laboratoire de référence ajouté.</Notice>}
      {sp.ok === "annule" && <Notice tone="ok">Envoi annulé.</Notice>}
      {sp.erreur && <Notice tone="danger"><span data-erreur>{sp.erreur}</span></Notice>}
      <Card title="Envois en cours">
        <p className="mb-2 text-sm text-muted">Pour envoyer une analyse, ouvrez la demande au laboratoire : bloc « Sous-traitance ».</p>
        <Table head={["Bordereau", "Patient", "Laboratoire", "Analyses", "Envoyé le", "Retour", ""]} empty="Aucun envoi en cours.">{open.map(row)}</Table>
      </Card>
      <Card title="Historique">
        <Table head={["Bordereau", "Patient", "Laboratoire", "Analyses", "Envoyé le", "Statut", ""]} empty="Aucun envoi terminé.">{all.filter((r) => r.status !== "envoye").slice(0, 50).map(row)}</Table>
      </Card>
      <Card title="Laboratoires de référence">
        <Table head={["Laboratoire", "Ville", "Contact", "Délai habituel"]} empty="Aucun laboratoire de référence : ajoutez ceux avec qui l'établissement travaille.">
          {(partners ?? []).map((p) => <tr key={p.id} data-partner={p.name}><td className="font-medium">{p.name}</td><td>{p.city}</td><td>{p.contact}</td><td>{p.tat_days} j</td></tr>)}
        </Table>
        <form action={savePartner} className="mt-3 grid gap-3 md:grid-cols-[2fr_1fr_2fr_7rem_auto] md:items-end" data-partner-form>
          <Field label="Laboratoire"><Input name="name" required /></Field>
          <Field label="Ville"><Input name="city" /></Field>
          <Field label="Contact"><Input name="contact" placeholder="Téléphone, courriel" /></Field>
          <Field label="Délai (jours)"><Input type="number" name="tat_days" min={1} max={90} defaultValue={7} /></Field>
          <Submit variant="secondary">Ajouter</Submit>
        </form>
      </Card>
    </>
  );
}
