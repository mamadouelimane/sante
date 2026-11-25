import Link from "next/link";
import { Badge, Card, Field, Input, LinkButton, Notice, PageHeader, Select, Stat, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, dateTimeFr, fullName } from "@/lib/format";
import { REJECTION } from "@/lib/lab-quality";
import { saveCompetency, saveEqa, toggleAutoverify } from "../actions";

export const metadata = { title: "Indicateurs du laboratoire" };
export const dynamic = "force-dynamic";
const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)} %` : "—");
const OK: Record<string, string> = { auto_on: "Validation automatique activée pour cet examen.", auto_off: "Validation automatique désactivée.", eqa: "Évaluation externe enregistrée.", habilitation: "Habilitation enregistrée." };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requireRole(["admin", "labo", "direction", "qualite"]);
  const sp = await searchParams;
  const to = sp.au ?? new Date().toISOString().slice(0, 10), from = sp.du ?? new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10);
  const supabase = await createClient();
  const [{ data: ind }, { data: tests }, { data: eqa }, { data: comp }, { data: staff }, { data: late }] = await Promise.all([
    supabase.rpc("lab_indicators", { p_from: from, p_to: to }),
    supabase.from("lab_tests").select("id, name, tube, tat_target_min, autoverify, autoverify_at, by:profiles!lab_tests_autoverify_by_fkey(full_name)").eq("active", true).order("name"),
    supabase.from("lab_eqa").select("id, scheme, sample, received_on, result, target, z_score, acceptable, corrective_action, test:lab_tests(name)").order("received_on", { ascending: false }).limit(20),
    supabase.from("lab_competencies").select("id, area, assessed_on, valid_until, who:profiles!lab_competencies_profile_id_fkey(full_name)").order("valid_until"),
    supabase.from("profiles").select("id, full_name").eq("active", true).or("role.eq.labo,extra_roles.cs.{labo}").order("full_name"),
    supabase.from("lab_orders").select("id, created_at, urgency, patient:patients(first_name, last_name), items:lab_order_items(test_name, test:lab_tests(tat_target_min))").in("status", ["demandee", "prelevee", "resultats"]).order("created_at").limit(300),
  ]);
  const i = (ind ?? {}) as Record<string, number | null> & { rejections?: Record<string, number> };
  const now = Date.now();
  type L = { id: string; created_at: string; urgency: string; patient: { first_name: string; last_name: string } | null; items: { test_name: string; test: { tat_target_min: number } | null }[] };
  const overdue = ((late ?? []) as unknown as L[]).map((o) => { const target = Math.max(...o.items.map((x) => x.test?.tat_target_min ?? 240)) * (o.urgency === "urgent" ? 0.25 : 1); return { o, target, mins: (now - +new Date(o.created_at)) / 60e3 }; }).filter((x) => x.mins > x.target);
  const today = new Date().toISOString().slice(0, 10);
  return (
    <>
      <PageHeader title="Indicateurs du laboratoire (ISO 15189)" subtitle={`Du ${dateFr(from)} au ${dateFr(to)}`} actions={<LinkButton variant="secondary" href="/labo">Laboratoire</LinkButton>} />
      {sp.ok && OK[sp.ok] && <Notice tone="ok">{OK[sp.ok]}</Notice>}
      {sp.erreur && <Notice tone="danger"><span data-erreur>{sp.erreur}</span></Notice>}
      <form className="mb-6 flex flex-wrap items-end gap-2"><Input type="date" name="du" defaultValue={from} aria-label="Du" className="w-auto" /><Input type="date" name="au" defaultValue={to} aria-label="Au" className="w-auto" /><button className="h-10 rounded-[10px] border border-line-strong bg-surface px-3 text-sm font-semibold">Afficher</button></form>
      <div className="mb-6 grid gap-4 sm:grid-cols-3 xl:grid-cols-6" data-lab-indicators>
        <Stat label="Demandes" value={i.orders ?? 0} hint={`${i.validated ?? 0} validées`} />
        <Stat label="Délai médian de rendu" value={i.tat_median !== null && i.tat_median !== undefined ? `${Math.round(Number(i.tat_median))} min` : "—"} hint={`${pct(Number(i.tat_on_time ?? 0), Number(i.validated ?? 0))} dans le délai cible`} />
        <Stat label="Tubes refusés" value={pct(Number(i.rejected ?? 0), Number(i.specimens ?? 0))} hint={Object.entries(i.rejections ?? {}).map(([k, v]) => `${REJECTION[k] ?? k} ${v}`).join(" · ") || "aucun"} />
        <Stat label="Valeurs critiques transmises < 30 min" value={pct(Number(i.critical_on_time ?? 0), Number(i.critical ?? 0))} hint={`${i.critical ?? 0} valeurs · ${i.critical_pending ?? 0} en attente`} />
        <Stat label="Validation automatique" value={pct(Number(i.auto ?? 0), Number(i.validated ?? 0))} hint={`${i.delta ?? 0} écarts avec l'antérieur détectés`} />
        <Stat label="Contrôle qualité interne rejeté" value={pct(Number(i.qc_rejected ?? 0), Number(i.qc_runs ?? 0))} hint={`EEQ conformes : ${pct(Number(i.eqa_ok ?? 0), Number(i.eqa ?? 0))} · ${i.competencies_expired ?? 0} habilitation(s) expirée(s)`} />
      </div>
      {overdue.length > 0 && (
        <Card title={`Demandes en retard sur le délai cible (${overdue.length})`} className="mb-6">
          <Table head={["Demande", "Patient", "Examens", "Attente", "Cible"]}>
            {overdue.slice(0, 30).map(({ o, target, mins }) => <tr key={o.id} data-overdue><Td><Link className="text-primary" href={`/labo/${o.id}`}>{dateTimeFr(o.created_at)}</Link>{o.urgency === "urgent" && <> <Badge tone="danger">Urgent</Badge></>}</Td>
              <Td className="text-sm">{o.patient ? fullName(o.patient) : "—"}</Td><Td className="text-sm">{o.items.map((x) => x.test_name).join(", ")}</Td><Td className="text-sm font-semibold text-danger">{Math.round(mins)} min</Td><Td className="text-sm">{Math.round(target)} min</Td></tr>)}
          </Table>
        </Card>)}
      <Card title="Validation automatique par examen" className="mb-6">
        <Table head={["Examen", "Délai cible", "Validation automatique", ""]}>
          {((tests ?? []) as unknown as { id: string; name: string; tat_target_min: number; autoverify: boolean; autoverify_at: string | null; by: { full_name: string } | null }[]).map((t) => (
            <tr key={t.id} data-autoverify={t.name}><Td>{t.name}</Td><Td className="text-sm">{t.tat_target_min} min</Td>
              <Td>{t.autoverify ? <Badge tone="ok">Active{t.by ? ` (${t.by.full_name})` : ""}</Badge> : <Badge tone="neutral">Désactivée</Badge>}</Td>
              <Td><form action={toggleAutoverify.bind(null, t.id, !t.autoverify)}><Submit variant="ghost" className="h-8 px-2 py-0 text-xs">{t.autoverify ? "Désactiver" : "Activer"}</Submit></form></Td></tr>))}
        </Table>
        <p className="mt-2 text-xs text-muted">Règles appliquées : toutes les valeurs dans les limites de référence (selon l&apos;âge, le sexe et la grossesse), aucune valeur critique, aucun écart important avec le résultat précédent, aucun tube refusé, aucun examen réflexe en attente. Les autres résultats restent à valider par le biologiste.</p>
      </Card>
      <div className="grid gap-6 xl:grid-cols-2">
        <Card title="Évaluations externes de la qualité">
          <Table head={["Reçu", "Programme", "Examen", "Résultat / cible", "Conforme"]} empty="Aucune évaluation.">
            {((eqa ?? []) as unknown as { id: string; scheme: string; sample: string; received_on: string; result: string | null; target: string | null; z_score: number | null; acceptable: boolean | null; corrective_action: string | null; test: { name: string } | null }[]).map((e) => (
              <tr key={e.id} data-eqa><Td className="text-sm">{dateFr(e.received_on)}</Td><Td className="text-sm">{e.scheme} · {e.sample}</Td><Td className="text-sm">{e.test?.name ?? "—"}</Td>
                <Td className="text-sm">{e.result ?? "—"} / {e.target ?? "—"}{e.z_score !== null ? ` (z = ${e.z_score})` : ""}</Td><Td>{e.acceptable ? <Badge tone="ok">Oui</Badge> : <Badge tone="danger">Non</Badge>}{e.corrective_action && <div className="text-xs">{e.corrective_action}</div>}</Td></tr>))}
          </Table>
          <form action={saveEqa} className="mt-3 grid gap-2 sm:grid-cols-3" data-eqa-form>
            <Field label="Programme"><Input name="scheme" required placeholder="OMS, réseau national…" /></Field>
            <Field label="Échantillon"><Input name="sample" required /></Field>
            <Field label="Examen"><Select name="test_id" defaultValue=""><option value="">—</option>{(tests ?? []).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</Select></Field>
            <Field label="Résultat"><Input name="result" /></Field><Field label="Cible"><Input name="target" /></Field><Field label="z-score"><Input name="z_score" inputMode="decimal" /></Field>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="acceptable" value="1" defaultChecked /> Conforme</label>
            <Field label="Action corrective (si non conforme)" className="sm:col-span-2"><Input name="corrective_action" /></Field>
            <div className="sm:col-span-3"><Submit variant="secondary">Enregistrer</Submit></div>
          </form>
        </Card>
        <Card title="Habilitations du personnel">
          <Table head={["Personne", "Poste ou examen", "Évaluée le", "Valable jusqu'au"]} empty="Aucune habilitation.">
            {((comp ?? []) as unknown as { id: string; area: string; assessed_on: string; valid_until: string; who: { full_name: string } | null }[]).map((c) => (
              <tr key={c.id} data-competency><Td className="text-sm">{c.who?.full_name}</Td><Td className="text-sm">{c.area}</Td><Td className="text-sm">{dateFr(c.assessed_on)}</Td>
                <Td>{c.valid_until < today ? <Badge tone="danger">Expirée {dateFr(c.valid_until)}</Badge> : <span className="text-sm">{dateFr(c.valid_until)}</span>}</Td></tr>))}
          </Table>
          <form action={saveCompetency} className="mt-3 grid gap-2 sm:grid-cols-2" data-competency-form>
            <Field label="Personne"><Select name="profile_id" required defaultValue="">{[<option key="" value="">—</option>, ...(staff ?? []).map((s) => <option key={s.id} value={s.id}>{s.full_name}</option>)]}</Select></Field>
            <Field label="Poste ou examen"><Input name="area" required placeholder="Hématologie, frottis sanguin…" /></Field>
            <Field label="Évaluée le"><Input type="date" name="assessed_on" defaultValue={today} /></Field>
            <Field label="Valable jusqu'au"><Input type="date" name="valid_until" required /></Field>
            <div className="sm:col-span-2"><Submit variant="secondary">Enregistrer</Submit></div>
          </form>
        </Card>
      </div>
    </>
  );
}
