import { Badge, Card, Input } from "@/components/ui";
import { Submit } from "@/components/submit";
import { createClient } from "@/lib/supabase/server";
import { buildSummary } from "@/lib/patient-summary";
import { ENGINE, suggestCodes } from "@/lib/coding-assistant";
import { acceptCode, rateSummary, rejectCode } from "@/app/(app)/assistant/actions";

/** Assistant clinique : synthèse du dossier et codes CIM-10 proposés à partir du texte saisi.
 *  Calculé sur place, sans service extérieur ; chaque choix du soignant est tracé. */
export async function ClinicalAssistant({ patientId, visitId, admissionId, text, back, editable = true }:
  { patientId: string; visitId?: string; admissionId?: string; text: string; back: string; editable?: boolean }) {
  const supabase = await createClient();
  const ctx = { patientId, visitId: visitId ?? null, admissionId: admissionId ?? null, back };
  let dq = supabase.from("diagnoses").select("code").neq("status", "errone");
  dq = visitId ? dq.eq("visit_id", visitId) : dq.eq("admission_id", admissionId!);
  let rq = supabase.from("ai_suggestions").select("suggestion").eq("kind", "codage").eq("decision", "refusee");
  rq = visitId ? rq.eq("visit_id", visitId) : rq.eq("admission_id", admissionId!);
  const [summary, { data: icd }, { data: syn }, { data: coded }, { data: refused }] = await Promise.all([
    buildSummary(supabase, patientId, visitId),
    supabase.from("icd10").select("code, label"),
    supabase.from("icd_synonyms").select("term, code"),
    dq, rq,
  ]);
  const exclude = [...(coded ?? []).map((c) => c.code), ...(refused ?? []).map((r) => r.suggestion.split(" ")[0])];
  const sugg = editable ? suggestCodes(text, icd ?? [], syn ?? [], exclude) : [];

  return (
    <Card title="Assistant clinique">
      <div className="flex flex-col gap-4 text-sm" data-assistant>
        {summary && (
          <details open className="group" data-summary>
            <summary className="cursor-pointer font-medium">Synthèse du dossier</summary>
            <p className="mt-2">{summary.headline}.</p>
            {summary.alerts.length > 0 && (
              <ul className="mt-2 flex flex-col gap-1" data-alerts>
                {summary.alerts.map((a) => <li key={a} className="rounded-md bg-[var(--color-danger-soft,#fde8e8)] px-2 py-1 text-[var(--color-danger,#b42318)]">{a}</li>)}
              </ul>
            )}
            {summary.sections.map((s) => (
              <div key={s.title} className="mt-3">
                <div className="text-xs font-semibold text-muted">{s.title}</div>
                <ul className="mt-1 list-disc pl-5">{s.items.map((i) => <li key={i}>{i}</li>)}</ul>
              </div>
            ))}
            {summary.sources === 0 && <p className="mt-2 text-muted">Premier passage : le dossier ne contient pas encore d&apos;antécédent.</p>}
            {editable && (
              <form action={rateSummary.bind(null, ctx)} className="mt-3 flex flex-wrap items-center gap-2 border-t border-line pt-2">
                <span className="text-xs text-muted">Cette synthèse est-elle juste ?</span>
                <Submit variant="ghost" name="avis" value="utile" pendingText="…">Oui, utile</Submit>
                <Input name="comment" placeholder="Ce qui est inexact…" className="w-56" />
                <Submit variant="ghost" name="avis" value="inexacte" pendingText="…">Signaler une erreur</Submit>
              </form>
            )}
          </details>
        )}

        {editable && (
          <div className="border-t border-line pt-3" data-suggestions>
            <div className="font-medium">Codes CIM-10 suggérés</div>
            <p className="text-xs text-muted">Repérés dans le motif et l&apos;observation. À valider par le soignant ; les termes niés (« pas de… ») sont ignorés.</p>
            {sugg.length === 0 && <p className="mt-2 text-muted">Aucune suggestion : complétez le motif ou l&apos;observation, puis enregistrez.</p>}
            {sugg.map((s) => {
              const payload = { code: s.code, label: s.label, evidence: s.evidence.join(", "), score: s.score };
              return (
                <div key={s.code} className="mt-2 flex items-start justify-between gap-2 rounded-lg border border-line p-2" data-sugg={s.code}>
                  <div>
                    <div><b className="font-mono">{s.code}</b> {s.label}</div>
                    <div className="mt-1 flex flex-wrap items-center gap-1 text-xs text-muted">
                      <Badge tone={s.score >= 0.85 ? "ok" : "neutral"}>{s.score >= 0.85 ? "Correspondance forte" : "À vérifier"}</Badge>
                      repéré : « {s.evidence.join(" », « ")} »
                    </div>
                  </div>
                  <div className="flex gap-1">
                    <form action={acceptCode.bind(null, ctx, payload)}><Submit variant="secondary" pendingText="…">Retenir</Submit></form>
                    <form action={rejectCode.bind(null, ctx, payload)}><Submit variant="ghost" pendingText="…">Écarter</Submit></form>
                  </div>
                </div>
              );
            })}
            <p className="mt-2 text-[11px] text-muted">Moteur {ENGINE}, calculé dans l&apos;établissement.</p>
          </div>
        )}
      </div>
    </Card>
  );
}
