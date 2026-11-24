import { notFound } from "next/navigation";
import { Badge, Card, Field, Input, LinkButton, Notice, PageHeader, Select, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr } from "@/lib/format";
import { QUALITY, QUALITY_VIEW } from "@/lib/types";
import { AUDIT_STATUS, HH_ACTION, MOMENTS, PROFESSIONS, type Template } from "@/lib/audits";
import { addAuditAction, addObs, closeAudit, saveAnswers } from "../actions";

export const metadata = { title: "Audit" };
export const dynamic = "force-dynamic";
const OK: Record<string, string> = { planifie: "Audit planifié.", enregistre: "Réponses enregistrées.", observation: "Observation ajoutée.", clos: "Audit clos.", action: "Action ajoutée au plan d'actions." };
const pct = (a: number, b: number) => (b ? Math.round((1000 * a) / b) / 10 : null);
const fmt = (x: number | null) => (x === null ? "—" : `${String(x).replace(".", ",")} %`);

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  const { id } = await params;
  const sp = await searchParams;
  const staff = await requireRole(QUALITY_VIEW);
  const supabase = await createClient();
  const { data: a } = await supabase.from("audits").select("*, template:audit_templates(*), department:departments(name)").eq("id", id).maybeSingle();
  if (!a) notFound();
  const t = a.template as Template;
  const [{ data: ans }, { data: obs }, { data: acts }, { data: owners }, { data: score }] = await Promise.all([
    supabase.from("audit_answers").select("sample_no, item_key, value").eq("audit_id", id),
    supabase.from("hand_hygiene_obs").select("profession, moment, action, gloves").eq("audit_id", id),
    supabase.from("corrective_actions").select("id, title, status, due_date").eq("audit_id", id),
    supabase.from("profiles").select("id, full_name").eq("active", true).order("full_name"),
    supabase.rpc("audit_score", { p_audit: id }),
  ]);
  const edit = can(staff, QUALITY) && !["clos", "annule"].includes(a.status);
  const val = new Map((ans ?? []).map((x) => [`${x.sample_no}_${x.item_key}`, x.value]));
  const live = a.status === "clos" ? a.score : (score as number | null);
  const ok = live !== null && live >= t.target;
  const samples = Array.from({ length: a.samples }, (_, i) => i + 1);
  const itemStats = t.items.map((it) => {
    const v = samples.map((s) => val.get(`${s}_${it.key}`)).filter(Boolean);
    const yes = v.filter((x) => x === "oui").length, no = v.filter((x) => x === "non").length;
    return { ...it, yes, no, rate: pct(yes, yes + no) };
  });
  const gaps = itemStats.filter((i) => i.no > 0 && (i.critical || (i.rate ?? 100) < t.target));
  const o = obs ?? [];
  const by = <K extends string | number>(f: (x: (typeof o)[number]) => K) => {
    const m = new Map<K, { n: number; ok: number }>();
    for (const x of o) { const k = f(x); const c = m.get(k) ?? { n: 0, ok: 0 }; c.n++; if (x.action !== "aucune") c.ok++; m.set(k, c); }
    return m;
  };
  return (
    <>
      <PageHeader title={`${a.number} — ${t.title}`} subtitle={`${(a.department as { name: string } | null)?.name ?? "Établissement entier"} · ${dateFr(a.planned_for)} · objectif ${t.target} %`}
        actions={<LinkButton variant="secondary" href="/qualite/audits">Tous les audits</LinkButton>} />
      {sp.ok && OK[sp.ok] && <Notice tone="ok">{OK[sp.ok]}</Notice>}
      {sp.erreur && <Notice tone="danger"><span data-erreur>{sp.erreur}</span></Notice>}
      <div className="mb-6 flex flex-wrap items-center gap-2 text-sm">
        <Badge tone={AUDIT_STATUS[a.status].tone}>{AUDIT_STATUS[a.status].label}</Badge>
        <span className={`text-2xl font-bold ${live === null ? "text-muted" : ok ? "text-ok" : "text-danger"}`} data-score>{fmt(live)}</span>
        <span className="text-muted">{t.kind === "hygiene_mains" ? `${o.length} opportunité(s) observée(s)` : `${a.samples} ${t.sample_label.toLowerCase()}(s)`}{t.source ? ` · ${t.source}` : ""}</span>
      </div>

      {t.kind === "liste" ? (
        <Card title="Grille">
          <form action={saveAnswers.bind(null, id)} data-grille>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-sm">
                <thead><tr><th className="border-b border-line p-2 text-left">Critère</th>{samples.map((s) => <th key={s} className="border-b border-line p-2">{t.sample_label} {s}</th>)}<th className="border-b border-line p-2">Conformité</th></tr></thead>
                <tbody>
                  {itemStats.map((it) => (
                    <tr key={it.key} data-critere={it.key}>
                      <td className="border-b border-line p-2">{it.text}{it.critical && <> <Badge tone="danger">critique</Badge></>}</td>
                      {samples.map((s) => (
                        <td key={s} className="border-b border-line p-1 text-center">
                          {edit ? (
                            <select name={`a_${s}_${it.key}`} defaultValue={val.get(`${s}_${it.key}`) ?? ""} className="rounded border border-line px-1 py-1 text-xs">
                              <option value="">—</option><option value="oui">Oui</option><option value="non">Non</option><option value="na">S.O.</option>
                            </select>
                          ) : <span className={val.get(`${s}_${it.key}`) === "non" ? "font-semibold text-danger" : ""}>{({ oui: "Oui", non: "Non", na: "S.O." } as Record<string, string>)[val.get(`${s}_${it.key}`) ?? ""] ?? "—"}</span>}
                        </td>
                      ))}
                      <td className={`border-b border-line p-2 text-center font-semibold ${it.rate === null ? "text-muted" : it.rate >= t.target ? "text-ok" : "text-danger"}`}>{fmt(it.rate)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {edit && <div className="mt-3"><Submit>Enregistrer les réponses</Submit></div>}
            <p className="mt-2 text-xs text-muted">S.O. : sans objet, non compté dans le score.</p>
          </form>
        </Card>
      ) : (
        <div className="grid gap-6 lg:grid-cols-3">
          {edit && (
            <Card title="Nouvelle opportunité observée">
              <form action={addObs.bind(null, id)} className="flex flex-col gap-3" data-observation>
                <Field label="Professionnel"><Select name="profession" defaultValue="infirmier">{Object.entries(PROFESSIONS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Field>
                <Field label="Moment"><Select name="moment" defaultValue="1">{Object.entries(MOMENTS).map(([k, l]) => <option key={k} value={k}>{k}. {l}</option>)}</Select></Field>
                <Field label="Geste"><Select name="geste" defaultValue="friction">{Object.entries(HH_ACTION).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Field>
                <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="gloves" value="1" /> Gants portés</label>
                <Submit>Ajouter</Submit>
              </form>
            </Card>
          )}
          <Card title="Observance par moment" className={edit ? "lg:col-span-2" : "lg:col-span-3"}>
            <Table head={["Moment", "Opportunités", "Observance"]}>
              {[1, 2, 3, 4, 5].map((m) => { const c = by((x) => x.moment).get(m); return <tr key={m} data-moment={m}><Td>{m}. {MOMENTS[m]}</Td><Td>{c?.n ?? 0}</Td><Td>{fmt(c ? pct(c.ok, c.n) : null)}</Td></tr>; })}
            </Table>
            <div className="mt-4"><Table head={["Professionnel", "Opportunités", "Observance"]}>
              {[...by((x) => x.profession).entries()].map(([k, c]) => <tr key={k}><Td>{PROFESSIONS[k]}</Td><Td>{c.n}</Td><Td>{fmt(pct(c.ok, c.n))}</Td></tr>)}
            </Table></div>
            {o.length < 20 && <p className="mt-2 text-xs text-muted">Encore {20 - o.length} opportunité(s) au minimum avant de clore (méthode OMS).</p>}
          </Card>
        </div>
      )}

      {t.kind === "liste" && gaps.length > 0 && (
        <Card title="Écarts à traiter" className="mt-6">
          <ul className="flex flex-col gap-3" data-ecarts>
            {gaps.map((g) => (
              <li key={g.key} className="rounded-lg border border-line p-3 text-sm">
                <b>{g.text}</b> — {g.no} non conforme(s){g.critical ? " · critère critique" : ""} · conformité {fmt(g.rate)}
                {can(staff, QUALITY) && (
                  <form action={addAuditAction.bind(null, id, `Corriger : ${g.text}`)} className="mt-2 flex flex-wrap items-end gap-2">
                    <Field label="Action" className="min-w-72 flex-1"><Input name="title" defaultValue={`Corriger : ${g.text}`} /></Field>
                    <Field label="Responsable"><Select name="owner" defaultValue="">{[<option key="" value="">—</option>, ...(owners ?? []).map((p) => <option key={p.id} value={p.id}>{p.full_name}</option>)]}</Select></Field>
                    <Field label="Échéance"><Input type="date" name="due" /></Field>
                    <Submit variant="secondary" pendingText="…">Ajouter au plan d&apos;actions</Submit>
                  </form>
                )}
              </li>
            ))}
          </ul>
        </Card>
      )}
      {(acts ?? []).length > 0 && (
        <Card title="Actions issues de cet audit" className="mt-6">
          <ul className="list-disc pl-5 text-sm" data-actions>{(acts ?? []).map((x) => <li key={x.id}>{x.title}{x.due_date ? ` · échéance ${dateFr(x.due_date)}` : ""} · {x.status.replace("_", " ")}</li>)}</ul>
        </Card>
      )}
      {edit && (
        <Card title="Clore l'audit" className="mt-6">
          <form action={closeAudit.bind(null, id)} className="flex flex-wrap items-end gap-3" data-clore>
            <Field label="Conclusion" className="min-w-80 flex-1"><Input name="conclusion" placeholder="Points forts, axes d'amélioration, date du prochain audit" /></Field>
            <Submit variant="secondary">Clore et figer le score</Submit>
          </form>
        </Card>
      )}
      {a.status === "clos" && a.conclusion && <p className="mt-4 text-sm"><b>Conclusion :</b> {a.conclusion}</p>}
    </>
  );
}
