import Link from "next/link";
import { Badge, Card, Field, Input, Notice, PageHeader, Select, Stat, Table, Td, Textarea } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, dateTimeFr, fullName, timeFr } from "@/lib/format";
import { PROGRAMS, SET_STATUS } from "@/lib/logistics";
import { addSet, finishCycle, startCycle, useSet } from "./actions";

export const metadata = { title: "Stérilisation" };
const VUES = [["boites", "Boîtes"], ["cycles", "Cycles d'autoclave"], ["bloc", "Utilisation au bloc"], ["tracabilite", "Traçabilité"]] as const;
const OK: Record<string, string> = { boite: "Boîte enregistrée.", cycle: "Cycle lancé.", libere: "Cycle libéré : boîtes stériles 30 jours.", rejete: "Cycle rejeté : boîtes à re-stériliser.", utilisee: "Boîte tracée sur le patient." };
const yn = (name: string, label: string, required = true) => (
  <Field label={label}><Select name={name} defaultValue="" required={required}><option value="">—</option><option value="1">Conforme</option><option value="0">Non conforme</option></Select></Field>
);

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const me = await requireRole(["admin", "medecin", "infirmier", "technique", "qualite", "direction"]);
  const sp = await searchParams;
  const vue = VUES.some(([k]) => k === sp.vue) ? sp.vue : "boites";
  const steril = can(me, ["admin", "infirmier", "technique", "qualite"]);
  const supabase = await createClient();
  const today = new Date().toISOString().slice(0, 10);
  const [{ data: sets }, { data: cycles }] = await Promise.all([
    supabase.from("steril_sets").select("id, code, name, service, instruments, status, sterile_until").order("code"),
    supabase.from("steril_cycles").select("id, number, autoclave, program, started_at, ended_at, status, bowie_dick, chemical, biological, physical_ok, reject_reason, items:steril_cycle_items(set:steril_sets(code))").order("started_at", { ascending: false }).limit(30),
  ]);
  const expired = (sets ?? []).filter((s) => s.status === "sterile" && s.sterile_until && s.sterile_until < today);
  type Cy = { id: string; number: number; autoclave: string; program: string; started_at: string; ended_at: string | null; status: string; bowie_dick: boolean | null; chemical: boolean | null; biological: boolean | null; physical_ok: boolean | null; reject_reason: string | null; items: { set: { code: string } }[] };
  const cy = (cycles ?? []) as unknown as Cy[];
  const bdToday = cy.filter((c) => c.program === "Bowie-Dick" && c.status === "libere" && c.started_at.slice(0, 10) === today).map((c) => c.autoclave);
  let surgeries: { id: string; procedure: string; scheduled_at: string; patient: { first_name: string; last_name: string } | null }[] = [];
  let uses: { id: string; used_at: string; set: { code: string; name: string } | null; cycle: { number: number } | null; patient: { first_name: string; last_name: string; file_number: string } | null }[] = [];
  if (vue === "bloc") {
    const { data } = await supabase.from("surgeries").select("id, procedure, scheduled_at, patient:patients(first_name, last_name)").gte("scheduled_at", `${today}T00:00:00`).lte("scheduled_at", `${today}T23:59:59`).neq("status", "annulee").order("scheduled_at");
    surgeries = (data ?? []) as unknown as typeof surgeries;
  }
  if (vue === "tracabilite" || vue === "bloc") {
    let q = supabase.from("steril_uses").select("id, used_at, set:steril_sets(code, name), cycle:steril_cycles!inner(number), patient:patients(first_name, last_name, file_number)").order("used_at", { ascending: false }).limit(100);
    if (sp.cycle) q = q.eq("cycle.number", Number(sp.cycle));
    const { data } = await q;
    uses = (data ?? []) as unknown as typeof uses;
  }

  return (
    <>
      <PageHeader title="Stérilisation" subtitle="Boîtes d'instruments, cycles d'autoclave et traçabilité jusqu'au patient opéré" />
      {sp.ok && OK[sp.ok] && <Notice tone={sp.ok === "rejete" ? "warn" : "ok"}>{OK[sp.ok]}</Notice>}
      {sp.erreur && <Notice tone="danger"><span data-erreur>{sp.erreur}</span></Notice>}
      <div className="mb-6 grid gap-4 sm:grid-cols-4">
        <Stat label="Boîtes stériles" value={(sets ?? []).filter((s) => s.status === "sterile" && (!s.sterile_until || s.sterile_until >= today)).length} />
        <Stat label="À stériliser" value={(sets ?? []).filter((s) => s.status === "sale" || s.status === "utilise").length} />
        <Stat label="Cycles en cours" value={cy.filter((c) => c.status === "en_cours").length} />
        <Stat label="Boîtes périmées" value={expired.length} hint={expired.length ? "À renvoyer en stérilisation" : undefined} />
      </div>
      <nav className="mb-6 flex flex-wrap gap-1 border-b border-line">
        {VUES.map(([k, l]) => <Link key={k} href={`/sterilisation?vue=${k}`} className={`-mb-px border-b-2 px-3 py-2 text-sm ${vue === k ? "border-primary font-semibold text-primary" : "border-transparent text-muted"}`}>{l}</Link>)}
      </nav>

      {vue === "boites" && (
        <div className="grid gap-6 lg:grid-cols-3">
          <div className="lg:col-span-2">
            <Table head={["Code", "Boîte", "Service", "État", "Stérile jusqu'au"]} empty="Aucune boîte.">
              {(sets ?? []).map((s) => {
                const late = s.status === "sterile" && s.sterile_until && s.sterile_until < today;
                return (
                  <tr key={s.id} data-boite={s.code}>
                    <Td className="font-mono font-semibold">{s.code}</Td><Td>{s.name}<div className="text-xs text-muted">{s.instruments} instruments</div></Td><Td className="text-sm">{s.service ?? "—"}</Td>
                    <Td>{late ? <Badge tone="danger">Périmée</Badge> : <Badge tone={SET_STATUS[s.status].tone}>{SET_STATUS[s.status].label}</Badge>}</Td>
                    <Td className="text-sm">{s.sterile_until ? dateFr(s.sterile_until) : "—"}</Td>
                  </tr>
                );
              })}
            </Table>
          </div>
          {steril && (
            <Card title="Nouvelle boîte">
              <form action={addSet} className="flex flex-col gap-3" data-nouvelle-boite>
                <Field label="Code (étiquette)"><Input name="code" required placeholder="BOX-CES-01" /></Field>
                <Field label="Nom"><Input name="name" required placeholder="Boîte césarienne" /></Field>
                <Field label="Service"><Input name="service" placeholder="Maternité" /></Field>
                <Field label="Nombre d'instruments"><Input name="instruments" inputMode="numeric" defaultValue="1" /></Field>
                <Submit>Enregistrer</Submit>
              </form>
            </Card>
          )}
        </div>
      )}

      {vue === "cycles" && (
        <div className="grid gap-6 lg:grid-cols-3">
          <div className="flex flex-col gap-3 lg:col-span-2">
            {cy.length === 0 && <p className="text-sm text-muted">Aucun cycle.</p>}
            {cy.map((c) => (
              <div key={c.id} className="rounded-xl border border-line bg-surface p-4" data-cycle={c.number}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <b>Cycle n° {c.number} · {c.autoclave} · {c.program}</b>
                  {c.status === "en_cours" ? <Badge tone="info">En cours depuis {timeFr(c.started_at)}</Badge> : c.status === "libere" ? <Badge tone="ok">Libéré</Badge> : <Badge tone="danger">Rejeté</Badge>}
                  {c.status !== "en_cours" && <Link className="text-xs text-primary underline" href={`/sterilisation/rappel/${c.id}`}>Traçabilité et rappel</Link>}
                </div>
                <p className="text-sm text-muted">{c.items.length ? `Boîtes : ${c.items.map((i) => i.set.code).join(", ")}` : "Test de l'autoclave"} · {dateTimeFr(c.started_at)}</p>
                {c.reject_reason && <p className="text-sm text-danger">Rejet : {c.reject_reason}</p>}
                {c.status === "en_cours" && steril && (
                  <form action={finishCycle.bind(null, c.id)} className="mt-3 grid gap-3 sm:grid-cols-4" data-terminer>
                    {yn("physical", "Paramètres physiques")}
                    {yn("chemical", "Indicateur chimique")}
                    {c.program === "Bowie-Dick" ? yn("bowie", "Test de Bowie-Dick") : yn("bio", "Indicateur biologique (si fait)", false)}
                    <Field label="Cause en cas de rejet"><Input name="reason" /></Field>
                    <div className="sm:col-span-4"><Submit>Terminer le cycle</Submit></div>
                  </form>
                )}
              </div>
            ))}
          </div>
          {steril && (
            <Card title="Lancer un cycle">
              <form action={startCycle} className="flex flex-col gap-3" data-lancer>
                <Field label="Autoclave"><Input name="autoclave" required defaultValue="Autoclave 1" /></Field>
                <Field label="Programme"><Select name="program">{PROGRAMS.map((p) => <option key={p}>{p}</option>)}</Select></Field>
                <Field label="Boîtes (scannez les codes)"><Textarea name="codes" rows={4} placeholder="Un code par ligne" /></Field>
                <Submit>Lancer</Submit>
                <p className="text-xs text-muted">Chaque jour, un test de Bowie-Dick conforme est exigé sur l&apos;autoclave avant de libérer un cycle. {bdToday.length ? `Fait aujourd'hui : ${[...new Set(bdToday)].join(", ")}.` : "Pas encore fait aujourd'hui."}</p>
              </form>
            </Card>
          )}
        </div>
      )}

      {vue === "bloc" && (
        <div className="grid gap-6 lg:grid-cols-3">
          <Card title="Ouvrir une boîte au bloc">
            <form action={useSet} className="flex flex-col gap-3" data-utiliser>
              <Field label="Intervention du jour"><Select name="surgery_id" defaultValue=""><option value="">— sans intervention liée —</option>{surgeries.map((s) => <option key={s.id} value={s.id}>{timeFr(s.scheduled_at)} · {s.procedure} · {fullName(s.patient)}</option>)}</Select></Field>
              <Field label="Code de la boîte (scan)"><Input name="code" required autoComplete="off" className="font-mono uppercase" /></Field>
              <Submit>Vérifier et tracer</Submit>
              <p className="text-xs text-muted">Une boîte non stérile ou périmée est refusée.</p>
            </form>
          </Card>
          <div className="lg:col-span-2"><UsesTable uses={uses} /></div>
        </div>
      )}

      {vue === "tracabilite" && (
        <>
          <form className="mb-4 flex items-end gap-2" action="/sterilisation">
            <input type="hidden" name="vue" value="tracabilite" />
            <Field label="Numéro de cycle (ex. rappel après indicateur biologique positif)"><Input name="cycle" inputMode="numeric" defaultValue={sp.cycle ?? ""} /></Field>
            <Submit variant="secondary">Rechercher</Submit>
          </form>
          <UsesTable uses={uses} />
        </>
      )}
    </>
  );
}

function UsesTable({ uses }: { uses: { id: string; used_at: string; set: { code: string; name: string } | null; cycle: { number: number } | null; patient: { first_name: string; last_name: string; file_number: string } | null }[] }) {
  return (
    <Table head={["Date", "Boîte", "Cycle", "Patient"]} empty="Aucune utilisation tracée.">
      {uses.map((u) => (
        <tr key={u.id} data-usage={u.set?.code}>
          <Td className="text-xs">{dateTimeFr(u.used_at)}</Td><Td><span className="font-mono">{u.set?.code}</span> <span className="text-xs text-muted">{u.set?.name}</span></Td>
          <Td>n° {u.cycle?.number ?? "—"}</Td><Td>{u.patient ? `${fullName(u.patient)} (${u.patient.file_number})` : "—"}</Td>
        </tr>
      ))}
    </Table>
  );
}
