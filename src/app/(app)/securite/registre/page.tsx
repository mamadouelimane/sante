import Link from "next/link";
import { Badge, Card, Input, Notice, PageHeader, Stat, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateTimeFr } from "@/lib/format";
import { OP_LABEL } from "@/lib/ledger";
import { resealLedger, sealAndAnchor, verifyNow } from "./actions";

export const metadata = { title: "Registre d'intégrité des dossiers" };

type B = { id: number; height: number; created_at: string; first_seq: number; last_seq: number; entries: number; merkle_root: string; block_hash: string; anchor_status: string; anchor_calendar: string | null; anchored_at: string | null; anchor_error: string | null };
type V = { at: string; ok: boolean; entries: number; blocks: number; first_bad_seq: number | null; first_bad_block: number | null; records_checked: number; records_altered: number; details: { documents?: { table: string; libelle: string; id: string; raison: string }[] } };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "direction", "qualite"]);
  const sp = await searchParams;
  const supabase = await createClient();
  const [{ count }, { count: pending }, { data: blocks }, { data: ver }, { data: recent }, { data: sources }] = await Promise.all([
    supabase.from("ledger_entries").select("id", { count: "estimated", head: true }),
    supabase.from("ledger_entries").select("id", { count: "exact", head: true }).is("block_id", null),
    supabase.from("ledger_blocks").select("*").order("height", { ascending: false }).limit(30),
    supabase.from("ledger_verifications").select("*").order("at", { ascending: false }).limit(1).maybeSingle(),
    supabase.from("ledger_entries").select("seq, at, kind, record_table, record_id, op, entry_hash, block_id").order("seq", { ascending: false }).limit(15),
    supabase.from("ledger_sources").select("record_table, label, kind").order("label"),
  ]);
  const { data: reseals } = await supabase.from("ledger_reseals").select("id, at, reason, records, actor:profiles(full_name)").order("at", { ascending: false }).limit(10);
  const B = (blocks ?? []) as B[], v = ver as V | null;
  const label = new Map((sources ?? []).map((s) => [s.record_table, s.label]));
  const anchored = B.filter((b) => b.anchor_status === "soumis").length;
  return (
    <>
      <PageHeader title="Registre d'intégrité des dossiers médicaux" subtitle="Chaîne d'empreintes infalsifiable, scellée chaque jour en blocs et ancrée sur la blockchain Bitcoin (OpenTimestamps), sans qu'aucune donnée de santé ne sorte de l'hôpital"
        actions={<Link className="text-sm text-primary" href="/securite">← Sécurité</Link>} />
      {sp.ok && <Notice tone="ok">{sp.ok === "rien" ? "Aucune nouvelle entrée à sceller." : `Bloc n° ${sp.ok.split("-")[1]} scellé (${sp.ok.split("-")[2]} entrées).`} {Number(sp.ancres) > 0 ? `${sp.ancres} bloc(s) ancré(s) publiquement.` : ""} {Number(sp.echecs) > 0 ? `${sp.echecs} ancrage(s) en échec : nouvel essai automatique chaque nuit.` : ""}</Notice>}
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      {v && (v.ok ? <Notice tone="ok">Dernière vérification ({dateTimeFr(v.at)}) : chaîne intacte, {v.blocks} bloc(s) cohérents, {v.records_checked.toLocaleString("fr-FR")} documents identiques à leur empreinte.</Notice> : (
        <div className="mb-4 rounded-[var(--radius-card)] border border-danger/40 bg-danger-soft p-4 text-sm" data-ledger-alert>
          <div className="font-semibold text-danger">Alerte d&apos;intégrité ({dateTimeFr(v.at)})</div>
          {v.first_bad_seq && <p>La chaîne est rompue à l&apos;entrée n° {v.first_bad_seq} : le registre a été altéré.</p>}
          {v.first_bad_block && <p>Le bloc n° {v.first_bad_block} ne correspond plus à ses entrées.</p>}
          {v.records_altered > 0 && <p>{v.records_altered} document(s) modifié(s) en dehors de l&apos;application :</p>}
          <ul className="mt-1 list-disc pl-5">{(v.details.documents ?? []).map((d) => <li key={d.table + d.id}>{d.libelle} · <Link className="underline" href={`/securite/registre/document?table=${d.table}&id=${d.id}`}>{d.id.slice(0, 8)}</Link> — {d.raison}</li>)}</ul>
        </div>))}
      {sp.rescelle && <Notice tone="ok">{sp.rescelle} document(s) re-scellé(s) : une entrée « rescellement » a été ajoutée à la chaîne pour chacun.</Notice>}
      {v && !v.ok && v.records_altered > 0 && !v.first_bad_seq && !v.first_bad_block && can(staff, ["admin"]) && (
        <Card title="Re-sceller les documents signalés" className="mb-6">
          <p className="text-sm">Si l&apos;écart vient d&apos;une évolution connue de l&apos;application (par exemple une colonne ajoutée à une table protégée) et non d&apos;une falsification, vous pouvez enregistrer l&apos;état actuel de ces documents. Rien n&apos;est effacé : chaque document reçoit une nouvelle entrée « rescellement » dans la chaîne, et l&apos;opération est tracée avec votre nom et le motif. Vérifiez d&apos;abord quelques documents de la liste.</p>
          <form action={resealLedger} className="mt-3 flex flex-wrap items-end gap-2" data-form-rescellement>
            <Input name="reason" placeholder="Motif (ex. ajout de colonnes au lot 154)" className="w-96" required />
            <Input name="confirm" placeholder="Tapez RESCELLER" className="w-40" required />
            <Submit variant="secondary">Re-sceller {v.records_altered} document(s)</Submit>
          </form>
        </Card>)}
      {(reseals ?? []).length > 0 && (
        <Card title="Re-scellements effectués" className="mb-6">
          <ul className="text-sm" data-rescellements>{((reseals ?? []) as unknown as { id: string; at: string; reason: string; records: number; actor: { full_name: string } | null }[]).map((r) => <li key={r.id}>{dateTimeFr(r.at)} · {r.actor?.full_name} · {r.records} document(s) · {r.reason}</li>)}</ul>
        </Card>)}
      <div className="mb-6 grid gap-4 sm:grid-cols-4" data-ledger-stats>
        <Stat label="Entrées dans la chaîne" value={(count ?? 0).toLocaleString("fr-FR")} hint={`${pending ?? 0} en attente du prochain bloc`} />
        <Stat label="Blocs scellés" value={B.length ? B[0].height : 0} hint={B[0] ? `dernier : ${dateTimeFr(B[0].created_at)}` : "aucun"} />
        <Stat label="Blocs ancrés sur Bitcoin" value={`${anchored} / ${B.length}`} hint="via OpenTimestamps (preuve confirmée en quelques heures)" />
        <Stat label="Dernière vérification" value={v ? (v.ok ? "Intacte" : "Alerte") : "Jamais"} hint={v ? dateTimeFr(v.at) : "lancez-en une"} />
      </div>
      <div className="mb-6 flex flex-wrap gap-3">
        <form action={verifyNow}><Submit data-verify>Vérifier toute la chaîne maintenant</Submit></form>
        {can(staff, ["admin"]) && <form action={sealAndAnchor}><Submit variant="secondary" data-seal>Sceller un bloc et l&apos;ancrer</Submit></form>}
      </div>
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <Card title="Blocs">
            <Table head={["Bloc", "Entrées", "Empreinte du bloc", "Ancrage public", "Preuves"]} empty="Aucun bloc scellé : le premier est créé cette nuit, ou avec le bouton ci-dessus.">
              {B.map((b) => (
                <tr key={b.id} data-block={b.height}>
                  <Td><div className="font-semibold">n° {b.height}</div><div className="text-xs text-muted">{dateTimeFr(b.created_at)}</div></Td>
                  <Td className="tabular-nums text-sm">{b.entries.toLocaleString("fr-FR")}<div className="text-xs text-muted">n° {b.first_seq} à {b.last_seq}</div></Td>
                  <Td className="font-mono text-xs" title={b.block_hash}>{b.block_hash.slice(0, 20)}…</Td>
                  <Td>{b.anchor_status === "soumis" ? <><Badge tone="ok">Ancré</Badge><div className="text-xs text-muted">{b.anchor_calendar?.replace(/^https?:\/\//, "")} · {b.anchored_at ? dateTimeFr(b.anchored_at) : ""}</div></>
                    : b.anchor_status === "echec" ? <><Badge tone="warn">À réessayer</Badge><div className="max-w-[14rem] text-xs text-muted">{b.anchor_error}</div></> : <Badge>En attente</Badge>}</Td>
                  <Td className="whitespace-nowrap text-xs"><a className="text-primary" href={`/api/registre/bloc?id=${b.id}`}>.bin</a>{b.anchor_status === "soumis" && <> · <a className="text-primary" href={`/api/registre/bloc?id=${b.id}&format=ots`}>.ots</a></>}</Td>
                </tr>
              ))}
            </Table>
          </Card>
          <Card title="Dernières entrées" className="mt-6">
            <Table head={["N°", "Date", "Document", "Opération", "Empreinte"]}>
              {(recent ?? []).map((e) => (
                <tr key={e.seq}><Td className="tabular-nums">{e.seq}</Td><Td className="whitespace-nowrap text-sm">{dateTimeFr(e.at)}</Td>
                  <Td className="text-sm"><Link className="hover:underline" href={`/securite/registre/document?table=${e.record_table}&id=${e.record_id}`}>{label.get(e.record_table) ?? e.record_table}</Link></Td>
                  <Td><Badge tone={e.op === "suppression" ? "warn" : "neutral"}>{OP_LABEL[e.op] ?? e.op}</Badge>{!e.block_id && <span className="ml-1 text-xs text-muted">non scellée</span>}</Td>
                  <Td className="font-mono text-xs">{e.entry_hash.slice(0, 16)}…</Td></tr>
              ))}
            </Table>
          </Card>
        </div>
        <div className="flex flex-col gap-6">
          <Card title="Comment ça marche">
            <ol className="list-decimal space-y-2 pl-5 text-sm">
              <li>À chaque création ou modification d&apos;un document médical, son <b>empreinte SHA-256</b> est inscrite dans le registre, liée à l&apos;entrée précédente.</li>
              <li>Modifier ou effacer une entrée casse toute la suite de la chaîne : c&apos;est immédiatement visible à la vérification.</li>
              <li>Chaque nuit, les nouvelles entrées sont scellées dans un <b>bloc</b> (arbre de Merkle), lui-même chaîné au précédent.</li>
              <li>L&apos;empreinte du bloc (32 octets, aucune donnée patient) est <b>ancrée sur la blockchain Bitcoin</b> par OpenTimestamps : même l&apos;hébergeur ne peut plus antidater ni réécrire l&apos;historique.</li>
              <li>La vérification compare aussi chaque document à sa dernière empreinte : une modification faite en contournant l&apos;application est détectée.</li>
            </ol>
            <p className="mt-3 text-xs text-muted">Conforme à la loi 2008-12 : les données de santé restent dans la base de l&apos;hôpital ; seules des empreintes irréversibles sont publiées. Vérification indépendante : déposez le fichier .bin et sa preuve .ots sur opentimestamps.org.</p>
          </Card>
          <Card title="Documents protégés">
            <ul className="space-y-1 text-sm">{(sources ?? []).map((s) => <li key={s.record_table}>• {s.label}</li>)}</ul>
          </Card>
        </div>
      </div>
    </>
  );
}
