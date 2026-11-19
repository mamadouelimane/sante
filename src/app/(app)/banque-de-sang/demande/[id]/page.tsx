import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, Card, Field, Notice, PageHeader, Select } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, dateTimeFr, todayISO } from "@/lib/format";
import { GROUPS, PRODUCT, REQ_STATUS, URGENCY, compatible } from "@/lib/blood";
import { allocate, deliver, transfusionAction } from "../../actions";

export const metadata = { title: "Demande de sang" };
const OK: Record<string, string> = { demandee: "Demande envoyée à la banque de sang.", prete: "Poches réservées.", delivree: "Poches délivrées au service.", debuter: "Transfusion commencée.", terminer: "Transfusion terminée." };

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "labo", "medecin", "infirmier", "direction", "qualite"]);
  const { id } = await params;
  const sp = await searchParams;
  const supabase = await createClient();
  const { data: r } = await supabase.from("transfusion_requests").select("*, patient:patients(id, first_name, last_name, file_number, blood_group), doctor:profiles!transfusion_requests_requested_by_fkey(full_name)").eq("id", id).maybeSingle();
  if (!r) notFound();
  const [{ data: tx }, { data: stock }] = await Promise.all([
    supabase.from("transfusions").select("id, crossmatch_ok, bedside_check, started_at, ended_at, pre_vitals, post_vitals, reaction, reaction_details, incident_id, delivered_at, unit:blood_units(unit_number, product, abo, rh, expiry)").eq("request_id", id),
    supabase.from("blood_units").select("id, unit_number, abo, rh, expiry").eq("product", r.product).eq("status", "disponible").gte("expiry", todayISO()).order("expiry").limit(60),
  ]);
  const lab = can(staff, ["admin", "labo"]), care = can(staff, ["admin", "medecin", "infirmier"]);
  const group = r.patient_abo && r.patient_rh ? `${r.patient_abo}${r.patient_rh}` : "";
  const cand = (stock ?? []).filter((u) => !group || compatible(r.product, u.abo, u.rh, r.patient_abo!, r.patient_rh!));
  type T = { id: string; crossmatch_ok: boolean; bedside_check: boolean | null; started_at: string | null; ended_at: string | null; pre_vitals: string | null; post_vitals: string | null; reaction: boolean | null; reaction_details: string | null; incident_id: string | null; delivered_at: string | null; unit: { unit_number: string; product: string; abo: string; rh: string; expiry: string } };
  return (
    <>
      <PageHeader title={`Demande de sang n° ${r.number}`} subtitle={`${r.patient.first_name} ${r.patient.last_name} (${r.patient.file_number}) · ${r.quantity} ${PRODUCT[r.product]} · ${r.doctor?.full_name ?? ""} · ${dateTimeFr(r.requested_at)}`}
        actions={<Link className="text-sm text-primary underline" href="/banque-de-sang">Banque de sang</Link>} />
      {sp.ok && OK[sp.ok] && <div className="mb-4"><Notice tone="ok">{OK[sp.ok]}</Notice></div>}
      {sp.erreur && <div className="mb-4"><Notice tone="danger">{sp.erreur}</Notice></div>}
      <div className="mb-4 flex flex-wrap gap-2"><Badge tone={REQ_STATUS[r.status].t}>{REQ_STATUS[r.status].l}</Badge><Badge tone={r.urgency === "vitale" ? "danger" : "neutral"}>{URGENCY[r.urgency]}</Badge>
        <Badge tone="info">Receveur : {group || "groupe à confirmer"}</Badge>{r.hb && <Badge tone="neutral">Hb {String(r.hb).replace(".", ",")} g/dL</Badge>}</div>
      <p className="mb-6 text-sm">Indication : {r.indication}</p>

      {lab && ["demandee", "prete"].includes(r.status) && (
        <Card title="Préparation par la banque de sang" className="mb-6">
          <form action={allocate.bind(null, r.id)} className="flex flex-col gap-3">
            <Field label="Groupe du receveur confirmé (groupage et RAI)"><Select name="group" defaultValue={group} required>{["", ...GROUPS].map((g) => <option key={g} value={g}>{g || "—"}</option>)}</Select></Field>
            <p className="text-sm text-muted">Poches {group ? "compatibles" : "disponibles (confirmez le groupe pour filtrer)"} — cochez celles dont l&apos;épreuve de compatibilité est satisfaisante :</p>
            <div className="grid gap-1 sm:grid-cols-2" data-candidates>
              {cand.length === 0 && <p className="text-sm text-danger">Aucune poche compatible en stock : contactez le CNTS.</p>}
              {cand.map((u) => <label key={u.id} className="flex items-center gap-2 text-sm" data-candidate={u.unit_number}><input type="checkbox" name="unit" value={u.id} className="h-4 w-4" />{u.unit_number} — <b>{u.abo}{u.rh}</b> — périme le {dateFr(u.expiry)}</label>)}
            </div>
            <div><Submit>Réserver les poches</Submit></div>
          </form>
          {r.status === "prete" && <form action={deliver.bind(null, r.id)} className="mt-4 border-t border-line pt-4"><Submit variant="secondary">Délivrer au service</Submit></form>}
        </Card>
      )}

      <Card title="Poches et transfusion">
        {((tx ?? []) as unknown as T[]).length === 0 ? <p className="text-sm text-muted">Aucune poche réservée.</p> : ((tx ?? []) as unknown as T[]).map((t) => (
          <div key={t.id} className="mb-4 rounded-lg border border-line p-3" data-transfusion={t.unit.unit_number}>
            <p className="text-sm"><b>{t.unit.unit_number}</b> — {t.unit.product} <b>{t.unit.abo}{t.unit.rh}</b> — compatibilité {t.crossmatch_ok ? "satisfaisante" : "NON"} — {t.delivered_at ? `délivrée le ${dateTimeFr(t.delivered_at)}` : "en attente de délivrance"}</p>
            {t.started_at && <p className="text-xs text-muted">Contrôle ultime fait · début {dateTimeFr(t.started_at)}{t.pre_vitals ? ` (${t.pre_vitals})` : ""}{t.ended_at ? ` · fin ${dateTimeFr(t.ended_at)}${t.post_vitals ? ` (${t.post_vitals})` : ""}` : ""}</p>}
            {t.reaction && <p className="text-sm text-danger" data-reaction>Réaction transfusionnelle : {t.reaction_details} — <Link className="underline" href={`/qualite/evenements/${t.incident_id}`}>déclaration d&apos;hémovigilance</Link></p>}
            {care && t.delivered_at && !t.started_at && (
              <form action={transfusionAction.bind(null, r.id, t.id, "debuter")} className="mt-2 flex flex-col gap-2">
                <label className="flex items-start gap-2 text-sm"><input type="checkbox" name="check" className="mt-1 h-4 w-4" /><span>Contrôle ultime au lit du malade fait : identité du patient vérifiée avec la poche et la demande, carte de contrôle ABO concordante.</span></label>
                <input name="vitals" placeholder="Constantes avant (TA, pouls, T°)" className="rounded-lg border border-line px-3 py-2 text-sm" />
                <div><Submit>Débuter la transfusion</Submit></div>
              </form>
            )}
            {care && t.started_at && !t.ended_at && (
              <form action={transfusionAction.bind(null, r.id, t.id, "terminer")} className="mt-2 flex flex-col gap-2">
                <input name="vitals" placeholder="Constantes après (TA, pouls, T°)" className="rounded-lg border border-line px-3 py-2 text-sm" />
                <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="reaction" className="h-4 w-4" /> Réaction transfusionnelle (frissons, fièvre, urticaire, dyspnée, hypotension…)</label>
                <textarea name="details" rows={2} placeholder="Description de la réaction" className="rounded-lg border border-line px-3 py-2 text-sm" />
                <div><Submit>Terminer la transfusion</Submit></div>
              </form>
            )}
          </div>
        ))}
      </Card>
    </>
  );
}
