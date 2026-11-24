import Link from "next/link";
import { Badge, Card, Notice, PageHeader, Table, Td } from "@/components/ui";
import { PrintButton } from "@/components/print-button";
import { requireRole } from "@/lib/session";
import { createClient, createServiceClient } from "@/lib/supabase/server";
import { dateTimeFr } from "@/lib/format";
import { OP_LABEL, merkleProof } from "@/lib/ledger";

export const metadata = { title: "Certificat d'intégrité" };
type H = { seq: number; at: string; op: string; empreinte: string; entree: string; auteur: string | null; bloc: number | null; bloc_empreinte: string | null; ancrage: string | null; ancre_le: string | null };
type R = { type: string; table: string; id: string; etat: "intact" | "altere" | "supprime" | "non_enregistre"; empreinte_actuelle: string | null; patient_id: string | null; historique: H[] };
const ETAT: Record<R["etat"], [string, "ok" | "danger" | "warn"]> = {
  intact: ["Intact : identique à sa dernière version enregistrée", "ok"], altere: ["Altéré : modifié en dehors de l'application", "danger"],
  supprime: ["Supprimé (la suppression est inscrite au registre)", "warn"], non_enregistre: ["Absent du registre", "warn"],
};

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "direction", "qualite", "medecin"]);
  const sp = await searchParams;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("record_integrity", { p_table: sp.table ?? "", p_id: sp.id ?? "" });
  if (error || !data) return <Notice tone="danger">{error?.message ?? "Document introuvable."}</Notice>;
  const r = data as R;
  const last = r.historique[r.historique.length - 1];
  // chemin de Merkle de la dernière version (lecture du bloc avec la clé de service, après contrôle d'accès ci-dessus)
  let proof: ReturnType<typeof merkleProof> | null = null;
  if (last?.bloc) {
    const admin = createServiceClient();
    const { data: blk } = await admin.from("ledger_blocks").select("first_seq, last_seq").eq("clinic_id", staff.clinic_id).eq("height", last.bloc).maybeSingle();
    if (blk) {
      const { data: es } = await admin.from("ledger_entries").select("seq, entry_hash").eq("clinic_id", staff.clinic_id).gte("seq", blk.first_seq).lte("seq", blk.last_seq).order("seq").limit(100000);
      const hashes = (es ?? []).map((e) => e.entry_hash as string);
      proof = merkleProof(hashes, (es ?? []).findIndex((e) => e.seq === last.seq));
    }
  }
  const [txt, tone] = ETAT[r.etat];
  return (
    <>
      <PageHeader title="Certificat d'intégrité" subtitle={`${r.type} · identifiant ${r.id}`} actions={<><PrintButton /><Link className="text-sm text-primary" href={r.patient_id ? `/patients/${r.patient_id}/integrite` : "/securite/registre"}>← Retour</Link></>} />
      <div className="mb-6 flex items-center gap-3" data-integrity={r.etat}><Badge tone={tone}>{txt}</Badge><span className="text-sm text-muted">vérifié le {dateTimeFr(new Date().toISOString())} par {staff.full_name}</span></div>
      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Empreintes">
          <dl className="space-y-2 text-sm">
            <div><dt className="text-muted">Empreinte actuelle du document (SHA-256)</dt><dd className="break-all font-mono text-xs">{r.empreinte_actuelle ?? "—"}</dd></div>
            <div><dt className="text-muted">Dernière empreinte inscrite au registre</dt><dd className="break-all font-mono text-xs">{last?.empreinte ?? "—"}</dd></div>
            <div><dt className="text-muted">Entrée de registre n° {last?.seq}</dt><dd className="break-all font-mono text-xs">{last?.entree}</dd></div>
          </dl>
        </Card>
        <Card title="Scellement et ancrage">
          {last?.bloc ? (
            <dl className="space-y-2 text-sm">
              <div><dt className="text-muted">Bloc n° {last.bloc}</dt><dd className="break-all font-mono text-xs">{last.bloc_empreinte}</dd></div>
              <div><dt className="text-muted">Racine de Merkle recalculée depuis cette entrée</dt><dd className="break-all font-mono text-xs" data-merkle-root>{proof?.root}</dd></div>
              <div><dt className="text-muted">Chemin de Merkle</dt><dd className="text-xs">{proof?.path.length ?? 0} étape(s) jusqu&apos;à la racine</dd></div>
              <div><dt className="text-muted">Ancrage public</dt><dd>{last.ancrage === "soumis" ? <Badge tone="ok">Ancré sur Bitcoin via OpenTimestamps le {last.ancre_le ? dateTimeFr(last.ancre_le) : ""}</Badge> : <Badge>En attente d&apos;ancrage</Badge>}</dd></div>
            </dl>
          ) : <p className="text-sm text-muted">Cette version n&apos;est pas encore scellée : elle le sera dans le bloc de cette nuit.</p>}
        </Card>
      </div>
      <Card title="Historique des versions" className="mt-6">
        <Table head={["N°", "Date", "Opération", "Par", "Empreinte du contenu", "Bloc"]}>
          {r.historique.map((x) => (
            <tr key={x.seq}><Td className="tabular-nums">{x.seq}</Td><Td className="whitespace-nowrap text-sm">{dateTimeFr(x.at)}</Td><Td>{OP_LABEL[x.op] ?? x.op}</Td>
              <Td className="text-sm">{x.auteur ?? "—"}</Td><Td className="font-mono text-xs">{x.empreinte.slice(0, 24)}…</Td><Td className="text-sm">{x.bloc ? `n° ${x.bloc}` : "à sceller"}</Td></tr>
          ))}
        </Table>
      </Card>
      <p className="mt-4 text-xs text-muted">Ce certificat prouve que le document n&apos;a pas changé depuis la date de son inscription au registre. L&apos;empreinte ne permet pas de reconstituer le contenu du document.</p>
    </>
  );
}
