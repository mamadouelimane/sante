import { Badge, Card, Field, Input, LinkButton, Notice, PageHeader, Select, Stat, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { dateFr, dateTimeFr } from "@/lib/format";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { recordRecoveryExercise } from "./actions";

export const metadata = { title: "Preuves de sécurité" };

const OUTCOMES = { reussi: "Réussi", partiel: "Partiel", echec: "Échec" } as const;
type Exercise = { id: number; exercised_on: string; restored_in_minutes: number; data_loss_minutes: number;
  outcome: keyof typeof OUTCOMES; evidence_reference: string };

export default async function Page({ searchParams }: { searchParams: Promise<{ ok?: string; erreur?: string }> }) {
  const [staff, filters, db] = await Promise.all([requireRole(["admin", "direction"]), searchParams, createClient()]);
  const [{ data: evidence, error }, { data: history, error: historyError }] = await Promise.all([
    db.rpc("establishment_security_evidence").maybeSingle(),
    db.from("security_recovery_exercises").select("id,exercised_on,restored_in_minutes,data_loss_minutes,outcome,evidence_reference")
      .eq("clinic_id", staff.clinic_id).order("exercised_on", { ascending: false }).order("id", { ascending: false }).limit(50),
  ]);
  const proof = evidence as { last_archive: string | null; last_off_db_archive: string | null;
    last_archive_check: string | null; pending_emergency: number } | null;
  const showDate = (value?: string | null) => error || !proof ? "Indisponible" : value ? dateTimeFr(value) : "Aucune preuve enregistrée";

  return (
    <>
      <PageHeader title="Preuves de sécurité" subtitle={staff.clinic.name}
        actions={<LinkButton href="/securite" variant="secondary">Sécurité et conformité</LinkButton>} />
      {filters.ok && <Notice tone="ok">Exercice enregistré dans le registre.</Notice>}
      {filters.erreur && <Notice tone="danger">{filters.erreur}</Notice>}
      {(error || !proof || historyError) && <Notice tone="warn">Certaines preuves sont indisponibles.</Notice>}
      <div className="my-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Dernière archive automatique" value={showDate(proof?.last_archive)} />
        <Stat label="Dernière archive hors de la base" value={showDate(proof?.last_off_db_archive)} hint="Peut relever du même hébergeur." />
        <Stat label="Dernier contrôle d’archive réussi" value={showDate(proof?.last_archive_check)} hint="Contrôle du contenu et du déchiffrement." />
        <Stat label="Accès d’urgence à revoir" value={proof?.pending_emergency ?? "Indisponible"} />
      </div>
      <nav aria-label="Contrôles et journaux" className="mb-6 flex flex-wrap gap-2">
        <LinkButton href="/securite?vue=urgences" variant="secondary">Revue des accès</LinkButton>
        <LinkButton href="/securite/registre" variant="secondary">Intégrité des dossiers</LinkButton>
        <LinkButton href="/securite/conformite" variant="secondary">Protection des données</LinkButton>
        {can(staff, ["admin"]) && <LinkButton href="/parametres/sauvegardes" variant="secondary">Sauvegardes</LinkButton>}
      </nav>
      <Card title="Exercices de restauration déclarés" className="mb-6">
        <p className="mb-4 text-sm text-muted">Consignez un exercice effectué sur un environnement isolé. La référence doit permettre de retrouver le rapport interne, sans inclure d’identité patient.</p>
        {historyError ? <Notice tone="warn">Registre indisponible.</Notice> : (
          <Table head={["Date", "Résultat déclaré", "Durée de reprise", "Perte de données", "Référence du rapport"]} empty="Aucun exercice déclaré.">
            {((history ?? []) as Exercise[]).map((row) => (
              <tr key={row.id}>
                <Td>{dateFr(row.exercised_on)}</Td>
                <Td><Badge tone={row.outcome === "reussi" ? "ok" : row.outcome === "partiel" ? "warn" : "danger"}>{OUTCOMES[row.outcome]}</Badge></Td>
                <Td>{row.restored_in_minutes} min</Td><Td>{row.data_loss_minutes} min</Td><Td>{row.evidence_reference}</Td>
              </tr>
            ))}
          </Table>
        )}
      </Card>
      {!historyError && <Card title="Consigner un exercice">
        <form action={recordRecoveryExercise} className="grid gap-3 sm:grid-cols-2">
          <Field label="Date de l’exercice"><Input type="date" name="date" required /></Field>
          <Field label="Résultat"><Select name="outcome" required>
            <option value="">Choisir le résultat</option>
            {Object.entries(OUTCOMES).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </Select></Field>
          <Field label="Durée de reprise (minutes)"><Input type="number" name="restore" min={0} max={525600} required /></Field>
          <Field label="Perte de données (minutes)"><Input type="number" name="loss" min={0} max={525600} required /></Field>
          <Field label="Référence du rapport interne"><Input name="reference" minLength={5} maxLength={180} required /></Field>
          <div className="self-end"><Submit>Enregistrer</Submit></div>
        </form>
      </Card>}
    </>
  );
}
