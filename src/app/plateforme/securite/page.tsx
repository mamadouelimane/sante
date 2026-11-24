import { Badge, Notice, PageHeader, Table, Td } from "@/components/ui";
import { createClient } from "@/lib/supabase/server";
import { since } from "@/lib/platform";

export const metadata = { title: "Sécurité et sauvegardes" };
type S = { clinic_id: string; clinic: string; is_demo: boolean; last_backup: string | null; last_backup_rows: number | null; last_test: string | null; last_test_ok: boolean | null;
  comptes: number; comptes_mfa: number; admins_sans_mfa: number; echecs_24h: number; ledger_entries: number; last_block: string | null; unanchored: number; last_verification: string | null; last_verification_ok: boolean | null };
const days = (d: string | null) => (d ? (Date.now() - new Date(d).getTime()) / 86400000 : Infinity);

export default async function Page() {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("platform_security");
  const rows = (data ?? []) as S[];
  const issues = rows.filter((r) => !r.is_demo && (days(r.last_backup) > 7 || days(r.last_test) > 31 || r.admins_sans_mfa > 0 || r.last_verification_ok === false)).length;
  return (
    <>
      <PageHeader title="Sécurité et sauvegardes de tous les établissements" subtitle="Sauvegardes et tests de restauration, double authentification, tentatives de connexion échouées, registre d'intégrité et ancrage public" />
      {error && <Notice tone="danger">{error.message}</Notice>}
      {issues > 0 ? <Notice tone="warn">{issues} établissement(s) demandent une action : sauvegarde de plus de 7 jours, test de plus d&apos;un mois, administrateur sans second facteur ou alerte d&apos;intégrité.</Notice>
        : <Notice tone="ok">Aucun établissement en défaut.</Notice>}
      <Table head={["Établissement", "Sauvegarde", "Test de restauration", "Double authentification", "Échecs de connexion (24 h)", "Registre d'intégrité"]}>
        {rows.map((r) => {
          const bOld = days(r.last_backup) > 7, tOld = days(r.last_test) > 31;
          return (
            <tr key={r.clinic_id} data-sec={r.clinic}>
              <Td><div className="font-medium">{r.clinic}</div>{r.is_demo && <Badge tone="warn">Démonstration</Badge>}</Td>
              <Td><Badge tone={bOld ? "danger" : "ok"}>{since(r.last_backup)}</Badge>{r.last_backup_rows ? <div className="text-xs text-muted">{r.last_backup_rows.toLocaleString("fr-FR")} enregistrements</div> : null}</Td>
              <Td><Badge tone={tOld || r.last_test_ok === false ? "danger" : "ok"}>{r.last_test ? `${since(r.last_test)}${r.last_test_ok === false ? " (échec)" : ""}` : "jamais"}</Badge></Td>
              <Td className="text-sm">{r.comptes_mfa} / {r.comptes} comptes{r.admins_sans_mfa > 0 && <div><Badge tone={r.is_demo ? "warn" : "danger"}>{r.admins_sans_mfa} admin. sans</Badge></div>}</Td>
              <Td className={`tabular-nums ${r.echecs_24h > 20 ? "font-semibold text-danger" : ""}`}>{r.echecs_24h}</Td>
              <Td className="text-sm">{r.ledger_entries.toLocaleString("fr-FR")} entrées · bloc {since(r.last_block)}
                <div className="mt-1 flex flex-wrap gap-1">{r.unanchored > 0 ? <Badge tone="warn">{r.unanchored} bloc(s) non ancré(s)</Badge> : r.last_block ? <Badge tone="ok">Ancré</Badge> : null}
                  {r.last_verification_ok === false ? <Badge tone="danger">Alerte d&apos;intégrité</Badge> : r.last_verification ? <Badge tone="ok">Vérifié {since(r.last_verification)}</Badge> : <Badge>Jamais vérifié</Badge>}</div></Td>
            </tr>
          );
        })}
      </Table>
      <p className="mt-3 text-xs text-muted">Chaque nuit, la plateforme scelle un bloc du registre de chaque établissement et ancre son empreinte sur la blockchain Bitcoin (OpenTimestamps). Les sauvegardes restent sous la responsabilité de chaque établissement : chiffrées sur son poste avec sa phrase secrète, jamais lisibles par la plateforme.</p>
    </>
  );
}
