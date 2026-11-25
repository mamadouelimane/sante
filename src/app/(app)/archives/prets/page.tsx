import Link from "next/link";
import { Badge, Card, Input, Notice, PageHeader, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, getStaff } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr } from "@/lib/format";
import { ARCHIVISTS, LOAN_STATUS } from "@/lib/archives";
import { ArchivesNav } from "../nav";
import { loanStep } from "../actions";

export const metadata = { title: "Prêts de dossiers" };
const OK: Record<string, string> = { sortir: "Sortie enregistrée : l'emprunteur est prévenu.", rendre: "Retour enregistré.", refuser: "Demande refusée." };
type L = { id: string; status: string; reason: string; requested_at: string; due_on: string | null; out_at: string | null; unit: { id: string; number: string; title: string; box: string | null; location: { code: string } | null } | null; borrower: { full_name: string } | null; department: { name: string } | null };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await getStaff();
  const archivist = can(staff, ARCHIVISTS);
  const sp = await searchParams;
  const supabase = await createClient();
  let q = supabase.from("archive_loans").select("id, status, reason, requested_at, due_on, out_at, unit:archive_units(id, number, title, box, location:archive_locations(code)), borrower:profiles!archive_loans_borrower_id_fkey(full_name), department:departments(name)").order("requested_at", { ascending: false }).limit(200);
  if (!archivist) q = q.eq("borrower_id", staff.id);
  const { data } = await q;
  const rows = (data ?? []) as unknown as L[];
  const today = new Date().toISOString().slice(0, 10);
  const open = rows.filter((l) => ["demande", "sorti"].includes(l.status)), done = rows.filter((l) => !["demande", "sorti"].includes(l.status)).slice(0, 30);
  return (
    <>
      <PageHeader title={archivist ? "Prêts et communications de dossiers" : "Mes demandes de dossiers"} subtitle="Chaque sortie est enregistrée ; la consultation d'un dossier médical papier figure dans le journal des accès du patient" />
      <ArchivesNav current="/archives/prets" archivist={archivist} />
      {sp.ok && OK[sp.ok] && <Notice tone="ok">{OK[sp.ok]}</Notice>}
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      <Card title={`En cours (${open.length})`}>
        <Table head={["Dossier", "Emprunteur", "Motif", "État", ""]} empty="Aucune demande en cours.">
          {open.map((l) => (
            <tr key={l.id} data-loan={l.status}>
              <Td><Link className="font-semibold text-primary" href={`/archives/unites/${l.unit?.id}`}>{l.unit?.number}</Link><div className="text-xs text-muted">{l.unit?.title}{archivist && l.unit?.location ? ` · ${l.unit.location.code}${l.unit.box ? ` · ${l.unit.box}` : ""}` : ""}</div></Td>
              <Td className="text-sm">{l.borrower?.full_name}<div className="text-xs text-muted">{l.department?.name}</div></Td>
              <Td className="text-sm">{l.reason}</Td>
              <Td><Badge tone={LOAN_STATUS[l.status].tone}>{LOAN_STATUS[l.status].label}</Badge>{l.status === "sorti" && l.due_on && <div className={`text-xs ${l.due_on < today ? "font-semibold text-danger" : "text-muted"}`}>retour {dateFr(l.due_on)}</div>}</Td>
              <Td>{archivist && (l.status === "demande" ? (
                <div className="flex flex-col gap-1">
                  <form action={loanStep.bind(null, l.id, "sortir", "/archives/prets")}><Submit className="h-8 px-3 py-0 text-xs" data-loan-out>Sortir le dossier</Submit></form>
                  <form action={loanStep.bind(null, l.id, "refuser", "/archives/prets")} className="flex gap-1"><Input name="note" placeholder="Motif" className="h-8 w-32 text-xs" aria-label="Motif du refus" /><Submit variant="ghost" className="h-8 px-2 py-0 text-xs">Refuser</Submit></form>
                </div>) : <form action={loanStep.bind(null, l.id, "rendre", "/archives/prets")}><Submit variant="secondary" className="h-8 px-3 py-0 text-xs" data-loan-return>Retour</Submit></form>)}</Td>
            </tr>))}
        </Table>
      </Card>
      <Card title="Historique" className="mt-6">
        <Table head={["Dossier", "Emprunteur", "Demandé le", "État"]} empty="Aucun prêt terminé.">
          {done.map((l) => <tr key={l.id}><Td className="text-sm">{l.unit?.number} · {l.unit?.title}</Td><Td className="text-sm">{l.borrower?.full_name}</Td><Td className="text-sm">{dateFr(l.requested_at)}</Td><Td><Badge tone={LOAN_STATUS[l.status].tone}>{LOAN_STATUS[l.status].label}</Badge></Td></tr>)}
        </Table>
      </Card>
    </>
  );
}
