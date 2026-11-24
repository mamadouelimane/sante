import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, Card, Notice, PageHeader, Table, Td } from "@/components/ui";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, fullName } from "@/lib/format";
import { setEnrollment } from "../actions";

export const metadata = { title: "Étude clinique" };
const ST: Record<string, [string, "neutral" | "info" | "ok" | "warn" | "danger"]> = { preselectionne: ["Présélectionné", "info"], inclus: ["Inclus", "ok"], non_eligible: ["Non éligible", "neutral"], refus: ["Refus du patient", "warn"], retire: ["Retiré", "danger"], termine: ["Terminé", "neutral"] };

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "medecin", "direction", "qualite"]);
  const { id } = await params; const sp = await searchParams;
  const supabase = await createClient();
  const { data: t } = await supabase.from("clinical_trials").select("*").eq("id", id).maybeSingle();
  if (!t) notFound();
  const inv = can(staff, ["admin", "medecin"]);
  const [{ data: en }, cand] = await Promise.all([
    supabase.from("trial_enrollments").select("id, status, consent_on, consent_version, arm, study_code, reason, updated_at, patient:patients(id, first_name, last_name, file_number)").eq("trial_id", id).order("updated_at", { ascending: false }),
    inv && t.status === "ouvert" ? supabase.rpc("trial_candidates", { p_trial: id }) : Promise.resolve({ data: [] }),
  ]);
  const c = t.criteria as { age_min?: number; age_max?: number; sex?: string; icd_include?: string[]; icd_exclude?: string[]; exclude_pregnant?: boolean };
  const included = (en ?? []).filter((e) => e.status === "inclus").length;
  return (
    <>
      <PageHeader title={`${t.acronym} — ${t.title}`} subtitle={`${t.sponsor ?? "Promoteur non précisé"} · avis d’éthique ${t.ethics_approval}${t.registry_id ? ` · ${t.registry_id}` : ""} · consentement ${t.consent_version}`} actions={<Link className="text-sm text-primary" href="/essais-cliniques">← Essais cliniques</Link>} />
      {sp.ok && <Notice tone="ok">Enregistré.</Notice>}
      {sp.erreur && <div data-erreur><Notice tone="danger">{sp.erreur}</Notice></div>}
      <Card className="mb-6">
        <p className="text-sm">Critères : {[c.age_min !== undefined && `${c.age_min} ans et plus`, c.age_max !== undefined && `${c.age_max} ans au plus`, c.sex && `sexe ${c.sex}`, c.icd_include?.length && `diagnostic ${c.icd_include.join(" ou ")}`, c.icd_exclude?.length && `sans ${c.icd_exclude.join(", ")}`, c.exclude_pregnant && "hors grossesse"].filter(Boolean).join(" · ") || "aucun"}</p>
        <p className="text-sm" data-progress>Inclusions : <b>{included}</b>{t.target ? ` sur ${t.target}` : ""}{t.arms?.length ? ` · bras : ${t.arms.join(", ")}` : ""}</p>
        <p className="mt-2 text-xs text-muted">La présélection n’est qu’une aide : l’éligibilité est confirmée par l’investigateur, et aucune inclusion n’est possible sans consentement éclairé daté (version {t.consent_version}).</p>
      </Card>
      <div className="grid gap-6 lg:grid-cols-2">
        <Card title={`Patients présélectionnés (${(cand.data ?? []).length})`}>
          <ul className="flex flex-col gap-3">{((cand.data ?? []) as { patient_id: string; file_number: string; name: string; age: number; sex: string; matched: string | null }[]).map((p) => (
            <li key={p.patient_id} className="rounded-lg border border-line p-3 text-sm" data-candidate={p.file_number}>
              <b>{p.name}</b> <span className="text-muted">{p.file_number} · {p.age} ans · {p.sex}{p.matched ? ` · ${p.matched}` : ""}</span>
              <div className="mt-2 flex flex-wrap gap-2">
                <form action={setEnrollment.bind(null, id, p.patient_id, "inclus")} className="flex items-center gap-1" data-include>
                  <input name="consent" type="date" className="rounded border border-line px-1 text-xs" aria-label="Date du consentement" />
                  {t.arms?.length ? <select name="arm" className="rounded border border-line text-xs"><option value="">bras…</option>{t.arms.map((a: string) => <option key={a} value={a}>{a}</option>)}</select> : null}
                  <button className="rounded border border-primary px-2 py-0.5 text-xs text-primary">Inclure</button>
                </form>
                <form action={setEnrollment.bind(null, id, p.patient_id, "non_eligible")} className="flex items-center gap-1"><input name="reason" placeholder="motif" className="w-28 rounded border border-line px-1 text-xs" /><button className="rounded border border-line px-2 py-0.5 text-xs" data-not-eligible>Non éligible</button></form>
                <form action={setEnrollment.bind(null, id, p.patient_id, "refus")} className="flex items-center gap-1"><input name="reason" placeholder="motif" className="w-28 rounded border border-line px-1 text-xs" /><button className="rounded border border-line px-2 py-0.5 text-xs">Refus</button></form>
              </div>
            </li>))}</ul>
        </Card>
        <Card title="Suivi des patients examinés">
          <Table head={["Patient", "Statut", "Consentement", "Code étude"]} empty="Aucun patient examiné.">
            {(en ?? []).map((e) => { const p = e.patient as unknown as { first_name: string; last_name: string; file_number: string }; return (
              <tr key={e.id} data-enrolled={p.file_number} data-enrolled-status={e.status}>
                <Td>{fullName(p)}<div className="text-xs text-muted">{p.file_number}</div></Td>
                <Td><Badge tone={ST[e.status][1]}>{ST[e.status][0]}</Badge>{e.arm && <div className="text-xs">{e.arm}</div>}{e.reason && <div className="text-xs text-muted">{e.reason}</div>}</Td>
                <Td>{e.consent_on ? `${dateFr(e.consent_on)} (${e.consent_version})` : "—"}</Td><Td className="font-mono text-xs">{e.study_code ?? "—"}</Td>
              </tr>); })}
          </Table>
        </Card>
      </div>
    </>
  );
}
