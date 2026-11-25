import Link from "next/link";
import { Badge, Card, Input, LinkButton, Notice, PageHeader, Select, Table, Td } from "@/components/ui";
import { getStaff } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr } from "@/lib/format";
import { DOC_KIND, VERSION_STATUS } from "@/lib/process";
import { ProcessNav } from "../nav";

export const metadata = { title: "Procédures et documents" };
type D = { id: string; code: string; title: string; kind: string; process: { code: string; name: string } | null; department: { name: string } | null; current: { version: number; applicable_at: string | null; review_due: string | null } | null; versions: { status: string; version: number }[] };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await getStaff();
  const sp = await searchParams;
  const supabase = await createClient();
  const [{ data }, { data: unread }] = await Promise.all([
    supabase.from("qdocs").select("id, code, title, kind, process:processes(code, name), department:departments(name), current:qdoc_versions!qdocs_current_version_fkey(version, applicable_at, review_due), versions:qdoc_versions!qdoc_versions_doc_id_fkey(status, version)").order("code"),
    supabase.rpc("my_unread_qdocs"),
  ]);
  const toRead = (unread ?? []) as { doc_id: string; code: string; title: string; version: number; applicable_at: string }[];
  const q = (sp.q ?? "").toLowerCase();
  const docs = ((data ?? []) as unknown as D[]).filter((d) => (!sp.type || d.kind === sp.type) && (!q || `${d.code} ${d.title}`.toLowerCase().includes(q)));
  const today = new Date().toISOString().slice(0, 10);
  const lire = sp.vue === "a-lire";
  return (
    <>
      <PageHeader title="Procédures et documents qualité" subtitle="Rédigés, validés, diffusés et révisés dans un circuit tracé" actions={<LinkButton href="/process/documents/nouveau">+ Rédiger un document</LinkButton>} />
      <ProcessNav current={lire ? "/process/documents?vue=a-lire" : "/process/documents"} unread={toRead.length} />
      {lire ? (
        <Card title={`Documents à lire et signer (${toRead.length})`}>
          <Table head={["Document", "Version", "Applicable depuis"]} empty="Vous avez lu tous les documents qui vous concernent.">
            {toRead.map((d) => <tr key={d.doc_id} data-to-read={d.code}><Td><Link className="font-semibold text-primary" href={`/process/documents/${d.doc_id}`}>{d.title}</Link><div className="text-xs text-muted">{d.code}</div></Td><Td>v{d.version}</Td><Td className="text-sm">{dateFr(d.applicable_at)}</Td></tr>)}
          </Table>
        </Card>
      ) : (<>
        {toRead.length > 0 && <Notice tone="info">{toRead.length} document(s) applicable(s) vous concernent et attendent votre lecture. <Link className="font-semibold text-primary" href="?vue=a-lire">Les lire</Link></Notice>}
        <form className="mb-4 flex flex-wrap gap-2">
          <Input name="q" defaultValue={sp.q ?? ""} placeholder="Rechercher (code, titre)" className="w-72" />
          <Select name="type" defaultValue={sp.type ?? ""} className="w-auto"><option value="">Tous les types</option>{Object.entries(DOC_KIND).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select>
          <button className="h-10 rounded-[10px] border border-line-strong bg-surface px-3 text-sm font-semibold">Filtrer</button>
        </form>
        <Card>
          <Table head={["Document", "Type", "Processus", "Version applicable", "Révision", "En cours"]} empty="Aucun document.">
            {docs.map((d) => {
              const wip = d.versions.find((v) => ["brouillon", "en_validation", "rejetee"].includes(v.status));
              return (
                <tr key={d.id} data-doc={d.code}>
                  <Td><Link className="font-semibold text-primary" href={`/process/documents/${d.id}`}>{d.title}</Link><div className="text-xs text-muted">{d.code}{d.department ? ` · ${d.department.name}` : ""}</div></Td>
                  <Td className="text-sm">{DOC_KIND[d.kind]}</Td>
                  <Td className="text-sm">{d.process ? `${d.process.code} · ${d.process.name}` : "—"}</Td>
                  <Td className="text-sm">{d.current ? `v${d.current.version} du ${dateFr(d.current.applicable_at)}` : "—"}</Td>
                  <Td className="text-sm">{d.current?.review_due ? (d.current.review_due < today ? <Badge tone="danger">échue {dateFr(d.current.review_due)}</Badge> : dateFr(d.current.review_due)) : "—"}</Td>
                  <Td>{wip ? <Badge tone={VERSION_STATUS[wip.status].tone}>v{wip.version} {VERSION_STATUS[wip.status].label.toLowerCase()}</Badge> : ""}</Td>
                </tr>);
            })}
          </Table>
        </Card>
      </>)}
    </>
  );
}
