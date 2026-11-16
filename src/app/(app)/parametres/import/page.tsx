import Link from "next/link";
import { Badge, Card, Field, Input, Notice, PageHeader, Select, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateTimeFr } from "@/lib/format";
import { KINDS, type Kind } from "@/lib/importers";
import { uploadImport } from "./actions";

export const metadata = { title: "Reprise de données" };
const STATUS: Record<string, [string, "warn" | "ok" | "neutral"]> = { apercu: ["À valider", "warn"], importe: ["Importé", "ok"], abandonne: ["Abandonné", "neutral"] };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requireRole(["admin"]);
  const sp = await searchParams;
  const supabase = await createClient();
  const { data } = await supabase.from("import_batches").select("id, kind, filename, status, total, valid, imported, created_at, author:profiles(full_name)").order("created_at", { ascending: false }).limit(50);
  type B = { id: string; kind: Kind; filename: string | null; status: string; total: number; valid: number; imported: number; created_at: string; author: { full_name: string } | null };
  return (
    <>
      <PageHeader title="Reprise de données" subtitle="Importez les patients, les actes et les médicaments de votre ancien logiciel ou de vos fichiers Excel" />
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      <div className="grid gap-6 lg:grid-cols-3">
        <Card title="Importer un fichier" className="lg:col-span-1">
          <form action={uploadImport} className="flex flex-col gap-3">
            <Field label="Données"><Select name="kind">{Object.entries(KINDS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</Select></Field>
            <Field label="Fichier CSV" hint="Depuis Excel : Fichier › Enregistrer sous › CSV (séparateur point-virgule). 5 000 lignes au maximum."><Input type="file" name="file" accept=".csv,text/csv,.txt" required /></Field>
            <Submit pendingText="Analyse…">Analyser le fichier</Submit>
            <p className="text-xs text-muted">Rien n&apos;est enregistré à cette étape : vous verrez d&apos;abord les lignes valides, les erreurs et les doublons.</p>
          </form>
        </Card>
        <Card title="Modèles de fichiers" className="lg:col-span-2">
          <div className="grid gap-4 sm:grid-cols-3 text-sm">
            {Object.entries(KINDS).map(([k, v]) => (
              <div key={k}>
                <a className="font-semibold text-primary" href={`/parametres/import/modele/${k}`}>Modèle « {v.label} » (CSV)</a>
                <ul className="mt-2 text-xs text-muted">{v.columns.map(([c, h]) => <li key={c}><span className="font-mono">{c}</span>{h ? ` — ${h}` : ""}</li>)}</ul>
              </div>
            ))}
          </div>
          <p className="mt-4 text-xs text-muted">Les noms de colonnes courants sont reconnus (« Prénoms », « Date de naissance », « Tél », « N° dossier »…). Les dates JJ/MM/AAAA et AAAA-MM-JJ sont acceptées. L&apos;ancien numéro de dossier est conservé et reste cherchable.</p>
        </Card>
      </div>
      <h2 className="mb-3 mt-8 text-lg font-bold">Historique</h2>
      <Table head={["Date", "Données", "Fichier", "Lignes", "Valides", "Importées", "Statut", "Par"]} empty="Aucune reprise pour l'instant.">
        {((data ?? []) as unknown as B[]).map((b) => (
          <tr key={b.id}>
            <Td><Link className="text-primary" href={`/parametres/import/${b.id}`}>{dateTimeFr(b.created_at)}</Link></Td>
            <Td>{KINDS[b.kind]?.label}</Td><Td className="text-muted">{b.filename}</Td>
            <Td className="tabular-nums">{b.total}</Td><Td className="tabular-nums">{b.valid}</Td><Td className="tabular-nums">{b.imported}</Td>
            <Td><Badge tone={STATUS[b.status]?.[1]}>{STATUS[b.status]?.[0]}</Badge></Td><Td className="text-muted">{b.author?.full_name}</Td>
          </tr>
        ))}
      </Table>
    </>
  );
}
