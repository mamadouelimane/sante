import Link from "next/link";
import { Badge, Card, Field, Input, Notice, PageHeader, Select } from "@/components/ui";
import { Submit } from "@/components/submit";
import { AutoRefresh } from "@/components/auto-refresh";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { fullName } from "@/lib/format";
import { TRIAGE } from "@/lib/labels";
import { addBox, assignBox, setFastTrack, setWaiting } from "./actions";

export const dynamic = "force-dynamic";
type Box = { id: string; name: string; zone: string };
type V = { id: string; triage: number | null; status: string; arrived_at: string; seen_at: string | null; complaint: string | null; box_id: string | null; waiting_for: string | null; waiting_since: string | null; fast_track: boolean;
  patient: { first_name: string; last_name: string; file_number: string; birth_date: string | null } | null };
const ZONE: Record<string, string> = { dechocage: "Déchocage", box: "Box", brancard: "Brancards", circuit_court: "Circuit court", observation: "Observation", autre: "Autres" };
const WAIT: Record<string, string> = { examen: "Examen", resultat: "Résultat", avis: "Avis spécialisé", lit: "Lit d'hospitalisation", transport: "Transport" };
const mins = (d: string) => Math.max(0, Math.round((Date.now() - +new Date(d)) / 60_000));
const dur = (m: number) => (m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")}`);

/**
 * Plan des urgences en temps réel : chaque box avec son patient (niveau de tri, temps de présence, motif d'attente),
 * patients sans box à installer, et circuit court pour les niveaux 4 et 5 (délai cible du tri affiché). Rafraîchi toutes les 30 s.
 */
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requireRole(["admin", "medecin", "infirmier", "accueil", "direction"]);
  const sp = await searchParams;
  const supabase = await createClient();
  const [{ data: boxes }, { data: raw }] = await Promise.all([
    supabase.from("er_boxes").select("id, name, zone").eq("active", true).order("sort").order("name"),
    supabase.from("er_visits").select("id, triage, status, arrived_at, seen_at, complaint, box_id, waiting_for, waiting_since, fast_track, patient:patients(first_name, last_name, file_number, birth_date)").neq("status", "sorti").order("arrived_at"),
  ]);
  const B = (boxes ?? []) as Box[];
  const visits = (raw ?? []) as unknown as V[];
  const inBox = new Map(visits.filter((v) => v.box_id).map((v) => [v.box_id!, v]));
  const free = B.filter((b) => !inBox.has(b.id));
  const noBox = visits.filter((v) => !v.box_id && !v.fast_track).sort((a, b) => (a.triage ?? 9) - (b.triage ?? 9) || a.arrived_at.localeCompare(b.arrived_at));
  const fast = visits.filter((v) => v.fast_track);
  const zones = [...new Set(B.map((b) => b.zone))];
  const age = (d: string | null) => (d ? Math.floor((Date.now() - +new Date(d)) / 31_557_600_000) : null);
  const who = (v: V) => <><b>{v.patient ? fullName(v.patient) : "Patient"}</b>{age(v.patient?.birth_date ?? null) !== null ? ` · ${age(v.patient!.birth_date)} ans` : ""}</>;
  const tri = (v: V) => v.triage ? <Badge tone={TRIAGE[v.triage]?.tone}>{TRIAGE[v.triage]?.label}</Badge> : <Badge>à trier</Badge>;
  const late = (v: V) => v.triage && !v.seen_at && mins(v.arrived_at) > (TRIAGE[v.triage]?.delay ?? 999);
  const boxSelect = (v: V) => (
    <form action={assignBox.bind(null, v.id)} className="flex gap-1">
      <Select name="box_id" defaultValue="" aria-label="Box" className="h-8 py-0 text-xs"><option value="">{v.box_id ? "Libérer le box" : "Box…"}</option>{free.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</Select>
      <Submit variant="secondary" className="h-8 px-2 py-0 text-xs" pendingText="…">{v.box_id ? "Changer" : "Installer"}</Submit>
    </form>);
  return (
    <>
      <AutoRefresh seconds={30} />
      <PageHeader title="Plan des urgences" subtitle={`${visits.length} patient(s) présent(s) · ${free.length}/${B.length} box libre(s) · ${noBox.length} sans box · ${fast.length} en circuit court`}
        actions={<Link className="text-sm text-primary" href="/urgences">File des urgences</Link>} />
      {sp.erreur && <Notice tone="danger"><span data-erreur>{sp.erreur}</span></Notice>}
      {noBox.length > 0 && (
        <Card title={`À installer · ${noBox.length}`}>
          <ul className="divide-y divide-line">{noBox.map((v) => (
            <li key={v.id} className="flex flex-wrap items-center gap-3 py-2" data-sans-box={v.patient?.file_number}>
              {tri(v)}<span className="text-sm">{who(v)}</span><span className="flex-1 text-sm text-ink-2">{v.complaint}</span>
              <span className={`text-sm ${late(v) ? "font-semibold text-danger" : "text-muted"}`}>arrivé il y a {dur(mins(v.arrived_at))}</span>
              {boxSelect(v)}
              {[4, 5].includes(v.triage ?? 0) && <form action={setFastTrack.bind(null, v.id, true)}><Submit variant="ghost" className="h-8 px-2 py-0 text-xs" pendingText="…">Circuit court</Submit></form>}
            </li>))}</ul>
        </Card>)}
      <div className="grid gap-4 lg:grid-cols-[2fr_1fr]">
        <div className="flex flex-col gap-4">{zones.map((z) => (
          <section key={z} aria-labelledby={`z-${z}`}>
            <h2 id={`z-${z}`} className="mb-2 text-sm font-semibold text-muted">{ZONE[z] ?? z}</h2>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{B.filter((b) => b.zone === z).map((b) => {
              const v = inBox.get(b.id);
              return (
                <article key={b.id} className={`rounded-[var(--radius-card)] border p-3 ${v ? "border-line-strong bg-surface" : "border-dashed border-line bg-bg"}`} data-box={b.name}>
                  <header className="flex items-center justify-between"><h3 className="font-semibold">{b.name}</h3>{v ? tri(v) : <Badge tone="ok">libre</Badge>}</header>
                  {v && <>
                    <p className="mt-1 text-sm"><Link href={`/urgences/${v.id}`}>{who(v)}</Link></p>
                    <p className="text-xs text-ink-2">{v.complaint}</p>
                    <p className="mt-1 text-xs">Présent depuis {dur(mins(v.arrived_at))}{v.seen_at ? "" : " · pas encore vu"}</p>
                    {v.waiting_for && <p className="mt-1" data-waiting><Badge tone="warn">attente : {WAIT[v.waiting_for]} depuis {dur(mins(v.waiting_since ?? v.arrived_at))}</Badge></p>}
                    <div className="mt-2 flex flex-wrap gap-1">
                      <form action={setWaiting.bind(null, v.id)} className="flex gap-1">
                        <Select name="waiting_for" defaultValue={v.waiting_for ?? ""} aria-label="Motif d'attente" className="h-8 py-0 text-xs"><option value="">Pas d&apos;attente</option>{Object.entries(WAIT).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select>
                        <Submit variant="ghost" className="h-8 px-2 py-0 text-xs" pendingText="…">OK</Submit>
                      </form>
                      {boxSelect(v)}
                    </div>
                  </>}
                </article>);
            })}</div>
          </section>))}
          {!B.length && <Notice tone="info">Aucun box configuré : ajoutez ceux du service ci-dessous.</Notice>}
        </div>
        <aside className="flex flex-col gap-4">
          <Card title={`Circuit court · ${fast.length}`}>
            <p className="mb-2 text-xs text-muted">Niveaux de tri 4 et 5 : prise en charge rapide et sortie, sans occuper un box.</p>
            {!fast.length ? <p className="text-sm text-muted">Aucun patient.</p> : <ul className="divide-y divide-line" data-circuit-court>{fast.map((v) => {
              const w = mins(v.arrived_at), target = TRIAGE[v.triage ?? 5]?.delay ?? 120;
              return (
                <li key={v.id} className="py-2 text-sm" data-fast={v.patient?.file_number}>
                  <div className="flex items-center gap-2">{tri(v)}<Link href={`/urgences/${v.id}`}>{who(v)}</Link></div>
                  <p className={`text-xs ${!v.seen_at && w > target ? "font-semibold text-danger" : "text-muted"}`}>Attente {dur(w)} · délai cible {target} min{v.seen_at ? " · vu" : ""}</p>
                  <form action={setFastTrack.bind(null, v.id, false)}><Submit variant="ghost" className="h-7 px-2 py-0 text-xs" pendingText="…">Retirer du circuit court</Submit></form>
                </li>);
            })}</ul>}
          </Card>
          <Card title="Ajouter un box">
            <form action={addBox} className="flex flex-col gap-2" data-add-box>
              <Field label="Nom"><Input name="name" required maxLength={40} /></Field>
              <Field label="Zone"><Select name="zone" defaultValue="box">{Object.entries(ZONE).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Field>
              <Submit variant="secondary">Ajouter</Submit>
            </form>
          </Card>
        </aside>
      </div>
    </>
  );
}
