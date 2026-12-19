import Link from "next/link";
import { Badge, Card, Field, Input, Notice, PageHeader, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { requireRole } from "@/lib/session";
import { createClient, createServiceClient } from "@/lib/supabase/server";
import { dateFr, dateTimeFr } from "@/lib/format";
import { getConnector, MODE_LABEL } from "@/lib/national";
import { prepareBirth, prepareDeath } from "./actions";
import { CIVIL_STATUS as ST } from "@/lib/civil";

export const metadata = { title: "État civil" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "medecin", "infirmier", "accueil"]);
  const sp = await searchParams;
  const supabase = await createClient();
  const since = new Date(Date.now() - 60 * 86_400_000).toISOString();
  const newborn = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(sp.naissance ?? "") ? sp.naissance : null;
  const birthQuery = supabase.from("newborns").select("id, sex, rank, alive, born_at, delivery:deliveries!inner(delivered_at, pregnancy:pregnancies(patient:patients(first_name, last_name)))")
    .eq("alive", true);
  const targetedDeclaration = newborn ? await supabase.from("civil_declarations").select("id").eq("newborn_id", newborn).maybeSingle() : null;
  const [{ data: decl }, { data: births }, { data: deaths }, c] = await Promise.all([
    supabase.from("civil_declarations").select("id, kind, number, status, created_at, data, reference, newborn_id, death_id").order("created_at", { ascending: false }).limit(200),
    newborn ? birthQuery.eq("id", newborn) : birthQuery.gte("delivery.delivered_at", since).limit(200),
    // décès certifiés : identité et date seulement (le contenu médical du certificat reste réservé aux médecins)
    createServiceClient().from("death_certificates").select("id, died_at, status, patient:patients(first_name, last_name)").eq("clinic_id", staff.clinic_id).eq("status", "certifie").gte("died_at", since).limit(200),
    getConnector(supabase, "etat_civil"),
  ]);
  const done = new Set((decl ?? []).flatMap((d) => [d.newborn_id, d.death_id]).filter(Boolean));
  type B = { id: string; sex: string; rank: number; born_at: string | null; delivery: { delivered_at: string; pregnancy: { patient: { first_name: string; last_name: string } } } };
  type D = { id: string; died_at: string; patient: { first_name: string; last_name: string } };
  const todoB = ((births ?? []) as unknown as B[]).filter((b) => !done.has(b.id) && !targetedDeclaration?.data);
  const todoD = ((deaths ?? []) as unknown as D[]).filter((d) => !done.has(d.id));
  return (
    <>
      <PageHeader title="Déclarations d'état civil" subtitle={`Naissances et décès survenus dans l'établissement · transmission : ${MODE_LABEL[c.mode]}`} />
      {targetedDeclaration?.data && <Notice tone="info"><Link className="underline" href={`/etat-civil/${targetedDeclaration.data.id}`}>Ouvrir la déclaration déjà préparée</Link></Notice>}
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      {c.mode === "simulation" && <Notice tone="info">Transmission en <b>simulation</b> : les contrôles sont faits mais rien ne part. Imprimez la déclaration (avec QR code de vérification) pour le centre d&apos;état civil, ou passez le connecteur en mode API (Paramètres → Connecteurs nationaux).</Notice>}
      <div className="mb-6 grid gap-6 lg:grid-cols-2">
        <Card title={`Naissances à déclarer (${todoB.length})`}>
          {todoB.length === 0 ? <p className="text-sm text-muted">{newborn ? "Aucun dossier de naissance à préparer pour cette sélection." : "Aucune naissance en attente sur les 60 derniers jours."}</p> : todoB.map((b) => (
            <details key={b.id} open={newborn === b.id} className="border-b border-line py-2" data-birth={b.id}>
              <summary className="cursor-pointer text-sm">{dateTimeFr(b.born_at ?? b.delivery.delivered_at)} · {b.sex === "F" ? "fille" : b.sex === "M" ? "garçon" : "enfant"} de {b.delivery.pregnancy.patient.first_name} {b.delivery.pregnancy.patient.last_name} (rang {b.rank})</summary>
              <form action={prepareBirth} className="mt-2 grid gap-2 sm:grid-cols-2">
                <input type="hidden" name="newborn" value={b.id} />
                <Field label="Prénom de l'enfant"><Input name="enfant_prenom" required /></Field>
                <Field label="Nom de l'enfant"><Input name="enfant_nom" required /></Field>
                <Field label="Prénom du père"><Input name="pere_prenom" /></Field>
                <Field label="Nom du père"><Input name="pere_nom" /></Field>
                <Field label="NIN du père"><Input name="pere_nin" /></Field>
                <div className="flex items-end"><Submit>Préparer la déclaration</Submit></div>
              </form>
            </details>))}
        </Card>
        <Card title={`Décès à déclarer (${todoD.length})`}>
          {todoD.length === 0 ? <p className="text-sm text-muted">Aucun décès certifié en attente.</p> : todoD.map((d) => (
            <form key={d.id} action={prepareDeath} className="flex items-center justify-between border-b border-line py-2 text-sm" data-death={d.id}>
              <input type="hidden" name="death" value={d.id} />
              <span>{d.patient.first_name} {d.patient.last_name} · décédé(e) le {dateTimeFr(d.died_at)}</span>
              <Submit variant="secondary">Préparer</Submit>
            </form>))}
          <p className="mt-2 text-xs text-muted">Seuls les certificats de décès certifiés peuvent être déclarés. La cause du décès n&apos;est jamais transmise à l&apos;état civil.</p>
        </Card>
      </div>
      <Table head={["Déclaration", "Personne", "Date", "État", "Référence"]} empty="Aucune déclaration.">
        {(decl ?? []).map((d) => { const x = d.data as Record<string, string>; return (
          <tr key={d.id} data-decl={d.number}>
            <Td><Link className="font-medium hover:underline" href={`/etat-civil/${d.id}`}>{d.number}</Link><div className="text-xs text-muted">{d.kind === "naissance" ? "Naissance" : "Décès"}</div></Td>
            <Td className="text-sm">{d.kind === "naissance" ? `${x.enfant_prenom ?? ""} ${x.enfant_nom ?? ""}` : `${x.defunt_prenom ?? ""} ${x.defunt_nom ?? ""}`}</Td>
            <Td className="text-sm">{dateFr(x.ne_le ?? x.decede_le)}</Td>
            <Td><Badge tone={ST[d.status][1]}>{ST[d.status][0]}</Badge></Td>
            <Td className="font-mono text-xs">{d.reference ?? "—"}</Td>
          </tr>); })}
      </Table>
    </>
  );
}
