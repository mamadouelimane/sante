import { Badge, Card, Field, Input, Notice, PageHeader, Select } from "@/components/ui";
import { Submit } from "@/components/submit";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { fcfa } from "@/lib/format";
import { ROLE_LABEL } from "@/lib/labels";
import { ALL_ROLES } from "@/lib/types";
import { APPROVAL_TYPE } from "@/lib/store";
import { addStep, removeStep, toggleCircuit } from "../../validations/actions";

export const metadata = { title: "Circuits de validation" };
const OK: Record<string, string> = { etape: "Étape ajoutée.", supprime: "Étape supprimée.", active: "Circuit activé.", suspendu: "Circuit suspendu : validation directe." };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requireRole(["admin"]);
  const sp = await searchParams;
  const supabase = await createClient();
  const [{ data: circuits }, { data: steps }, { data: people }] = await Promise.all([
    supabase.from("approval_circuits").select("id, object_type, active"),
    supabase.from("approval_steps").select("id, circuit_id, position, label, approver_role, head_of_department, min_amount, approver:profiles(full_name)").order("position"),
    supabase.from("profiles").select("id, full_name").eq("active", true).order("full_name").limit(500),
  ]);
  return (
    <>
      <PageHeader title="Circuits de validation" subtitle="Qui valide quoi, et à partir de quel montant. Une étape avec un montant minimum n'est requise qu'au-delà de ce montant." />
      {sp.ok && OK[sp.ok] && <Notice tone="ok">{OK[sp.ok]}</Notice>}
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      <div className="grid gap-6 xl:grid-cols-2">
        {Object.entries(APPROVAL_TYPE).map(([type, t]) => {
          const c = (circuits ?? []).find((x) => x.object_type === type);
          const st = ((steps ?? []) as unknown as { id: string; circuit_id: string; position: number; label: string; approver_role: string | null; head_of_department: boolean; min_amount: number; approver: { full_name: string } | null }[]).filter((s) => s.circuit_id === c?.id);
          return (
            <Card key={type} title={t.label} actions={c && st.length ? (c.active ? <form action={toggleCircuit.bind(null, type, false)}><Submit variant="ghost">Suspendre</Submit></form> : <form action={toggleCircuit.bind(null, type, true)}><Submit variant="secondary">Activer</Submit></form>) : undefined}>
              <div data-circuit={type}>
                <p className="mb-3 text-sm text-muted">{t.hint}. {!c || !st.length ? "Aucun circuit : validation directe par les personnes habilitées." : !c.active ? "Circuit suspendu." : ""}</p>
                <ol className="mb-4 space-y-2">
                  {st.map((s) => (
                    <li key={s.id} className="flex items-center justify-between gap-3 rounded-[10px] border border-line px-3 py-2 text-sm">
                      <span><b>{s.position}.</b> {s.label} · <span className="text-muted">{s.head_of_department ? "chef du service concerné" : s.approver?.full_name ?? (s.approver_role ? ROLE_LABEL[s.approver_role as keyof typeof ROLE_LABEL] : "")}</span>
                        {s.min_amount > 0 && <span className="ml-2"><Badge tone="info">à partir de {fcfa(s.min_amount)}</Badge></span>}</span>
                      <form action={removeStep.bind(null, s.id)}><button className="text-xs text-danger underline">Retirer</button></form>
                    </li>))}
                </ol>
                <form action={addStep.bind(null, type)} className="grid gap-2 sm:grid-cols-[1.4fr_1.4fr_1fr_auto]" data-step-form={type}>
                  <Field label="Étape"><Input name="label" placeholder="Visa de la direction" required /></Field>
                  <Field label="Validée par"><Select name="who" required defaultValue="">
                    <option value="">—</option>
                    {!["document", "communication_externe", "elimination_archives"].includes(type) && <option value="chef">Chef du service concerné</option>}
                    <optgroup label="Rôle">{ALL_ROLES.map((r) => <option key={r} value={`role:${r}`}>{ROLE_LABEL[r]}</option>)}</optgroup>
                    <optgroup label="Personne">{(people ?? []).map((p) => <option key={p.id} value={`user:${p.id}`}>{p.full_name}</option>)}</optgroup>
                  </Select></Field>
                  <Field label="À partir de (FCFA)"><Input name="min_amount" inputMode="numeric" defaultValue="0" /></Field>
                  <div className="flex items-end"><Submit variant="secondary">Ajouter</Submit></div>
                </form>
              </div>
            </Card>);
        })}
      </div>
    </>
  );
}
