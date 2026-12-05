import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, Card, Field, Input, Notice, PageHeader, Select, Stat } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, fullName, todayISO } from "@/lib/format";
import { CATARACT_COMPLICATION, CATARACT_STATUS, CATARACT_TECH, OUTCOME, av, outcome } from "@/lib/echo-blood-eye";
import { addCataractCase, recordCataract } from "../ophtalmo-actions";

export const metadata = { title: "Chirurgie de la cataracte" };
export const dynamic = "force-dynamic";
const OK: Record<string, string> = { cas: "Patient inscrit.", opere: "Intervention enregistrée.", resultat: "Résultat visuel enregistré." };
const pc = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)} %` : "—");

/** Du patient inscrit au résultat visuel : suivi des résultats selon les catégories de l'OMS. */
export default async function Page({ params, searchParams }: { params: Promise<{ code: string }>; searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "medecin", "infirmier", "direction"]);
  if ((await params).code !== "OPH") notFound();
  const sp = await searchParams;
  const doctor = can(staff, ["admin", "medecin"]);
  const supabase = await createClient();
  const { data } = await supabase.from("cataract_cases").select("*, patient:patients(id, first_name, last_name, file_number), surgeon:profiles!cataract_cases_surgeon_id_fkey(full_name)").neq("status", "annule").order("created_at", { ascending: false }).limit(300);
  const cases = data ?? [];
  const done = cases.filter((c) => c.status === "suivi_fait");
  const count = (k: "va_presenting" | "va_best", o: string) => done.filter((c) => outcome(c[k]) === o).length;
  const comps = cases.filter((c) => c.surgery_on && c.complications.length > 0).length;
  const operated = cases.filter((c) => c.surgery_on).length;
  const sel = "rounded-lg border border-line px-2 py-1 text-sm";
  return (
    <>
      <PageHeader title="Chirurgie de la cataracte" subtitle="Liste d'attente, intervention, résultat visuel et complications"
        actions={<Link className="text-sm text-primary" href="/services-cliniques/OPH">← Ophtalmologie</Link>} />
      {sp.ok && OK[sp.ok] && <Notice tone="ok">{OK[sp.ok]}</Notice>}
      {sp.erreur && <Notice tone="danger"><span data-erreur>{sp.erreur}</span></Notice>}
      <div className="mb-6 grid gap-4 sm:grid-cols-4" data-cataracte-stats={`${done.length}|${count("va_presenting", "bon")}`}>
        <Stat label="En attente" value={cases.filter((c) => c.status === "en_attente").length} />
        <Stat label="Résultats connus" value={done.length} hint={`${cases.filter((c) => c.status === "opere").length} opéré(s) sans résultat`} />
        <Stat label="Bon résultat (≥ 3/10)" value={pc(count("va_presenting", "bon"), done.length)} hint={`avec la correction habituelle · ${pc(count("va_best", "bon"), done.length)} avec la meilleure correction`} />
        <Stat label="Complications opératoires" value={pc(comps, operated)} hint={`${comps} sur ${operated} intervention(s)`} />
      </div>
      <p className="mb-4 text-xs text-muted">Catégories de l&apos;OMS : bon ≥ 3/10 (6/18), limite de 1/10 à 3/10, mauvais &lt; 1/10 (6/60). Résultat limite : {pc(count("va_presenting", "limite"), done.length)} · mauvais : {pc(count("va_presenting", "mauvais"), done.length)}.</p>
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="flex flex-col gap-3 lg:col-span-2">
          {cases.map((c) => { const p = c.patient as { id: string; first_name: string; last_name: string; file_number: string }; const o = outcome(c.va_presenting); return (
            <div key={c.id} className="rounded-[var(--radius-card)] border border-line bg-surface p-4 text-sm" data-cataracte={c.status}>
              <div className="flex flex-wrap items-center gap-2">
                <Link className="font-semibold text-primary" href={`/patients/${p.id}`}>{fullName(p)}</Link><span className="text-xs text-muted">{p.file_number}</span>
                <Badge>{c.eye === "od" ? "Œil droit" : "Œil gauche"}</Badge><Badge tone={CATARACT_STATUS[c.status].tone}>{CATARACT_STATUS[c.status].label}</Badge>
                {o && <Badge tone={OUTCOME[o].tone}>{OUTCOME[o].label}</Badge>}
              </div>
              <p className="mt-1">Avant : {av(c.preop_va)}{c.iol_power != null ? ` · implant ${String(c.iol_power).replace(".", ",")} D` : ""}{c.technique ? ` · ${CATARACT_TECH[c.technique]}` : ""}{c.surgery_on ? ` · opéré le ${dateFr(c.surgery_on)}` : ""}</p>
              {c.complications.length > 0 && <p className="text-danger">Complications : {(c.complications as string[]).map((x) => CATARACT_COMPLICATION[x]).join(", ")}</p>}
              {c.status === "suivi_fait" && <p>Après ({dateFr(c.outcome_on)}) : {av(c.va_presenting)} avec la correction habituelle · {av(c.va_best)} avec la meilleure correction</p>}
              {doctor && c.status === "en_attente" && (
                <details className="mt-2"><summary className="cursor-pointer text-xs font-semibold text-primary">Enregistrer l&apos;intervention</summary>
                  <form action={recordCataract.bind(null, c.id)} className="mt-2 flex flex-wrap items-end gap-2" data-cataracte-op>
                    <input type="hidden" name="step" value="chirurgie" />
                    <Field label="Date"><Input type="date" name="surgery_on" defaultValue={todayISO()} required /></Field>
                    <Field label="Technique"><select name="technique" className={sel} defaultValue={c.technique ?? "msics"}>{Object.entries(CATARACT_TECH).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
                    <Field label="Implant (D)"><Input name="iol_power" inputMode="decimal" className="w-20" defaultValue={c.iol_power ?? ""} /></Field>
                    <fieldset className="w-full text-xs"><legend className="font-semibold">Complications</legend><div className="flex flex-wrap gap-3">{Object.entries(CATARACT_COMPLICATION).map(([k, v]) => <label key={k} className="flex items-center gap-1"><input type="checkbox" name="complications" value={k} />{v}</label>)}</div></fieldset>
                    <Submit variant="secondary">Enregistrer</Submit>
                  </form>
                </details>
              )}
              {doctor && c.status === "opere" && (
                <form action={recordCataract.bind(null, c.id)} className="mt-2 flex flex-wrap items-end gap-2" data-cataracte-resultat>
                  <input type="hidden" name="step" value="resultat" />
                  <Field label="Contrôle du"><Input type="date" name="outcome_on" defaultValue={todayISO()} required /></Field>
                  <Field label="Acuité, correction habituelle *"><Input name="va_presenting" className="w-24" placeholder="5/10" /></Field>
                  <Field label="Meilleure correction"><Input name="va_best" className="w-24" placeholder="8/10" /></Field>
                  <Submit variant="secondary">Enregistrer le résultat</Submit>
                </form>
              )}
            </div>
          ); })}
          {cases.length === 0 && <p className="text-sm text-muted">Aucun patient inscrit.</p>}
        </div>
        {doctor && (
          <Card title="Inscrire un patient">
            <form action={addCataractCase} className="flex flex-col gap-2" data-cataracte-form>
              <Field label="N° de dossier *"><Input name="file_number" required /></Field>
              <Field label="Œil"><Select name="eye"><option value="od">Œil droit</option><option value="og">Œil gauche</option></Select></Field>
              <Field label="Acuité avant l'opération" hint="5/10, 6/18 ou décimal (0,05)"><Input name="preop_va" /></Field>
              <Field label="Puissance de l'implant (D)" hint="Issue de la biométrie"><Input name="iol_power" inputMode="decimal" /></Field>
              <Field label="Technique prévue"><Select name="technique" defaultValue="msics">{Object.entries(CATARACT_TECH).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
              <Submit>Inscrire</Submit>
            </form>
          </Card>
        )}
      </div>
    </>
  );
}
