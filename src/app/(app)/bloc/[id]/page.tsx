import { notFound } from "next/navigation";
import { Badge, Card, Field, Input, LinkButton, Notice, PageHeader, Textarea } from "@/components/ui";
import { Submit } from "@/components/submit";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { logAccess } from "@/lib/refs";
import { dateTimeFr, fullName } from "@/lib/format";
import { ANESTHESIA, CHECKLIST, SURGERY_STATUS, type Phase } from "@/lib/checklist";
import { checkPhase, setSurgeryPrice, setSurgeryStatus } from "../actions";

export const metadata = { title: "Intervention" };
const OK: Record<string, string> = { tarif: "Tarif de l'intervention enregistré.", programmee: "Intervention programmée.", check: "Étape de la check-list validée.", en_cours: "Intervention démarrée.", terminee: "Intervention terminée, compte rendu enregistré.", annulee: "Intervention annulée." };

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  const { id } = await params;
  const sp = await searchParams;
  const staff = await requireRole(["admin", "medecin", "infirmier", "direction"]);
  const supabase = await createClient();
  const { data: blocActs } = await supabase.from("billable_acts").select("id, label, price").eq("category", "bloc").eq("active", true).order("price");
  const { data: s } = await supabase.from("surgeries").select("*, theatre:theatres(name), patient:patients(id, first_name, last_name, file_number, allergies, blood_group), surgeon:profiles!surgeries_surgeon_id_fkey(full_name)").eq("id", id).maybeSingle();
  if (!s) notFound();
  const p = s.patient as { id: string; first_name: string; last_name: string; file_number: string; allergies: string[]; blood_group: string | null };
  await logAccess(p.id, "bloc", id);
  const cl = (s.checklist ?? {}) as Record<string, { done?: boolean; by?: string; at?: string }>;
  const order: Phase[] = ["sign_in", "time_out", "sign_out"];
  const live = s.status === "programmee" || s.status === "en_cours";
  const canDo = (ph: Phase) => live && !cl[ph]?.done && (ph === "sign_in" || cl[order[order.indexOf(ph) - 1]]?.done) && (ph !== "sign_out" || s.status === "en_cours");

  return (
    <>
      <PageHeader title={`Intervention n° ${s.number} — ${s.procedure}`} subtitle={`${fullName(p)} · ${p.file_number} · ${(s.theatre as { name: string }).name} · ${dateTimeFr(s.scheduled_at)} · ${s.duration_min} min`}
        actions={<><Badge tone={SURGERY_STATUS[s.status].tone}>{SURGERY_STATUS[s.status].label}</Badge>{s.status === "terminee" && <LinkButton variant="secondary" href={`/bloc/${id}/compte-rendu`}>Imprimer le compte rendu</LinkButton>}<LinkButton variant="secondary" href={`/bloc/${id}/anesthesie`}>Anesthésie</LinkButton><LinkButton variant="secondary" href="/bloc">Programme</LinkButton></>} />
      {sp.ok && <Notice tone="ok">{OK[sp.ok]}</Notice>}
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      {(p.allergies ?? []).length > 0 && <Notice tone="danger"><b>Allergies :</b> {p.allergies.join(", ")}</Notice>}
      <p className="mb-4 text-sm text-muted">Chirurgien : {(s.surgeon as { full_name: string } | null)?.full_name ?? "—"} · Anesthésiste : {s.anesthetist ?? "—"} · {s.anesthesia ? ANESTHESIA[s.anesthesia] : "anesthésie non précisée"}{s.asa ? ` · ASA ${s.asa}` : ""}{p.blood_group ? ` · groupe ${p.blood_group}` : ""}{s.urgency === "urgente" ? " · URGENCE" : ""}</p>

      <div className="mb-6 grid gap-4 lg:grid-cols-3">
        {order.map((ph, k) => (
          <Card key={ph} title={`${k + 1}. ${CHECKLIST[ph].label}`}>
            {cl[ph]?.done ? (
              <p className="text-sm"><Badge tone="ok">Validé</Badge> par {cl[ph].by} à {dateTimeFr(cl[ph].at!)}</p>
            ) : canDo(ph) ? (
              <form action={checkPhase.bind(null, id, ph)} data-phase={ph} className="flex flex-col gap-2 text-sm">
                {CHECKLIST[ph].items.map((it, i) => <label key={i} className="flex items-start gap-2"><input type="checkbox" name={`item_${i}`} value="1" className="mt-1" /> {it}</label>)}
                <Input name="note" placeholder="Remarque (facultatif)" />
                <Submit variant="secondary">Valider cette étape</Submit>
              </form>
            ) : <p className="text-sm text-muted">{live ? "En attente de l'étape précédente." : "—"}</p>}
          </Card>
        ))}
      </div>

      {s.status === "programmee" && (
        <div className="grid gap-4 md:grid-cols-2">
          <Card title="Démarrer"><form action={setSurgeryStatus.bind(null, id, "en_cours")}><Submit>Patient en salle : démarrer l&apos;intervention</Submit></form></Card>
          <Card title="Annuler"><form action={setSurgeryStatus.bind(null, id, "annulee")} className="flex gap-2"><Input name="reason" placeholder="Motif d'annulation" /><Submit variant="ghost">Annuler</Submit></form></Card>
        </div>
      )}
      {s.status === "en_cours" && (
        <Card title="Compte rendu opératoire">
          <form action={setSurgeryStatus.bind(null, id, "terminee")} className="flex flex-col gap-3">
            <Field label="Compte rendu (voie d'abord, constatations, geste, fermeture)"><Textarea name="report" className="min-h-40" /></Field>
            <Field label="Complications per-opératoires"><Input name="complications" placeholder="Aucune" /></Field>
            <Submit>Terminer l&apos;intervention</Submit>
          </form>
        </Card>
      )}
      {s.status === "terminee" && (
        <Card title="Compte rendu opératoire">
          <p className="mb-2 text-sm text-muted">Début {dateTimeFr(s.started_at)} · fin {dateTimeFr(s.ended_at)}</p>
          <p className="whitespace-pre-wrap text-sm">{s.report}</p>
          {s.complications && <p className="mt-2 text-sm"><b>Complications :</b> {s.complications}</p>}
        </Card>
      )}
      {s.status === "annulee" && <Notice tone="warn">Annulée : {s.cancel_reason}</Notice>}
      {s.status !== "annulee" && (
        <Card title="Tarif de l'intervention">
          <p className="mb-2 text-sm" data-tarif>{s.price != null ? `${Number(s.price).toLocaleString("fr-FR")} FCFA — repris à la facturation une fois l'intervention terminée.` : "Aucun tarif : l'intervention ne sera pas facturée tant qu'il n'est pas fixé."}</p>
          {["admin", "medecin"].includes(staff.role) && (
            <form action={setSurgeryPrice.bind(null, id)} className="flex flex-wrap items-end gap-2" data-form-tarif>
              <Field label="Acte du catalogue"><select name="act" defaultValue={s.act_id ?? ""} className="rounded-lg border border-line px-3 py-2 text-sm">{[<option key="" value="">—</option>, ...(blocActs ?? []).map((a) => <option key={a.id} value={a.id}>{a.label} ({a.price.toLocaleString("fr-FR")} FCFA)</option>)]}</select></Field>
              <Field label="Prix ajusté (FCFA)"><Input name="price" inputMode="numeric" defaultValue={s.price ?? ""} /></Field>
              <Submit variant="secondary" pendingText="…">Enregistrer</Submit>
            </form>
          )}
        </Card>
      )}
    </>
  );
}
