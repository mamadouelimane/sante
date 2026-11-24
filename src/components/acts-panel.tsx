import { Card, Field, Input, Select, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { createClient } from "@/lib/supabase/server";
import { dateTimeFr, fcfa } from "@/lib/format";
import { ACT_CATEGORY, type Act } from "@/lib/acts";
import { cancelAct, recordAct } from "@/app/(app)/actes/actions";

/** Actes réalisés pour un séjour ou une consultation, tracés par les soignants et repris à la facturation. */
export async function ActsPanel({ patientId, admissionId, visitId, back, edit, categories }: { patientId: string; admissionId?: string; visitId?: string; back: string; edit: boolean; categories?: string[] }) {
  const supabase = await createClient();
  let q = supabase.from("performed_acts").select("id, label, quantity, unit_price, performed_at, note, cancelled_at, cancel_reason, who:profiles(full_name)").eq("patient_id", patientId).order("performed_at", { ascending: false }).limit(60);
  q = admissionId ? q.eq("admission_id", admissionId) : q.eq("visit_id", visitId!);
  const [{ data: rows }, { data: acts }] = await Promise.all([q, supabase.from("billable_acts").select("id, code, label, category, price, active").eq("active", true).order("category").order("label")]);
  const cat = ((acts ?? []) as Act[]).filter((a) => !categories || categories.includes(a.category));
  const ctx = { patientId, admissionId: admissionId ?? null, visitId: visitId ?? null, back };
  return (
    <Card title="Actes réalisés">
      <div className="flex flex-col gap-3 text-sm" data-actes>
        {edit && cat.length > 0 && (
          <form action={recordAct.bind(null, ctx)} className="flex flex-wrap items-end gap-2" data-saisie-acte>
            <Field label="Acte" className="min-w-64 flex-1"><Select name="act" required defaultValue="">{[<option key="" value="">— Choisir —</option>, ...cat.map((a) => <option key={a.id} value={a.id}>{ACT_CATEGORY[a.category]} · {a.label} ({fcfa(a.price)})</option>)]}</Select></Field>
            <Field label="Qté"><Input name="qty" type="number" min={1} max={100} defaultValue={1} className="w-20" /></Field>
            <Field label="Remarque"><Input name="note" /></Field>
            <Submit variant="secondary" pendingText="…">Tracer</Submit>
          </form>
        )}
        {edit && cat.length === 0 && <p className="text-xs text-muted">Catalogue des actes vide : la caisse le crée dans Factures, À facturer, Catalogue des actes.</p>}
        {(rows ?? []).length > 0 && (
          <Table head={["Date", "Acte", "Qté", "Montant", "Par", ""]}>
            {(rows ?? []).map((r) => (
              <tr key={r.id} data-acte-fait={r.cancelled_at ? "annule" : "fait"} className={r.cancelled_at ? "text-muted line-through" : ""}>
                <Td>{dateTimeFr(r.performed_at)}</Td><Td>{r.label}{r.note ? ` · ${r.note}` : ""}{r.cancel_reason ? ` (annulé : ${r.cancel_reason})` : ""}</Td><Td>{r.quantity}</Td><Td>{fcfa(r.quantity * r.unit_price)}</Td>
                <Td className="text-xs">{(r.who as unknown as { full_name: string } | null)?.full_name ?? "—"}</Td>
                <Td>{edit && !r.cancelled_at && <form action={cancelAct.bind(null, back, r.id)} className="flex gap-1"><input name="reason" placeholder="Motif" className="w-24 rounded border border-line px-1 text-xs" /><button className="text-xs text-muted hover:text-danger">Annuler</button></form>}</Td>
              </tr>
            ))}
          </Table>
        )}
      </div>
    </Card>
  );
}
