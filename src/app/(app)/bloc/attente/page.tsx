import Link from "next/link";
import { Badge, Card, Field, Input, Notice, PageHeader, Select, Stat, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, fullName } from "@/lib/format";
import { addWaitlist, updateWaitlist } from "./actions";

export const metadata = { title: "Liste d'attente opératoire" };
const PRIO: Record<number, [string, string]> = { 1: ["P1 · sous 30 j", "danger"], 2: ["P2 · sous 90 j", "warn"], 3: ["P3 · sous 6 mois", "info"], 4: ["P4 · sous 1 an", "neutral"] };
const ST: Record<string, string> = { attente: "En attente", programme: "Programmé", opere: "Opéré", retire: "Retiré" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "medecin", "infirmier", "direction"]);
  const sp = await searchParams;
  const supabase = await createClient();
  const vue = sp.vue === "toutes" ? "toutes" : "attente";
  let q = supabase.from("surgical_waitlist").select("id, procedure, specialty, priority, added_at, target_date, clinical_note, status, surgery_id, removed_reason, patient:patients(id, first_name, last_name, file_number), surgeon:profiles!surgical_waitlist_surgeon_id_fkey(full_name)").order("priority").order("target_date");
  if (vue === "attente") q = q.in("status", ["attente", "programme"]);
  const [{ data: rows }, { data: surgeons }] = await Promise.all([q.limit(300), supabase.from("profiles").select("id, full_name").eq("role", "medecin").eq("active", true).order("full_name")]);
  const today = new Date().toISOString().slice(0, 10);
  const waiting = (rows ?? []).filter((r) => r.status === "attente");
  const overdue = waiting.filter((r) => r.target_date < today);
  const median = (() => { const d = waiting.map((r) => Math.floor((Date.now() - new Date(r.added_at).getTime()) / 864e5)).sort((x, y) => x - y); return d.length ? d[Math.floor(d.length / 2)] : 0; })();
  const edit = can(staff, ["admin", "medecin"]);
  return (
    <>
      <PageHeader title="Liste d’attente opératoire" subtitle="Inscriptions par priorité clinique, délai cible et programmation au bloc" actions={<Link className="text-sm text-primary" href="/bloc">← Programme du bloc</Link>} />
      {sp.ok && <Notice tone="ok">Enregistré.</Notice>}
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      <div className="mb-6 grid gap-4 sm:grid-cols-4">
        <Stat label="Patients en attente" value={waiting.length} />
        <Stat label="Délai cible dépassé" value={overdue.length} />
        <Stat label="Attente médiane (jours)" value={median} />
        <Stat label="Priorité 1 en attente" value={waiting.filter((r) => r.priority === 1).length} />
      </div>
      <div className="mb-3 flex gap-2 text-sm"><Link href="/bloc/attente" className={`rounded-full border px-3 py-1 ${vue === "attente" ? "border-ink font-semibold" : "border-line"}`}>À opérer</Link><Link href="/bloc/attente?vue=toutes" className={`rounded-full border px-3 py-1 ${vue === "toutes" ? "border-ink font-semibold" : "border-line"}`}>Historique complet</Link></div>
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <Table head={["Priorité", "Patient", "Intervention", "Inscrit le", "Échéance", "État", ""]} empty="Personne en attente.">
            {(rows ?? []).map((r) => {
              const p = r.patient as unknown as { id: string; first_name: string; last_name: string; file_number: string };
              const late = r.status === "attente" && r.target_date < today;
              return (
                <tr key={r.id} data-wl={p.file_number} data-wl-status={r.status} className={late ? "bg-danger-soft/40" : ""}>
                  <Td><Badge tone={PRIO[r.priority][1] as "danger"}>{PRIO[r.priority][0]}</Badge></Td>
                  <Td>{fullName(p)}<div className="text-xs text-muted">{p.file_number}</div></Td>
                  <Td>{r.procedure}<div className="text-xs text-muted">{[r.specialty, (r.surgeon as unknown as { full_name: string } | null)?.full_name].filter(Boolean).join(" · ")}</div>{r.clinical_note && <div className="text-xs text-muted">{r.clinical_note}</div>}</Td>
                  <Td>{dateFr(r.added_at)}</Td>
                  <Td>{dateFr(r.target_date)}{late && <div className="text-xs font-semibold text-danger" data-late>dépassée</div>}</Td>
                  <Td>{ST[r.status]}{r.removed_reason && <div className="text-xs text-muted">{r.removed_reason}</div>}{r.surgery_id && <div><Link className="text-xs text-primary" href={`/bloc/${r.surgery_id}`}>Voir l’intervention</Link></div>}</Td>
                  <Td>{r.status === "attente" && (
                    <div className="flex flex-col gap-1">
                      <Link className="text-sm font-semibold text-primary" href={`/bloc?patient=${p.id}&attente=${r.id}&intervention=${encodeURIComponent(r.procedure)}`} data-programmer>Programmer</Link>
                      {edit && <details className="text-xs"><summary className="cursor-pointer text-muted">Modifier</summary>
                        <form action={updateWaitlist.bind(null, r.id)} className="mt-1 flex flex-col gap-1">
                          <select name="priority" defaultValue={r.priority} className="rounded border border-line">{[1, 2, 3, 4].map((n) => <option key={n} value={n}>{PRIO[n][0]}</option>)}</select>
                          <select name="status" defaultValue="" className="rounded border border-line"><option value="">Garder en attente</option><option value="retire">Retirer de la liste</option></select>
                          <input name="reason" placeholder="Motif (obligatoire)" className="rounded border border-line px-1" />
                          <button className="rounded border border-line px-2 py-0.5">Enregistrer</button>
                        </form></details>}
                    </div>)}</Td>
                </tr>);
            })}
          </Table>
        </div>
        {edit && (
          <Card title="Inscrire un patient">
            <form action={addWaitlist} className="flex flex-col gap-3">
              <Field label="Numéro de dossier"><Input name="file" required /></Field>
              <Field label="Intervention prévue"><Input name="procedure" required placeholder="Cure de hernie inguinale" /></Field>
              <Field label="Spécialité"><Input name="specialty" placeholder="Chirurgie générale" /></Field>
              <Field label="Chirurgien"><Select name="surgeon_id" defaultValue=""><option value="">—</option>{(surgeons ?? []).map((s) => <option key={s.id} value={s.id}>{s.full_name}</option>)}</Select></Field>
              <Field label="Priorité clinique" hint="P1 : risque d’aggravation rapide ; P4 : intervention de confort"><Select name="priority" defaultValue="3">{[1, 2, 3, 4].map((n) => <option key={n} value={n}>{PRIO[n][0]}</option>)}</Select></Field>
              <Field label="Note clinique"><Input name="note" /></Field>
              <Submit data-add-wl>Inscrire</Submit>
            </form>
          </Card>)}
      </div>
    </>
  );
}
