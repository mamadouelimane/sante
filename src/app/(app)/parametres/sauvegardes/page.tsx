import { Badge, Card, LinkButton, Notice, PageHeader, Stat, Table, Td } from "@/components/ui";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateTimeFr } from "@/lib/format";
import { BackupTool } from "./backup-tool";
import { AutoBackupTool } from "./auto-backup-tool";

export const metadata = { title: "Sauvegardes" };
const DAY = 86_400_000;

export default async function Page() {
  const staff = await requireRole(["admin"]);
  const supabase = await createClient();
  const [{ data: ck }, { data: arch, error: archiveError }, { data: separate, error: separateError }] = await Promise.all([
    supabase.from("clinics").select("backup_key_fingerprint, backup_key_set_at").eq("id", staff.clinic_id).maybeSingle(),
    supabase.from("backup_archives").select("id, created_at, size_bytes, total_rows, storage, key_fingerprint").order("created_at", { ascending: false }).limit(20),
    supabase.from("backup_archives").select("created_at").eq("clinic_id", staff.clinic_id).eq("storage", "stockage")
      .order("created_at", { ascending: false }).limit(1).maybeSingle(),
  ]);
  const { data, error: journalError } = await supabase.from("backup_runs").select("id, kind, ok, total_rows, size_bytes, sha256, backup_created_at, note, created_at, author:profiles(full_name)").order("created_at", { ascending: false }).limit(50);
  type R = { id: string; kind: string; ok: boolean; total_rows: number; size_bytes: number | null; sha256: string | null; backup_created_at: string | null; note: string | null; created_at: string; author: { full_name: string } | null };
  const runs = (data ?? []) as unknown as R[];
  const lastBackup = runs.find((r) => r.kind === "sauvegarde" && r.ok);
  const lastTest = runs.find((r) => r.kind === "test_restauration" && r.ok);
  const ageDays = (d?: string) => (d ? Math.floor((Date.now() - new Date(d).getTime()) / DAY) : null);
  const b = ageDays(lastBackup?.created_at), t = ageDays(lastTest?.created_at);
  return (
    <>
      <PageHeader title="Sauvegardes et plan de reprise" subtitle="Archives chiffrées, vérification du contenu et préparation de la reprise"
        actions={<><LinkButton variant="secondary" href="/parametres/sauvegardes/copies">Copies (règle 3-2-1)</LinkButton><LinkButton variant="secondary" href="/protection-donnees">Protection des données</LinkButton></>} />
      {(archiveError || separateError || journalError) && <Notice tone="danger">Une partie des preuves de sauvegarde est indisponible.</Notice>}
      {!journalError && (b === null || b > 7) && <Notice tone="danger">{b === null ? "Aucune sauvegarde n'a encore été faite." : `Dernière sauvegarde il y a ${b} jours.`} Faites-en une au moins une fois par semaine.</Notice>}
      {!journalError && (t === null || t > 31) && <Notice tone="warn">{t === null ? "Aucune sauvegarde n'a encore été testée." : `Dernier contrôle d’archive réussi il y a ${t} jours.`} Une sauvegarde non testée n&apos;est pas une sauvegarde : testez-en une chaque mois.</Notice>}
      <div className="my-6 grid gap-4 sm:grid-cols-4">
        <Stat label="Dernière sauvegarde" value={lastBackup ? dateTimeFr(lastBackup.created_at) : "Jamais"} hint={lastBackup ? `${lastBackup.total_rows.toLocaleString("fr-FR")} enregistrements` : undefined} />
        <Stat label="Dernier contrôle d’archive réussi" value={lastTest ? dateTimeFr(lastTest.created_at) : "Jamais"} hint={lastTest?.backup_created_at ? `sauvegarde du ${dateTimeFr(lastTest.backup_created_at)}` : undefined} />
        <Stat label="Dernière archive hors de la base"
          value={separateError ? "Indisponible" : separate ? dateTimeFr(separate.created_at) : "Aucune"}
          hint="Le stockage hors de la base peut relever du même compte d’hébergement." />
        <Stat label="Objectifs" value="24 h · 4 h" hint="perte de données maximale · délai de reprise ; chaque sauvegarde est aussi inscrite au registre d'intégrité" />
      </div>
      <p className="mb-4 text-sm text-muted">Le contrôle d’archive vérifie le déchiffrement et le contenu. La preuve de reprise exige une restauration sur un environnement isolé, avec les pièces jointes et les accès.</p>
      <div className="mb-6"><AutoBackupTool clinic={{ id: staff.clinic_id, name: staff.clinic.name }} fingerprint={ck?.backup_key_fingerprint ?? null} keySetAt={ck?.backup_key_set_at ?? null} archives={arch ?? []} /></div>
      <h2 className="mb-3 text-lg font-bold">Sauvegarde manuelle sur ce poste</h2>
      <BackupTool clinic={{ id: staff.clinic_id, name: staff.clinic.name }} />
      <h2 className="mb-3 mt-8 text-lg font-bold">Journal</h2>
      <Table head={["Date", "Opération", "Enregistrements", "Taille", "Empreinte", "Résultat", "Par"]} empty="Aucune opération.">
        {runs.map((r) => (
          <tr key={r.id} data-run={r.kind}>
            <Td>{dateTimeFr(r.created_at)}</Td>
            <Td>{r.kind === "sauvegarde" ? "Sauvegarde" : `Test de la sauvegarde du ${r.backup_created_at ? dateTimeFr(r.backup_created_at) : "?"}`}</Td>
            <Td className="tabular-nums">{r.total_rows.toLocaleString("fr-FR")}</Td>
            <Td className="tabular-nums">{r.size_bytes ? `${Math.round(r.size_bytes / 1024)} Ko` : "—"}</Td>
            <Td className="font-mono text-xs">{r.sha256?.slice(0, 12) ?? "—"}</Td>
            <Td><Badge tone={r.ok ? "ok" : "danger"}>{r.ok ? "Réussi" : "Échec"}</Badge>{r.note && <div className="text-xs text-muted">{r.note}</div>}</Td>
            <Td className="text-muted">{r.author?.full_name ?? "—"}</Td>
          </tr>
        ))}
      </Table>
      <div className="mt-8 grid gap-6 lg:grid-cols-2">
        <Card title="Plan de reprise d'activité">
          <ol className="list-decimal space-y-2 pl-5 text-sm">
            <li><b>Panne d&apos;Internet ou du serveur :</b> passer en mode dégradé. Les tablettes déjà ouvertes gardent la fiche de secours et la saisie des constantes hors ligne ; tenir le registre papier des admissions, des encaissements et des délivrances.</li>
            <li><b>Prévenir</b> le référent informatique et la direction ; noter l&apos;heure de début de l&apos;incident.</li>
            <li><b>Base de données indisponible ou corrompue :</b> restaurer d&apos;abord la sauvegarde automatique de l&apos;hébergeur (restauration à un instant donné) ; à défaut, la dernière sauvegarde chiffrée testée, dans une base neuve, avec le script fourni dans le code source (<span className="font-mono">scripts/dechiffrer-sauvegarde.mjs</span>).</li>
            <li><b>Vérifier</b> après restauration : nombre de patients et de factures conformes au journal ci-dessus, connexion de chaque rôle, dernière facture et dernière ordonnance.</li>
            <li><b>Ressaisir</b> le registre papier tenu pendant l&apos;incident, puis clore l&apos;incident avec un compte rendu (cause, durée, données perdues).</li>
          </ol>
        </Card>
        <Card title="Bonnes pratiques">
          <ul className="list-disc space-y-2 pl-5 text-sm">
            <li>Une sauvegarde par semaine au minimum, en plus des sauvegardes automatiques quotidiennes de l&apos;hébergeur.</li>
            <li>Trois copies, sur deux supports différents, dont une hors de l&apos;établissement (règle 3-2-1).</li>
            <li>Phrase secrète conservée sous pli scellé par la direction, jamais sur le même support que la sauvegarde.</li>
            <li>Un test de restauration par mois, consigné ici ; un exercice de reprise complet par an.</li>
            <li>Les fichiers contiennent des données de santé : rangement sous clé, conformément à la loi sur les données personnelles.</li>
          </ul>
        </Card>
      </div>
    </>
  );
}
