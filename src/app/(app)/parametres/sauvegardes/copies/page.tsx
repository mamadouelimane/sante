import Link from "next/link";
import { Badge, Card, Field, Input, Notice, PageHeader, Select, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, dateTimeFr } from "@/lib/format";
import { MEDIUM, rule321, type BackupStatus } from "@/lib/data-protection";
import { addBackupCopy, verifyBackupCopy } from "../../../protection-donnees/actions";

export const metadata = { title: "Copies des sauvegardes" };
export const dynamic = "force-dynamic";
const OK: Record<string, string> = { copie: "Copie enregistrée.", verifiee: "Copie vérifiée." };

/** Où se trouve chaque copie des sauvegardes : règle 3-2-1 (trois copies, deux supports, une hors site). */
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requireRole(["admin"]);
  const sp = await searchParams;
  const supabase = await createClient();
  const [{ data: st }, { data: runs }, { data: autos }, { data: copies }] = await Promise.all([
    supabase.rpc("backup_status"),
    supabase.from("backup_runs").select("sha256, backup_created_at, created_at, total_rows").eq("kind", "sauvegarde").eq("ok", true).not("sha256", "is", null).order("created_at", { ascending: false }).limit(15),
    supabase.from("backup_archives").select("sha256, created_at, total_rows").order("created_at", { ascending: false }).limit(15),
    supabase.from("backup_copies").select("*").order("created_at", { ascending: false }).limit(200),
  ]);
  const s = st as BackupStatus | null;
  const backups = [...(runs ?? []).map((r) => ({ sha: r.sha256 as string, at: (r.backup_created_at ?? r.created_at) as string, rows: r.total_rows, auto: false })), ...(autos ?? []).map((r) => ({ sha: r.sha256 as string, at: r.created_at as string, rows: r.total_rows, auto: true }))]
    .filter((x, i, a) => x.sha && a.findIndex((y) => y.sha === x.sha) === i).sort((a, b) => b.at.localeCompare(a.at)).slice(0, 15);
  return (
    <>
      <PageHeader title="Copies des sauvegardes" subtitle="Trois copies, sur deux supports différents, dont une hors site (et si possible une hors ligne, à l'abri d'un rançongiciel)"
        actions={<Link className="text-sm text-primary" href="/parametres/sauvegardes">← Sauvegardes</Link>} />
      {sp.ok && OK[sp.ok] && <Notice tone="ok">{OK[sp.ok]}</Notice>}
      {sp.erreur && <Notice tone="danger"><span data-erreur>{sp.erreur}</span></Notice>}
      <Notice tone={rule321(s) ? "ok" : "warn"}><span data-regle={rule321(s) ? "ok" : "non"}>{rule321(s) ? "Règle 3-2-1 respectée pour la dernière sauvegarde." : `Dernière sauvegarde : ${s?.copies ?? 0} copie(s) sur ${s?.media ?? 0} support(s), ${s?.offsite ?? 0} hors site. Il faut 3 copies, 2 supports, 1 hors site.`}</span></Notice>
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="flex flex-col gap-4 lg:col-span-2">
          {backups.length === 0 && <Card><p className="text-sm text-muted">Aucune sauvegarde : lancez-en une depuis « Sauvegardes ».</p></Card>}
          {backups.map((bk) => { const cs = (copies ?? []).filter((c) => c.backup_sha256 === bk.sha); const media = new Set(cs.map((c) => c.medium)).size; const ok = cs.length >= 3 && media >= 2 && cs.some((c) => c.offsite); return (
            <Card key={bk.sha} title={`Sauvegarde du ${dateTimeFr(bk.at)}${bk.auto ? " (automatique)" : ""}`}>
              <div className="mb-2 flex flex-wrap items-center gap-2 text-xs" data-sauvegarde={bk.sha.slice(0, 12)}>
                <Badge tone={ok ? "ok" : "warn"}>{cs.length} copie(s) · {media} support(s) · {cs.filter((c) => c.offsite).length} hors site</Badge>
                <span className="font-mono text-muted">empreinte {bk.sha.slice(0, 16)}…</span>{bk.rows != null && <span className="text-muted">{bk.rows} lignes</span>}
              </div>
              {cs.length > 0 && (
                <Table head={["Support", "Emplacement", "Hors site", "Hors ligne", "Vérifiée", ""]}>
                  {cs.map((c) => (
                    <tr key={c.id}><Td>{MEDIUM[c.medium]}</Td><Td>{c.location}</Td><Td>{c.offsite ? "Oui" : "—"}</Td><Td>{c.offline ? "Oui" : "—"}</Td>
                      <Td>{c.verified ? `Oui, ${dateFr(c.verified_at)}` : <Badge tone="warn">Non</Badge>}</Td>
                      <Td>{!c.verified && <form action={verifyBackupCopy.bind(null, c.id)}><Submit variant="ghost" pendingText="…">Marquer vérifiée</Submit></form>}</Td></tr>
                  ))}
                </Table>
              )}
            </Card>
          ); })}
        </div>
        <Card title="Déclarer une copie">
          <form action={addBackupCopy} className="flex flex-col gap-2" data-copie-form>
            <Field label="Sauvegarde copiée"><Select name="backup">{backups.map((bk) => <option key={bk.sha} value={`${bk.sha}|${bk.at.slice(0, 10)}`}>{dateTimeFr(bk.at)} · {bk.sha.slice(0, 10)}</option>)}</Select></Field>
            <Field label="Support"><Select name="medium">{Object.entries(MEDIUM).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
            <Field label="Emplacement *"><Input name="location" required placeholder="Coffre de la direction, site de Thiès…" /></Field>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="offsite" value="1" />Hors site (autre bâtiment ou autre ville)</label>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="offline" value="1" />Hors ligne (débranché du réseau)</label>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="verified" value="1" />Empreinte vérifiée (fichier lisible et identique)</label>
            <Field label="Remarque"><Input name="note" /></Field>
            <Submit>Enregistrer la copie</Submit>
          </form>
          <p className="mt-2 text-xs text-muted">La copie est reliée à sa sauvegarde par l&apos;empreinte SHA-256 : comparez-la avec celle du fichier pour vérifier qu&apos;il est intact.</p>
        </Card>
      </div>
    </>
  );
}
