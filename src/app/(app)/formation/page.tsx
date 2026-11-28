import Link from "next/link";
import { Badge, Card, PageHeader, Table, Td } from "@/components/ui";
import { can, getStaff } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr } from "@/lib/format";
import { ROLE_LABEL } from "@/lib/labels";
import { PATHS, progress } from "@/lib/training";
import type { Role } from "@/lib/types";
import { markStep, unmarkStep } from "./actions";

export const metadata = { title: "Formation" };

export default async function Page() {
  const staff = await getStaff();
  const supabase = await createClient();
  const steps = PATHS[staff.role] ?? [];
  // étapes faites dans l'application : enregistrées automatiquement
  const { data: mine } = await supabase.rpc("training_activity", { p_team: false });
  const acts = new Set(((mine ?? []) as { action: string; table_name: string }[]).map((a) => `${a.action}|${a.table_name}`));
  const autoKeys = steps.filter((s) => s.auto && acts.has(`${s.auto[0]}|${s.auto[1]}`)).map((s) => s.key);
  if (autoKeys.length) await supabase.from("training_progress").upsert(autoKeys.map((step) => ({ step, source: "auto" })), { onConflict: "user_id,step", ignoreDuplicates: true });
  const { data: rows } = await supabase.from("training_progress").select("user_id, step, source, done_at").eq("user_id", staff.id);
  const done = new Map((rows ?? []).map((r) => [r.step, r]));
  const pr = progress(steps, new Set(done.keys()));
  const manager = can(staff, ["admin", "direction", "rh"]);

  return (
    <>
      <PageHeader title="Formation" subtitle={`Parcours de prise en main — ${ROLE_LABEL[staff.role]}`} />
      <Card title={`Mon parcours : ${pr.n} / ${pr.total} étapes`} className="mb-6">
        <div className="mb-4 h-2 w-full overflow-hidden rounded-full bg-bg" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pr.pct} aria-label="Progression de la formation">
          <div className="h-full bg-primary" style={{ width: `${pr.pct}%` }} data-progression={pr.pct} />
        </div>
        <ol className="flex flex-col gap-2">
          {steps.map((s, i) => {
            const d = done.get(s.key);
            return (
              <li key={s.key} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line px-3 py-2" data-etape={s.key} data-fait={d ? "oui" : "non"}>
                <span className="flex items-center gap-2 text-sm">
                  <span className={`flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold ${d ? "bg-ok text-white" : "bg-bg text-muted"}`}>{d ? "✓" : i + 1}</span>
                  <Link className="hover:underline" href={s.href}>{s.label}</Link>
                </span>
                <span className="flex items-center gap-2 text-xs text-muted">
                  {d ? <>{d.source === "auto" ? "fait dans l'application" : "coché"} le {dateFr(d.done_at)}
                    {d.source === "manuel" && <form action={unmarkStep.bind(null, s.key)}><button className="underline">annuler</button></form>}</>
                    : <form action={markStep.bind(null, s.key)}><button className="rounded border border-line px-2 py-0.5">Marquer comme fait</button></form>}
                </span>
              </li>
            );
          })}
        </ol>
        <p className="mt-4 text-xs text-muted">Astuce : le bouton <b>? Aide</b> en bas à droite explique chaque écran. Pour s&apos;exercer sans risque, utilisez l&apos;établissement de démonstration.</p>
      </Card>
      {manager && <Team />}
    </>
  );
}

async function Team() {
  const supabase = await createClient();
  const [{ data: staffList }, { data: acts }, { data: rows }] = await Promise.all([
    supabase.from("profiles").select("id, full_name, role, active, created_at").eq("active", true).order("full_name"),
    supabase.rpc("training_activity", { p_team: true }),
    supabase.from("training_progress").select("user_id, step"),
  ]);
  const byUser = new Map<string, Set<string>>();
  const add = (u: string, k: string) => { if (!byUser.has(u)) byUser.set(u, new Set()); byUser.get(u)!.add(k); };
  for (const r of rows ?? []) add(r.user_id, r.step);
  const a = new Map<string, Set<string>>();
  for (const x of (acts ?? []) as { user_id: string; action: string; table_name: string }[]) { if (!a.has(x.user_id)) a.set(x.user_id, new Set()); a.get(x.user_id)!.add(`${x.action}|${x.table_name}`); }
  const list = (staffList ?? []).map((p) => {
    const steps = PATHS[p.role as Role] ?? [];
    for (const s of steps) if (s.auto && a.get(p.id)?.has(`${s.auto[0]}|${s.auto[1]}`)) add(p.id, s.key);
    return { ...p, pr: progress(steps, byUser.get(p.id) ?? new Set()) };
  }).sort((x, y) => x.pr.pct - y.pr.pct);
  const avg = list.length ? Math.round(list.reduce((t, x) => t + x.pr.pct, 0) / list.length) : 0;
  return (
    <Card title={`Équipe : ${avg} % de progression moyenne`}>
      <Table head={["Agent", "Rôle", "Progression", "Compte créé le"]} empty="Aucun agent.">
        {list.map((p) => (
          <tr key={p.id} data-agent={p.full_name}>
            <Td>{p.full_name}</Td><Td>{ROLE_LABEL[p.role as Role]}</Td>
            <Td><Badge tone={p.pr.pct === 100 ? "ok" : p.pr.pct >= 50 ? "info" : "warn"}>{p.pr.n} / {p.pr.total} ({p.pr.pct} %)</Badge></Td>
            <Td className="text-xs">{dateFr(p.created_at)}</Td>
          </tr>
        ))}
      </Table>
    </Card>
  );
}
