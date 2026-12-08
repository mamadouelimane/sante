import Link from "next/link";
import { Badge, Notice, PageHeader, Table, Td } from "@/components/ui";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, dateTimeFr, fullName } from "@/lib/format";
import { MSG_CATEGORY } from "@/lib/patient-messages";

export const metadata = { title: "Messagerie patients" };
const VUES = [["a-traiter", "À traiter"], ["moi", "Mes conversations"], ["ouvertes", "Toutes les ouvertes"], ["retard", "Suivis en retard"], ["closes", "Closes"]] as const;

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const me = await requireRole(["admin", "medecin", "infirmier", "accueil"]);
  const sp = await searchParams;
  const vue = VUES.some(([k]) => k === sp.vue) ? sp.vue : "a-traiter";
  const supabase = await createClient();
  const today = new Intl.DateTimeFormat("sv-SE", { timeZone: "Africa/Dakar" }).format(new Date());
  let q = supabase.from("message_threads").select("id, subject, category, status, staff_unread, last_message_at, created_at, assigned_to, follow_up_due, patient:patients(first_name, last_name, file_number), agent:profiles!message_threads_assigned_to_fkey(full_name)").limit(200);
  if (vue === "a-traiter") q = q.eq("status", "ouvert").eq("staff_unread", true);
  if (vue === "moi") q = q.eq("assigned_to", me.id).eq("status", "ouvert");
  if (vue === "ouvertes") q = q.eq("status", "ouvert");
  if (vue === "retard") q = q.eq("status", "ouvert").lt("follow_up_due", today).order("follow_up_due").order("id");
  else q = q.order("last_message_at", { ascending: false }).order("id");
  if (vue === "closes") q = q.eq("status", "clos");
  const [{ data, error }, { count }] = await Promise.all([q, supabase.from("message_threads").select("id", { count: "exact", head: true }).eq("status", "ouvert").eq("staff_unread", true)]);
  type T = { id: string; subject: string; category: string; status: string; staff_unread: boolean; last_message_at: string; created_at: string; follow_up_due: string | null; patient: { first_name: string; last_name: string; file_number: string } | null; agent: { full_name: string } | null };
  const hours = (d: string) => Math.round((Date.now() - new Date(d).getTime()) / 3_600_000);
  return (
    <>
      <PageHeader title="Messagerie patients" subtitle="Conversations du portail patient. Suivez les demandes, leur responsable et leur échéance." />
      <nav className="mb-4 flex flex-wrap gap-1 border-b border-line">
        {VUES.map(([k, l]) => <Link key={k} href={`/messagerie?vue=${k}`} className={`-mb-px border-b-2 px-3 py-2 text-sm ${vue === k ? "border-primary font-semibold text-primary" : "border-transparent text-muted"}`}>{l}{k === "a-traiter" && count ? ` (${count})` : ""}</Link>)}
      </nav>
      {error ? <Notice tone="danger">La messagerie est momentanément indisponible.</Notice> : <Table head={["Patient", "Objet", "Sujet", "Dernier message", "Pris en charge par", "Échéance", "État"]} empty={vue === "a-traiter" ? "Aucun message en attente de réponse." : "Aucune conversation."}>
        {((data ?? []) as unknown as T[]).map((t) => (
          <tr key={t.id} data-fil={t.subject} className={t.staff_unread && t.status === "ouvert" ? "font-semibold" : ""}>
            <Td>{fullName(t.patient)}<div className="text-xs font-normal text-muted">{t.patient?.file_number}</div></Td>
            <Td><Link href={`/messagerie/${t.id}`} className="text-primary underline">{t.subject}</Link></Td>
            <Td className="text-xs font-normal">{MSG_CATEGORY[t.category]}</Td>
            <Td className="text-xs font-normal">{dateTimeFr(t.last_message_at)}{t.staff_unread && t.status === "ouvert" && hours(t.last_message_at) >= 48 ? <div><Badge tone="danger">Attend depuis {Math.floor(hours(t.last_message_at) / 24)} j</Badge></div> : null}</Td>
            <Td className="text-xs font-normal">{t.agent?.full_name ?? "—"}</Td>
            <Td>{t.follow_up_due ? <span className={t.status === "ouvert" && t.follow_up_due < today ? "text-danger" : undefined}>{dateFr(t.follow_up_due)}</span> : "—"}</Td>
            <Td>{t.status === "clos" ? <Badge>Close</Badge> : t.staff_unread ? <Badge tone="warn">À traiter</Badge> : <Badge tone="ok">Répondu</Badge>}</Td>
          </tr>
        ))}
      </Table>}
    </>
  );
}
