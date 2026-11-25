import Link from "next/link";
import { Badge, Card, Input, LinkButton, Notice, PageHeader, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, getStaff } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateTimeFr, fcfa } from "@/lib/format";
import { APPROVAL_STATUS, APPROVAL_TYPE } from "@/lib/store";
import { decide } from "./actions";
import { myPendingApprovals } from "@/lib/approvals";

export const metadata = { title: "À valider" };
const OK: Record<string, string> = { approuve: "Validé : le circuit est terminé.", etape_suivante: "Validé : l'étape suivante du circuit est prévenue.", rejete: "Refusé : le demandeur voit le motif." };
type A = { id: string; object_type: string; object_id: string; object_label: string | null; link: string | null; amount: number; position: number; label: string; status: string; created_at: string; decided_at: string | null; comment: string | null };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await getStaff();
  const sp = await searchParams;
  const supabase = await createClient();
  const [mine, { data: done }] = await Promise.all([
    myPendingApprovals(supabase, staff),
    supabase.from("approvals").select("*").eq("decided_by", staff.id).order("decided_at", { ascending: false }).limit(20),
  ]);
  return (
    <>
      <PageHeader title="À valider" subtitle="Les étapes des circuits de validation qui vous reviennent" actions={can(staff, ["admin"]) ? <LinkButton variant="secondary" href="/parametres/circuits">Circuits de validation</LinkButton> : undefined} />
      {sp.ok && OK[sp.ok] && <Notice tone="ok">{OK[sp.ok]}</Notice>}
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      <div className="flex flex-col gap-4" data-inbox>
        {mine.length === 0 && <Card><p className="text-sm text-muted">Rien à valider pour l&apos;instant.</p></Card>}
        {mine.map((a) => (
          <div key={a.id} className="rounded-[var(--radius-card)] border border-line bg-surface p-4" data-approval={a.object_label ?? ""}>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="text-xs text-muted">{APPROVAL_TYPE[a.object_type]?.label} · étape {a.position} : {a.label} · reçu le {dateTimeFr(a.created_at)}</div>
                <div className="mt-1 text-lg font-semibold">{a.link ? <Link className="text-primary" href={a.link}>{a.object_label}</Link> : a.object_label}</div>
                {a.amount > 0 && <div className="text-sm tabular-nums">{fcfa(a.amount)}</div>}
              </div>
              <form action={decide.bind(null, a.id, true)} className="flex flex-wrap items-center gap-2">
                <Input name="comment" placeholder="Commentaire (obligatoire pour refuser)" className="w-72" aria-label="Commentaire" />
                <Submit data-approve>Valider</Submit>
                <Submit variant="secondary" formAction={decide.bind(null, a.id, false)} data-reject>Refuser</Submit>
              </form>
            </div>
          </div>))}
      </div>
      <Card title="Mes dernières décisions" className="mt-6">
        <Table head={["Date", "Objet", "Étape", "Décision", "Commentaire"]} empty="Aucune décision.">
          {((done ?? []) as A[]).map((a) => (
            <tr key={a.id}><Td className="text-sm">{dateTimeFr(a.decided_at)}</Td><Td className="text-sm">{a.link ? <Link className="text-primary" href={a.link}>{a.object_label}</Link> : a.object_label}</Td>
              <Td className="text-sm">{a.label}</Td><Td><Badge tone={APPROVAL_STATUS[a.status].tone}>{APPROVAL_STATUS[a.status].label}</Badge></Td><Td className="text-sm text-muted">{a.comment ?? ""}</Td></tr>))}
        </Table>
      </Card>
    </>
  );
}
