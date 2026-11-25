import Link from "next/link";
import { Badge, Card, Field, Input, PageHeader, Select, Table, Td, Textarea, Notice } from "@/components/ui";
import { Submit } from "@/components/submit";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr } from "@/lib/format";
import { COMM_TEAM, EXT_CHANNEL, EXT_STATUS } from "@/lib/communication";
import { CommNav } from "../nav";
import { saveExt } from "../actions";

export const metadata = { title: "Communication externe" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requireRole(COMM_TEAM);
  const sp = await searchParams;
  const { data } = await (await createClient()).from("ext_comms").select("id, title, channel, target, planned_on, status, published_at, reach").order("planned_on", { ascending: true, nullsFirst: false }).limit(300);
  const rows = data ?? [];
  const reach = rows.filter((r) => r.status === "publie").reduce((s, r) => s + (r.reach ?? 0), 0);
  return (
    <>
      <PageHeader title="Communication externe" subtitle="Plan de communication : communiqués, presse, réseaux sociaux, site internet, campagnes et événements" />
      <CommNav current="/communication/externe" team />
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      <div className="mb-6 grid gap-3 sm:grid-cols-4" data-ext-stats>
        {[["À publier", rows.filter((r) => r.status === "valide").length], ["En validation", rows.filter((r) => r.status === "en_validation").length], ["Publiées", rows.filter((r) => r.status === "publie").length], ["Personnes touchées", reach.toLocaleString("fr-FR")]].map(([l, v]) => (
          <div key={String(l)} className="rounded-[var(--radius-card)] border border-line bg-surface p-4"><div className="font-[family-name:var(--font-display)] text-2xl font-bold tabular-nums">{v}</div><div className="text-sm text-muted">{l}</div></div>))}
      </div>
      <Card title="Plan de communication">
        <Table head={["Prévue le", "Publication", "Canal", "Public", "État"]} empty="Aucune publication prévue.">
          {rows.map((r) => (
            <tr key={r.id} data-ext={r.title}>
              <Td className="whitespace-nowrap text-sm">{r.planned_on ? dateFr(r.planned_on) : "—"}</Td>
              <Td><Link className="font-semibold text-primary" href={`/communication/externe/${r.id}`}>{r.title}</Link></Td>
              <Td className="text-sm">{EXT_CHANNEL[r.channel]}</Td><Td className="text-sm">{r.target ?? "—"}</Td>
              <Td><Badge tone={EXT_STATUS[r.status].tone}>{EXT_STATUS[r.status].label}</Badge>{r.published_at && <div className="text-xs text-muted">{dateFr(r.published_at)}{r.reach ? ` · ${r.reach.toLocaleString("fr-FR")} pers.` : ""}</div>}</Td>
            </tr>))}
        </Table>
      </Card>
      <Card title="Nouvelle publication" className="mt-6">
        <form action={saveExt.bind(null, null)} className="grid gap-3 sm:grid-cols-4" data-ext-form>
          <Field label="Titre" className="sm:col-span-2"><Input name="title" required /></Field>
          <Field label="Canal"><Select name="channel">{Object.entries(EXT_CHANNEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
          <Field label="Prévue le"><Input type="date" name="planned_on" /></Field>
          <Field label="Public visé" className="sm:col-span-4"><Input name="target" placeholder="Ex. grand public, presse, partenaires" /></Field>
          <Field label="Texte" className="sm:col-span-4"><Textarea name="body" rows={6} /></Field>
          <div><Submit>Créer</Submit></div>
        </form>
      </Card>
    </>
  );
}
