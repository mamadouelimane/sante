import Link from "next/link";
import { Badge, Card, Field, Input, Notice, PageHeader, Select, Stat } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, todayISO } from "@/lib/format";
import { actionDone, addSample, setResult } from "./actions";

export const dynamic = "force-dynamic";
const KIND: Record<string, string> = { eau: "Eau", air: "Air", surface: "Surface" };
const OK: Record<string, string> = { preleve: "Prélèvement enregistré.", resultat: "Résultat enregistré.", action: "Action corrective notée réalisée." };
type S = { id: string; kind: string; location: string; zone_id: string | null; sampled_on: string; result: string | null; conform: boolean | null; action: string | null; action_done_on: string | null };

/** Surveillance de l'environnement : prélèvements d'eau, d'air et de surfaces, résultats, non-conformités et actions correctives. */
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "qualite", "medecin", "infirmier", "technique", "direction"]);
  const sp = await searchParams;
  const supabase = await createClient();
  const [{ data: sa }, { data: zones }] = await Promise.all([
    supabase.from("env_samples").select("id, kind, location, zone_id, sampled_on, result, conform, action, action_done_on").order("sampled_on", { ascending: false }).limit(300),
    supabase.from("hygiene_zones").select("id, name").eq("active", true).order("name"),
  ]);
  const S = (sa ?? []) as S[];
  const pending = S.filter((s) => s.conform === null), bad = S.filter((s) => s.conform === false), openActions = bad.filter((s) => !s.action_done_on);
  const year = S.filter((s) => s.conform !== null && s.sampled_on.slice(0, 4) === todayISO().slice(0, 4));
  const edit = can(staff, ["admin", "qualite", "medecin"]), tech = can(staff, ["admin", "qualite", "medecin", "technique"]);
  const zname = (id: string | null) => (zones ?? []).find((z) => z.id === id)?.name;
  return (
    <>
      <PageHeader title="Surveillance de l'environnement" subtitle="Eau, air et surfaces : prélèvements, résultats, actions correctives" actions={<Link className="text-sm text-primary" href="/hygiene">Hygiène des locaux</Link>} />
      {sp.ok && OK[sp.ok] && <Notice tone="ok">{OK[sp.ok]}</Notice>}
      {sp.erreur && <Notice tone="danger"><span data-erreur>{sp.erreur}</span></Notice>}
      <div className="mb-4 grid gap-3 sm:grid-cols-4" data-kpi>
        <Stat label="Résultats attendus" value={pending.length} />
        <Stat label="Conformité de l'année" value={year.length ? `${Math.round((100 * year.filter((s) => s.conform).length) / year.length)} %` : "—"} />
        <Stat label="Non conformes" value={bad.length} />
        <Stat label="Actions correctives en cours" value={openActions.length} />
      </div>
      <Card title="Prélèvements">
        {!S.length ? <p className="text-sm text-muted">Aucun prélèvement.</p> : (
          <ul className="divide-y divide-line text-sm" data-prelevements>{S.map((s) => (
            <li key={s.id} className="py-2" data-prelevement={s.id}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span><b>{KIND[s.kind]}</b> · {s.location}{zname(s.zone_id) ? ` (${zname(s.zone_id)})` : ""} · prélevé le {dateFr(s.sampled_on)}{s.result ? ` · ${s.result}` : ""}</span>
                {s.conform === null ? <Badge tone="info">résultat attendu</Badge> : s.conform ? <Badge tone="ok">conforme</Badge> : s.action_done_on ? <Badge tone="warn">non conforme · action faite le {dateFr(s.action_done_on)}</Badge> : <Badge tone="danger">non conforme</Badge>}
              </div>
              {s.conform === false && s.action && <p className="text-xs">Action : {s.action}</p>}
              {edit && s.conform === null && (
                <form action={setResult.bind(null, s.id)} className="mt-1 flex flex-wrap gap-2" data-form-resultat>
                  <Input name="result" placeholder="Résultat (ex. 12 UFC/ml)" className="w-48" /><Select name="conform" defaultValue="oui" className="w-36"><option value="oui">Conforme</option><option value="non">Non conforme</option></Select>
                  <Input name="action" placeholder="Action corrective si non conforme" className="w-64" /><Submit variant="secondary" className="px-2 py-1" pendingText="…">Enregistrer</Submit>
                </form>)}
              {tech && s.conform === false && !s.action_done_on && <form action={actionDone.bind(null, s.id)} className="mt-1"><Submit variant="ghost" className="px-2 py-1" pendingText="…">Action réalisée</Submit></form>}
            </li>))}</ul>)}
      </Card>
      {edit && (
        <Card title="Nouveau prélèvement" className="mt-4 max-w-2xl">
          <form action={addSample} className="grid gap-2 sm:grid-cols-2" data-form-prelevement>
            <Select name="kind" defaultValue="eau">{Object.entries(KIND).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select>
            <Select name="zone_id" defaultValue=""><option value="">Zone (facultatif)</option>{(zones ?? []).map((z) => <option key={z.id} value={z.id}>{z.name}</option>)}</Select>
            <Input name="location" placeholder="Point de prélèvement (robinet, bouche d'air…)" required /><Field label="Date"><Input name="sampled_on" type="date" defaultValue={todayISO()} /></Field>
            <div className="sm:col-span-2"><Submit>Enregistrer</Submit></div>
          </form>
        </Card>)}
    </>
  );
}
