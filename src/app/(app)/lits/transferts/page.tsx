import Link from "next/link";
import { Badge, Card, Field, Input, Notice, PageHeader, Select, Textarea } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, requireRole } from "@/lib/session";
import { CLINICAL } from "@/lib/types";
import { createClient } from "@/lib/supabase/server";
import { dateTimeFr, fullName } from "@/lib/format";
import { answerTransfer, closeTransfer, requestIcuTransfer, requestTransfer } from "./actions";

export const dynamic = "force-dynamic";
type T = { id: string; status: string; reason: string; handover: string | null; refusal_reason: string | null; requested_at: string; to_ward_id: string;
  from: { name: string } | null; to: { name: string } | null; bed: { room: string | null; number: string | null } | null;
  admission: { id: string; patient: { first_name: string; last_name: string; file_number: string } | null } | null };
const STATUS: Record<string, { label: string; tone: "warn" | "info" | "ok" | "danger" | "neutral" }> = {
  demandee: { label: "en attente du service receveur", tone: "warn" }, acceptee: { label: "acceptée, lit réservé", tone: "info" }, effectuee: { label: "effectuée", tone: "ok" },
  refusee: { label: "refusée", tone: "danger" }, annulee: { label: "annulée", tone: "neutral" },
};
const bedName = (b: { room: string | null; number: string | null } | null) => (b ? [b.room, b.number].filter(Boolean).join("-") : "");

/** Transferts entre services : demande, acceptation par le service receveur avec un lit réservé, réalisation tracée. */
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "medecin", "infirmier", "accueil", "direction"]);
  const clinical = can(staff, CLINICAL);
  const sp = await searchParams;
  const supabase = await createClient();
  const since = new Date(Date.now() - 7 * 86_400_000).toISOString();
  const [{ data: raw }, { data: wards }, { data: adms }, { data: beds }] = await Promise.all([
    supabase.from("ward_transfers").select("id, status, reason, handover, refusal_reason, requested_at, to_ward_id, from:wards!ward_transfers_from_ward_id_fkey(name), to:wards!ward_transfers_to_ward_id_fkey(name), bed:beds(room, number), admission:admissions(id, patient:patients(first_name, last_name, file_number))")
      .or(`status.in.(demandee,acceptee),requested_at.gte.${since}`).order("requested_at", { ascending: false }),
    supabase.from("wards").select("id, name").eq("active", true).order("name"),
    supabase.from("admissions").select("id, ward:wards(name), patient:patients(first_name, last_name, file_number)").eq("status", "en_cours").order("admitted_at", { ascending: false }).limit(300),
    supabase.from("beds").select("id, ward_id, room, number").eq("status", "libre"),
  ]);
  const list = (raw ?? []) as unknown as T[];
  const icuId = clinical && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(sp.rea ?? "") ? sp.rea : null;
  const [icu, handovers] = await Promise.all([
    icuId ? supabase.from("admissions").select("id, ward_id, ward:wards!inner(kind), patient:patients!inner(first_name, last_name, file_number)")
      .eq("id", icuId).eq("status", "en_cours").eq("ward.kind", "reanimation").maybeSingle() : null,
    clinical && list.length ? supabase.from("icu_transfer_handovers").select("transfer_id, monitoring, pending_actions, written_at")
      .in("transfer_id", list.map((entry) => entry.id)) : null,
  ]);
  const byTransfer = new Map((handovers?.data ?? []).map((row) => [row.transfer_id, row]));
  const icuPatient = icu?.data?.patient as unknown as { first_name: string; last_name: string; file_number: string } | null;
  const open = list.filter((t) => t.status === "demandee" || t.status === "acceptee");
  const freeBeds = (ward: string) => ((beds ?? []) as { id: string; ward_id: string; room: string | null; number: string | null }[]).filter((b) => b.ward_id === ward);
  const name = (t: T) => t.admission?.patient ? fullName(t.admission.patient) : "Patient";
  return (
    <>
      <PageHeader title="Transferts entre services" subtitle={`${open.filter((t) => t.status === "demandee").length} demande(s) en attente · ${open.filter((t) => t.status === "acceptee").length} lit(s) réservé(s)`}
        actions={<Link className="text-sm text-primary" href="/lits/sorties">Sorties prévues</Link>} />
      {sp.ok && <Notice tone="ok">{({ demande: "Demande envoyée au service receveur.", acceptee: "Transfert accepté : lit réservé.", refusee: "Transfert refusé.", effectuee: "Transfert effectué : le patient est dans son nouveau lit.", annulee: "Transfert annulé." } as Record<string, string>)[sp.ok]}</Notice>}
      {sp.erreur && <Notice tone="danger"><span data-erreur>{sp.erreur}</span></Notice>}
      {handovers?.error && <Notice tone="danger">Les transmissions de réanimation sont indisponibles.</Notice>}
      {icuId && !icuPatient && <Notice tone="warn">Séjour de réanimation inaccessible ou terminé.</Notice>}
      {icuId && icuPatient && <Card title="Préparer le transfert de réanimation" className="mb-4">
        <p className="mb-3 text-sm">{fullName(icuPatient)} · {icuPatient.file_number}</p>
        <form action={requestIcuTransfer.bind(null, icuId)} className="grid gap-3 md:grid-cols-2">
          <Field label="Service receveur"><Select name="to_ward_id" required defaultValue="">
            <option value="" disabled>Choisir</option>{(wards ?? []).filter((w) => w.id !== icu?.data?.ward_id)
              .map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
          </Select></Field>
          <Field label="Motif"><Input name="reason" required minLength={3} /></Field>
          <Field label="Surveillances à reprendre"><Textarea name="monitoring" required minLength={3} maxLength={1000} /></Field>
          <Field label="Actions, examens ou résultats en attente"><Textarea name="pending" required minLength={3} maxLength={1000} /></Field>
          <Submit>Envoyer la demande et la transmission</Submit>
        </form>
      </Card>}
      <Card title="En cours">
        {!open.length ? <p className="text-sm text-muted">Aucun transfert en cours.</p> : <ul className="divide-y divide-line">{open.map((t) => {
          const handover = byTransfer.get(t.id);
          return (
          <li key={t.id} className="py-3 text-sm" data-transfert={t.admission?.patient?.file_number}>
            <p><Link href={`/admissions/${t.admission?.id}`} className="font-semibold">{name(t)}</Link> · {t.from?.name ?? "?"} → <b>{t.to?.name}</b> <Badge tone={STATUS[t.status].tone}>{STATUS[t.status].label}{t.bed ? ` · lit ${bedName(t.bed)}` : ""}</Badge></p>
            <p className="text-ink-2">Motif : {t.reason}{t.handover ? ` · Transmission : ${t.handover}` : ""} · demandé le {dateTimeFr(t.requested_at)}</p>
            {handover && <dl className="mt-2 whitespace-pre-wrap rounded-lg bg-bg p-2">
              <dt className="font-semibold">Surveillances à reprendre</dt><dd>{handover.monitoring}</dd>
              <dt className="mt-1 font-semibold">Actions en attente</dt><dd>{handover.pending_actions}</dd>
            </dl>}
            <div className="mt-2 flex flex-wrap items-end gap-2">
              {t.status === "demandee" && <>
                <form action={answerTransfer.bind(null, t.id, true)} className="flex items-end gap-1" data-accept>
                  <Field label="Lit réservé"><Select name="bed_id" required defaultValue=""><option value="" disabled>{freeBeds(t.to_ward_id).length ? "Choisir…" : "Aucun lit libre"}</option>{freeBeds(t.to_ward_id).map((b) => <option key={b.id} value={b.id}>{bedName(b)}</option>)}</Select></Field>
                  <Submit variant="secondary" pendingText="…">Accepter</Submit></form>
                <form action={answerTransfer.bind(null, t.id, false)} className="flex items-end gap-1" data-refuse>
                  <Field label="Motif du refus"><Input name="reason" required minLength={3} /></Field><Submit variant="ghost" pendingText="…">Refuser</Submit></form>
              </>}
              {t.status === "acceptee" && <form action={closeTransfer.bind(null, t.id, true)}><Submit pendingText="…">Transfert effectué</Submit></form>}
              <form action={closeTransfer.bind(null, t.id, false)}><Submit variant="ghost" pendingText="…">Annuler</Submit></form>
            </div>
          </li>); })}</ul>}
      </Card>
      <Card title="Demander un transfert">
        <form action={requestTransfer} className="grid gap-3 md:grid-cols-2" data-request>
          <Field label="Patient hospitalisé"><Select name="admission_id" required defaultValue=""><option value="" disabled>Choisir…</option>
            {((adms ?? []) as unknown as { id: string; ward: { name: string } | null; patient: { first_name: string; last_name: string; file_number: string } | null }[]).map((a) =>
              <option key={a.id} value={a.id}>{a.patient ? `${fullName(a.patient)} · ${a.patient.file_number}` : a.id} ({a.ward?.name ?? "?"})</option>)}</Select></Field>
          <Field label="Service receveur"><Select name="to_ward_id" required defaultValue=""><option value="" disabled>Choisir…</option>{(wards ?? []).map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}</Select></Field>
          <Field label="Motif"><Input name="reason" required minLength={3} /></Field>
          <Field label="Transmission pour le service receveur"><Input name="handover" /></Field>
          <div><Submit>Envoyer la demande</Submit></div>
        </form>
      </Card>
      {list.some((t) => !open.includes(t)) && (
        <Card title="7 derniers jours">
          <ul className="divide-y divide-line text-sm">{list.filter((t) => !open.includes(t)).map((t) => (
            <li key={t.id} className="py-1.5">{name(t)} · {t.from?.name} → {t.to?.name} <Badge tone={STATUS[t.status].tone}>{STATUS[t.status].label}</Badge>{t.refusal_reason ? ` · ${t.refusal_reason}` : ""}</li>))}</ul>
        </Card>)}
    </>
  );
}
