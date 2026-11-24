import Link from "next/link";
import { Badge, Card, Field, Input, Notice, PageHeader, Select, Stat, Table, Td, Textarea } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, dateTimeFr, fcfa, fullName } from "@/lib/format";
import { decidePriorAuth, requestPriorAuth, togglePaRule } from "./actions";

export const metadata = { title: "Accords préalables" };
const ST: Record<string, [string, "neutral" | "info" | "ok" | "warn" | "danger"]> = { envoyee: ["Envoyée", "info"], en_etude: ["En étude", "warn"], accordee: ["Accordée", "ok"], refusee: ["Refusée", "danger"], expiree: ["Expirée", "neutral"], annulee: ["Annulée", "neutral"] };
const OK: Record<string, string> = { accordee: "Accord obtenu.", refusee: "Demande refusée par l'organisme : voir le motif.", en_etude: "Demande transmise au médecin-conseil de l'organisme.", envoyee: "Demande enregistrée : réponse à saisir dès réception.", decision: "Décision enregistrée.", regle: "Règle mise à jour." };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "medecin", "caisse", "accueil", "comptable", "direction"]);
  const sp = await searchParams;
  const supabase = await createClient();
  const [{ data: rows }, { data: acts }, { data: missing }] = await Promise.all([
    supabase.from("prior_auth_requests").select("id, number, description, icd_code, estimated_amount, approved_amount, status, mode, reference, valid_until, decision_reason, requested_at, patient:patients(first_name, last_name, file_number), payer:payers(name)").order("requested_at", { ascending: false }).limit(200),
    supabase.from("billable_acts").select("id, code, label, price, requires_prior_auth").eq("active", true).order("code"),
    supabase.rpc("acts_missing_prior_auth"),
  ]);
  const today = new Date().toISOString().slice(0, 10);
  const list = (rows ?? []).map((r) => ({ ...r, status: r.status === "accordee" && r.valid_until && r.valid_until < today ? "expiree" : r.status }));
  const decide = can(staff, ["admin", "caisse", "comptable"]);
  return (
    <>
      <PageHeader title="Accords préalables" subtitle="Demandes d’accord à l’organisme payeur avant un acte coûteux, réponses et contrôle avant facturation" actions={<Link className="text-sm text-primary" href="/tiers-payant">← Tiers payant</Link>} />
      {sp.ok && <div data-pa-ok={sp.ok}><Notice tone={sp.ok === "refusee" ? "danger" : "ok"}>{OK[sp.ok]}</Notice></div>}
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      <div className="mb-6 grid gap-4 sm:grid-cols-4">
        <Stat label="En attente de réponse" value={list.filter((r) => ["envoyee", "en_etude"].includes(r.status)).length} />
        <Stat label="Accordées (valides)" value={list.filter((r) => r.status === "accordee").length} />
        <Stat label="Refusées" value={list.filter((r) => r.status === "refusee").length} />
        <Stat label="Actes réalisés sans accord" value={(missing ?? []).length} />
      </div>
      {(missing ?? []).length > 0 && (
        <Card title="À régulariser avant facturation" className="mb-6">
          <Table head={["Date", "Acte", "Montant", "Organisme"]}>{((missing ?? []) as { act_id: string; performed_at: string; label: string; amount: number; payer: string }[]).map((m) => (
            <tr key={m.act_id} data-missing><Td>{dateFr(m.performed_at)}</Td><Td>{m.label}</Td><Td className="tabular-nums">{fcfa(m.amount)}</Td><Td>{m.payer}</Td></tr>))}</Table>
        </Card>)}
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <Table head={["N°", "Patient", "Objet", "Montant", "Réponse", ""]} empty="Aucune demande.">
            {list.map((r) => { const p = r.patient as unknown as { first_name: string; last_name: string; file_number: string }; return (
              <tr key={r.id} data-pa={r.number} data-pa-status={r.status}>
                <Td className="font-mono text-xs">{r.number}<div className="text-muted">{dateTimeFr(r.requested_at)}</div></Td>
                <Td>{fullName(p)}<div className="text-xs text-muted">{p.file_number} · {(r.payer as unknown as { name: string }).name}</div></Td>
                <Td>{r.description}{r.icd_code && <div className="font-mono text-xs text-muted">{r.icd_code}</div>}</Td>
                <Td className="tabular-nums">{fcfa(r.estimated_amount)}{r.approved_amount ? <div className="text-xs text-ok">accordé {fcfa(r.approved_amount)}</div> : null}</Td>
                <Td><Badge tone={ST[r.status][1]}>{ST[r.status][0]}</Badge>{r.reference && <div className="font-mono text-xs">{r.reference}</div>}{r.valid_until && r.status === "accordee" && <div className="text-xs text-muted">valable jusqu’au {dateFr(r.valid_until)}</div>}{r.decision_reason && <div className="text-xs text-muted">{r.decision_reason}</div>}</Td>
                <Td>{decide && ["envoyee", "en_etude"].includes(r.status) && (
                  <details className="text-xs"><summary className="cursor-pointer text-primary">Saisir la réponse</summary>
                    <form action={decidePriorAuth.bind(null, r.id)} className="mt-1 flex flex-col gap-1" data-decide>
                      <select name="status" className="rounded border border-line"><option value="accordee">Accordée</option><option value="refusee">Refusée</option><option value="annulee">Annulée</option></select>
                      <input name="approved" placeholder="Montant accordé" inputMode="numeric" className="rounded border border-line px-1" />
                      <input name="reference" placeholder="Référence de l’accord" className="rounded border border-line px-1" />
                      <input name="valid" type="date" className="rounded border border-line px-1" />
                      <input name="reason" placeholder="Motif (refus)" className="rounded border border-line px-1" />
                      <button className="rounded border border-line px-2 py-0.5">Enregistrer</button>
                    </form></details>)}</Td>
              </tr>); })}
          </Table>
        </div>
        <div className="flex flex-col gap-6">
          {can(staff, ["admin", "medecin", "caisse", "accueil"]) && (
            <Card title="Nouvelle demande">
              <form action={requestPriorAuth} className="flex flex-col gap-3" data-request>
                <Field label="Numéro de dossier"><Input name="file" required /></Field>
                <Field label="Acte du catalogue"><Select name="act_id" defaultValue=""><option value="">— autre (préciser) —</option>{(acts ?? []).map((a) => <option key={a.id} value={a.id}>{a.code} · {a.label} ({fcfa(a.price)})</option>)}</Select></Field>
                <Field label="Objet (si hors catalogue)"><Input name="description" /></Field>
                <div className="grid grid-cols-2 gap-3"><Field label="Montant estimé (FCFA)"><Input name="amount" inputMode="numeric" /></Field><Field label="Diagnostic (CIM-10)"><Input name="icd" /></Field></div>
                <Field label="Justification médicale"><Textarea name="justification" rows={3} required /></Field>
                <Submit>Envoyer la demande</Submit>
              </form>
            </Card>)}
          {can(staff, ["admin", "comptable"]) && (
            <Card title="Actes soumis à accord préalable">
              <ul className="flex max-h-80 flex-col gap-1 overflow-y-auto text-sm">{(acts ?? []).map((a) => (
                <li key={a.id} className="flex items-center justify-between gap-2" data-rule={a.code}><span>{a.code} · {a.label}</span>
                  <form action={togglePaRule.bind(null, a.id, !a.requires_prior_auth)}><button className={`rounded border px-2 py-0.5 text-xs ${a.requires_prior_auth ? "border-primary text-primary" : "border-line text-muted"}`}>{a.requires_prior_auth ? "Exigé" : "Non"}</button></form></li>))}</ul>
            </Card>)}
        </div>
      </div>
    </>
  );
}
