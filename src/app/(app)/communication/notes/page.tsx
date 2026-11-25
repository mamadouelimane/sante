import Link from "next/link";
import { Badge, Card, LinkButton, PageHeader, Select, Table, Td } from "@/components/ui";
import { can, getStaff } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr } from "@/lib/format";
import { COMM_TEAM, NOTE_KIND, NOTE_STATUS } from "@/lib/communication";
import { CommNav } from "../nav";

export const metadata = { title: "Notes et informations" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await getStaff();
  const sp = await searchParams;
  const supabase = await createClient();
  const [{ data: writer }, { data: unread }] = await Promise.all([supabase.rpc("note_writer"), supabase.rpc("my_unread_notes")]);
  let q = supabase.from("staff_notes").select("id, number, kind, title, status, published_at, created_at, pinned, author_id, department:departments(name)").order("published_at", { ascending: false, nullsFirst: true }).order("created_at", { ascending: false }).limit(300);
  if (sp.type && NOTE_KIND[sp.type]) q = q.eq("kind", sp.type);
  if (sp.vue === "brouillons") q = q.in("status", ["brouillon", "en_validation", "rejetee"]); else if (sp.vue !== "archives") q = q.eq("status", "publiee"); else q = q.eq("status", "archivee");
  const { data } = await q;
  const toRead = new Set(((unread ?? []) as { note_id: string }[]).map((n) => n.note_id));
  const rows = (data ?? []) as unknown as { id: string; number: string | null; kind: string; title: string; status: string; published_at: string | null; created_at: string; pinned: boolean; department: { name: string } | null }[];
  const vue = sp.vue ?? "";
  return (
    <>
      <PageHeader title="Notes et informations" subtitle="Notes de service, notes administratives, circulaires, décisions et informations au personnel"
        actions={writer ? <LinkButton href="/communication/notes/nouvelle">+ Rédiger</LinkButton> : undefined} />
      <CommNav current="/communication/notes" team={can(staff, COMM_TEAM)} />
      <div className="mb-4 flex flex-wrap items-center gap-4 text-sm">
        {[["", `Publiées${toRead.size ? ` (${toRead.size} à lire)` : ""}`], ...(writer ? [["brouillons", "Brouillons et validations"]] : []), ["archives", "Archives"]].map(([k, l]) => <Link key={k} href={`?vue=${k}`} className={vue === k ? "font-semibold text-primary" : "text-muted"}>{l}</Link>)}
        <form className="ml-auto flex gap-2"><input type="hidden" name="vue" value={vue} /><Select name="type" defaultValue={sp.type ?? ""} className="w-auto"><option value="">Tous les types</option>{Object.entries(NOTE_KIND).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select><button className="h-10 rounded-[10px] border border-line-strong bg-surface px-3 text-sm font-semibold">Filtrer</button></form>
      </div>
      <Card>
        <Table head={["N°", "Titre", "Type", "Destinataires", vue === "brouillons" ? "État" : "Publiée le"]} empty="Aucune note.">
          {rows.map((n) => (
            <tr key={n.id} data-note={n.title}>
              <Td className="whitespace-nowrap text-sm font-semibold">{n.number ?? "—"}</Td>
              <Td><Link className="font-semibold text-primary" href={`/communication/notes/${n.id}`}>{n.title}</Link>{n.pinned && <span className="ml-1"><Badge tone="primary">Épinglée</Badge></span>} {toRead.has(n.id) && <Badge tone="warn">À lire</Badge>}</Td>
              <Td className="text-sm">{NOTE_KIND[n.kind]}</Td>
              <Td className="text-sm">{n.department?.name ?? "Tout l'établissement"}</Td>
              <Td className="text-sm">{vue === "brouillons" ? <Badge tone={NOTE_STATUS[n.status].tone}>{NOTE_STATUS[n.status].label}</Badge> : dateFr(n.published_at)}</Td>
            </tr>))}
        </Table>
      </Card>
    </>
  );
}
