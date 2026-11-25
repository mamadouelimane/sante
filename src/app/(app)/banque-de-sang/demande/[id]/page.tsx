import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, Card, Field, Notice, PageHeader, Select } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, dateTimeFr, todayISO } from "@/lib/format";
import { GROUPS, PRODUCT, REQ_STATUS, URGENCY, compatible } from "@/lib/blood";
import { allocate, deliver, finishTransfusion, recordGroup, recordRai, startTransfusion, vitals15 } from "../../actions";
import { Input } from "@/components/ui";
import { REACTION_TYPE } from "@/lib/blood-safety";

export const metadata = { title: "Demande de sang" };
const OK: Record<string, string> = { demandee: "Demande envoyée à la banque de sang.", prete: "Poches réservées.", delivree: "Poches délivrées au service.", debuter: "Contrôle ultime validé : transfusion commencée.", terminer: "Transfusion terminée.", groupage: "Détermination du groupe enregistrée.", rai: "RAI enregistrée.", surveillance: "Constantes à 15 minutes enregistrées." };

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "labo", "medecin", "infirmier", "direction", "qualite"]);
  const { id } = await params;
  const sp = await searchParams;
  const supabase = await createClient();
  const { data: r } = await supabase.from("transfusion_requests").select("*, patient:patients(id, first_name, last_name, file_number, blood_group), doctor:profiles!transfusion_requests_requested_by_fkey(full_name)").eq("id", id).maybeSingle();
  if (!r) notFound();
  const [{ data: tx }, { data: stock }] = await Promise.all([
    supabase.from("transfusions").select("id, crossmatch_ok, bedside_check, started_at, ended_at, pre_vitals, post_vitals, reaction, reaction_details, reaction_type, incident_id, delivered_at, vitals_15, second_checker, unit:blood_units(unit_number, product, abo, rh, expiry)").eq("request_id", id),
    supabase.from("blood_units").select("id, unit_number, abo, rh, expiry").eq("product", r.product).eq("status", "disponible").gte("expiry", todayISO()).order("expiry").limit(60),
  ]);
  const [{ data: groups }, { data: carers }] = await Promise.all([
    supabase.from("blood_group_tests").select("id, abo, rh, sample_at, sampled_by").eq("patient_id", r.patient.id).order("sample_at"),
    supabase.from("profiles").select("id, full_name").eq("active", true).in("role", ["infirmier", "medecin", "admin"]).neq("id", staff.id).order("full_name"),
  ]);
  const lab = can(staff, ["admin", "labo"]), care = can(staff, ["admin", "medecin", "infirmier"]);
  const group = r.patient_abo && r.patient_rh ? `${r.patient_abo}${r.patient_rh}` : "";
  const cand = (stock ?? []).filter((u) => !group || compatible(r.product, u.abo, u.rh, r.patient_abo!, r.patient_rh!));
  type T = { vitals_15: string | null; reaction_type: string | null; second_checker: string | null; id: string; crossmatch_ok: boolean; bedside_check: boolean | null; started_at: string | null; ended_at: string | null; pre_vitals: string | null; post_vitals: string | null; reaction: boolean | null; reaction_details: string | null; incident_id: string | null; delivered_at: string | null; unit: { unit_number: string; product: string; abo: string; rh: string; expiry: string } };
  return (
    <>
      <PageHeader title={`Demande de sang n° ${r.number}`} subtitle={`${r.patient.first_name} ${r.patient.last_name} (${r.patient.file_number}) · ${r.quantity} ${PRODUCT[r.product]} · ${r.doctor?.full_name ?? ""} · ${dateTimeFr(r.requested_at)}`}
        actions={<Link className="text-sm text-primary underline" href="/banque-de-sang">Banque de sang</Link>} />
      {sp.ok && OK[sp.ok] && <div className="mb-4"><Notice tone="ok">{OK[sp.ok]}</Notice></div>}
      {sp.erreur && <div className="mb-4"><Notice tone="danger"><span data-erreur>{sp.erreur}</span></Notice></div>}
      <div className="mb-4 flex flex-wrap gap-2"><Badge tone={REQ_STATUS[r.status].t}>{REQ_STATUS[r.status].l}</Badge><Badge tone={r.urgency === "vitale" ? "danger" : "neutral"}>{URGENCY[r.urgency]}</Badge>
        <Badge tone="info">Receveur : {group || "groupe à confirmer"}</Badge>{r.hb && <Badge tone="neutral">Hb {String(r.hb).replace(".", ",")} g/dL</Badge>}</div>
      <p className="mb-6 text-sm">Indication : {r.indication}</p>

      <Card title="Immuno-hématologie du receveur" className="mb-6">
        <div className="flex flex-col gap-2 text-sm" data-ih>
          <p>Déterminations du groupe : {(groups ?? []).length === 0 ? "aucune" : (groups ?? []).map((g) => `${g.abo}${g.rh} (${dateTimeFr(g.sample_at)}, ${g.sampled_by})`).join(" · ")}
            {" "}<Badge tone={new Set((groups ?? []).map((g) => g.sample_at)).size >= 2 && new Set((groups ?? []).map((g) => g.abo + g.rh)).size === 1 ? "ok" : "warn"}>{new Set((groups ?? []).map((g) => g.sample_at)).size}/2</Badge></p>
          <p>RAI : {r.rai_result ? `${r.rai_result === "negative" ? "négative" : `POSITIVE (${r.rai_specificity})`} le ${dateTimeFr(r.rai_at)}` : "non faite"}{r.rai_at && new Date(r.rai_at).getTime() < Date.now() - 72 * 3600000 && <Badge tone="danger">périmée (&gt; 72 h)</Badge>}</p>
          {lab && ["demandee", "prete"].includes(r.status) && (
            <div className="grid gap-3 lg:grid-cols-2">
              <form action={recordGroup.bind(null, r.id, r.patient.id)} className="flex flex-wrap items-end gap-2" data-group-form>
                <Field label="Groupe"><Select name="group">{GROUPS.map((g) => <option key={g} value={g}>{g}</option>)}</Select></Field>
                <Field label="Prélevé le"><Input type="datetime-local" name="sample_at" /></Field>
                <Field label="Par"><Input name="sampled_by" className="w-32" /></Field>
                <Submit variant="secondary">Enregistrer</Submit>
              </form>
              <form action={recordRai.bind(null, r.id)} className="flex flex-wrap items-end gap-2" data-rai-form>
                <Field label="RAI"><Select name="result"><option value="negative">Négative</option><option value="positive">Positive</option></Select></Field>
                <Field label="Spécificité"><Input name="specificity" className="w-28" /></Field>
                <Submit variant="secondary">Enregistrer la RAI</Submit>
              </form>
            </div>
          )}
        </div>
      </Card>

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
            {t.reaction && <p className="text-sm text-danger" data-reaction>Réaction transfusionnelle{t.reaction_type ? ` (${REACTION_TYPE[t.reaction_type]})` : ""} : {t.reaction_details} — <Link className="underline" href={`/qualite/evenements/${t.incident_id}`}>déclaration d&apos;hémovigilance</Link></p>}
            {care && t.delivered_at && !t.started_at && (
              <form action={startTransfusion.bind(null, r.id, t.id)} className="mt-2 flex flex-col gap-2" data-bedside>
                <p className="text-sm font-semibold">Contrôle ultime au lit, à deux soignants</p>
                <div className="flex flex-wrap gap-2">
                  <input name="scan" placeholder="Scanner le n° de la poche" className="rounded-lg border border-line px-3 py-2 text-sm" />
                  <select name="bedside_abo" defaultValue="" className="rounded-lg border border-line px-3 py-2 text-sm"><option value="">Test ABO au lit…</option>{["A", "B", "AB", "O"].map((g) => <option key={g} value={g}>{g}</option>)}</select>
                  <select name="second" defaultValue="" className="rounded-lg border border-line px-3 py-2 text-sm"><option value="">Second soignant…</option>{(carers ?? []).map((c) => <option key={c.id} value={c.id}>{c.full_name}</option>)}</select>
                </div>
                <input name="vitals" placeholder="Constantes avant (TA, pouls, T°)" className="rounded-lg border border-line px-3 py-2 text-sm" />
                <div><Submit>Débuter la transfusion</Submit></div>
              </form>
            )}
            {care && t.started_at && !t.ended_at && (
              <>
              {!t.vitals_15 ? (
                <form action={vitals15.bind(null, r.id, t.id)} className="mt-2 flex flex-wrap gap-2" data-vitals15>
                  <input name="vitals" placeholder="Constantes à 15 min (TA, pouls, T°)" className="rounded-lg border border-line px-3 py-2 text-sm" />
                  <Submit variant="secondary">Noter</Submit>
                </form>
              ) : <p className="text-xs text-muted">À 15 min : {t.vitals_15}</p>}
              <form action={finishTransfusion.bind(null, r.id, t.id)} className="mt-2 flex flex-col gap-2" data-finish>
                <input name="vitals" placeholder="Constantes après (TA, pouls, T°)" className="rounded-lg border border-line px-3 py-2 text-sm" />
                <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="reaction" className="h-4 w-4" /> Réaction transfusionnelle (frissons, fièvre, urticaire, dyspnée, hypotension…)</label>
                <div className="flex flex-wrap gap-2">
                  <select name="reaction_type" defaultValue="" className="rounded-lg border border-line px-3 py-2 text-sm"><option value="">Type de réaction…</option>{Object.entries(REACTION_TYPE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
                  <select name="imputability" defaultValue="" className="rounded-lg border border-line px-3 py-2 text-sm"><option value="">Imputabilité…</option><option value="0">0 · exclue</option><option value="1">1 · possible</option><option value="2">2 · probable</option><option value="3">3 · certaine</option></select>
                </div>
                <textarea name="details" rows={2} placeholder="Description de la réaction" className="rounded-lg border border-line px-3 py-2 text-sm" />
                <div><Submit>Terminer la transfusion</Submit></div>
              </form>
              </>
            )}
          </div>
        ))}
      </Card>
    </>
  );
}
