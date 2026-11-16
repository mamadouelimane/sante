import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, Card, Notice, PageHeader, Stat, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateTimeFr } from "@/lib/format";
import { KINDS, type Kind, type Parsed } from "@/lib/importers";
import { abandonImport, runImport } from "../actions";

export const metadata = { title: "Reprise de données" };

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  await requireRole(["admin"]);
  const { id } = await params;
  const sp = await searchParams;
  const supabase = await createClient();
  const { data: b } = await supabase.from("import_batches").select("*").eq("id", id).maybeSingle();
  if (!b) notFound();
  const rows = (b.rows ?? []) as Parsed[];
  const bad = rows.filter((r) => r.errors.length);
  const dups = rows.filter((r) => !r.errors.length && r.duplicate);
  const kind = b.kind as Kind;
  const preview = (r: Parsed) => kind === "patients"
    ? `${r.data.first_name} ${r.data.last_name}${r.data.birth_date ? ` · ${r.data.birth_date}` : ""}${r.data.legacy_number ? ` · ancien n° ${r.data.legacy_number}` : ""}`
    : kind === "actes" ? `${r.data.name} · ${r.data.price} FCFA` : `${r.data.dci} ${r.data.strength ?? ""} ${r.data.form}`;

  return (
    <>
      <PageHeader title={`Reprise : ${KINDS[kind].label}`} subtitle={`${b.filename ?? "fichier"} · ${dateTimeFr(b.created_at)}`} actions={<Link className="text-sm text-primary" href="/parametres/import">← Reprise de données</Link>} />
      {sp.ok && <Notice tone="ok">{b.imported} ligne(s) importée(s).{kind === "patients" ? " Chaque patient a reçu un nouveau numéro de dossier ; l'ancien reste cherchable." : ""}</Notice>}
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      <div className="mb-6 grid gap-4 sm:grid-cols-4" data-import-stats>
        <Stat label="Lignes lues" value={b.total} />
        <Stat label="Prêtes à importer" value={b.valid} />
        <Stat label="Avec erreurs" value={bad.length} hint="ignorées" />
        <Stat label="Doublons probables" value={dups.length} hint="ignorés sauf choix contraire" />
      </div>
      {b.status === "apercu" && (
        <Card title="Valider l'import">
          <div className="flex flex-wrap items-center gap-4">
            <form action={runImport.bind(null, id)} className="flex flex-wrap items-center gap-4">
              {dups.length > 0 && <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="include_duplicates" value="1" className="h-4 w-4" />Importer aussi les {dups.length} doublon(s) probable(s)</label>}
              <Submit pendingText="Import en cours…">Importer {b.valid} ligne(s)</Submit>
            </form>
            <form action={abandonImport.bind(null, id)}><Submit variant="ghost">Abandonner</Submit></form>
          </div>
        </Card>
      )}
      {b.status !== "apercu" && <Notice tone="info">Statut : {b.status === "importe" ? `importé le ${dateTimeFr(b.imported_at)} (${b.imported} lignes)` : "abandonné"}.</Notice>}
      {(bad.length > 0 || dups.length > 0) && (
        <div className="mt-6">
          <Table head={["Ligne", "Contenu", "Problème"]}>
            {[...bad, ...dups].sort((x, y) => x.line - y.line).slice(0, 300).map((r) => (
              <tr key={r.line} data-import-line={r.line}>
                <Td className="tabular-nums">{r.line}</Td>
                <Td>{preview(r)}</Td>
                <Td>{r.errors.length ? <span className="text-danger">{r.errors.join(" ; ")}</span> : <Badge tone="warn">Doublon : {r.duplicate}</Badge>}</Td>
              </tr>
            ))}
          </Table>
        </div>
      )}
      {rows.length > 0 && b.status === "apercu" && (
        <details className="mt-6 text-sm"><summary className="cursor-pointer font-semibold">Aperçu des 20 premières lignes valides</summary>
          <ul className="mt-2 list-disc pl-6">{rows.filter((r) => !r.errors.length && !r.duplicate).slice(0, 20).map((r) => <li key={r.line}>{preview(r)}</li>)}</ul>
        </details>
      )}
    </>
  );
}
