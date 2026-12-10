import Link from "next/link";
import { Badge, Button, Card, Field, Input, Notice, PageHeader, Select, Table, Td, Textarea, cx } from "@/components/ui";
import { PrintButton } from "@/components/print-button";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, dateTimeFr, timeFr, todayISO } from "@/lib/format";
import { CRISIS_KIND, DRILL_FORMAT, LOG_KIND, supplyIssues } from "@/lib/crisis";
import { addDrill, addLog, checkSupply, saveCard, saveSupply } from "./actions";

export const metadata = { title: "Gestion de crise" };
const VIEWS = [["", "Cellule de crise"], ["fiches", "Fiches réflexes"], ["exercices", "Exercices"], ["materiel", "Matériel de crise"]];
type L = { id: string; at: string; kind: string; entry: string; paper_reference: string | null; offline_id: string | null; created_at: string; author: { full_name: string } | null };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "direction", "medecin", "infirmier", "accueil", "qualite", "technique", "communication", "pharmacie"]);
  const sp = await searchParams;
  const vue = sp.vue ?? "";
  const pilot = can(staff, ["admin", "direction", "qualite"]);
  const supabase = await createClient();
  const today = todayISO();
  const { data: active } = await supabase.from("mci_events").select("id, code, title, declared_at, kind, location").is("ended_at", null).order("declared_at", { ascending: false }).limit(1).maybeSingle();
  const [{ data: log }, { data: cards }, { data: drills }, { data: sup }] = await Promise.all([
    active ? supabase.from("crisis_log").select("id, at, kind, entry, paper_reference, offline_id, created_at, author:profiles(full_name)").eq("event_id", active.id).order("at", { ascending: false }) : Promise.resolve({ data: [] }),
    vue === "fiches" ? supabase.from("crisis_cards").select("*").order("crisis_kind").order("sort") : Promise.resolve({ data: [] }),
    vue === "exercices" ? supabase.from("crisis_drills").select("*").order("drill_date", { ascending: false }) : Promise.resolve({ data: [] }),
    supabase.from("crisis_supplies").select("*").order("name"),
  ]);
  const supplies = (sup ?? []) as { id: string; name: string; location: string | null; quantity: number; target: number; expires_on: string | null; checked_on: string | null; check_every_days: number }[];
  const alerts = supplies.filter((s) => supplyIssues(s, today).length);
  return (
    <>
      <PageHeader title="Gestion de crise" subtitle="Cellule de crise et main courante, fiches réflexes, exercices et retours d'expérience, matériel de crise"
        actions={<><PrintButton /><Link className="text-sm text-primary print:hidden" href="/urgences/plan-blanc">Plan blanc</Link></>} />
      <div className="mb-6 flex gap-1 overflow-x-auto border-b border-line print:hidden">
        {VIEWS.map(([k, v]) => <Link key={k} href={k ? `/urgences/crise?vue=${k}` : "/urgences/crise"} className={cx("whitespace-nowrap border-b-2 px-4 py-2 text-sm font-semibold", k === vue ? "border-primary text-primary" : "border-transparent text-muted")}>{v}{k === "materiel" && alerts.length ? ` (${alerts.length})` : ""}</Link>)}
      </div>
      {sp.ok && <Notice tone="ok">Enregistré.</Notice>}
      {sp.erreur && <Notice tone="danger"><span data-erreur>{sp.erreur}</span></Notice>}

      {vue === "" && (active ? (
        <Card title={`Main courante — ${active.code} ${active.title}`}>
          <div className="mb-3 text-sm text-muted">Plan déclenché le {dateTimeFr(active.declared_at)}{active.location ? ` · ${active.location}` : ""}. Chaque information, décision et action est horodatée et ne peut plus être modifiée.</div>
          <form action={addLog} className="mb-4 flex flex-wrap items-end gap-2 print:hidden" data-form-main-courante>
            <input type="hidden" name="event_id" value={active.id} />
            <Field label="Type"><Select name="kind" defaultValue="info">{Object.entries(LOG_KIND).map(([k, [v]]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
            <div className="min-w-80 flex-1"><Field label="Entrée"><Input name="entry" required /></Field></div><Button>Consigner</Button>
          </form>
          <ul className="space-y-1 text-sm" data-main-courante>{((log ?? []) as unknown as L[]).map((l) => <li key={l.id}><span className="tabular-nums text-muted">{l.paper_reference || l.offline_id ? dateTimeFr(l.at) : timeFr(l.at)}</span> <Badge tone={LOG_KIND[l.kind][1]}>{LOG_KIND[l.kind][0]}</Badge> {l.entry} <span className="text-xs text-muted">— {l.author?.full_name ?? ""}{l.paper_reference && ` · Reprise papier ${l.paper_reference}, saisie le ${dateTimeFr(l.created_at)}`}{l.offline_id && ` · Saisie hors connexion, synchronisée le ${dateTimeFr(l.created_at)}`}</span></li>)}</ul>
        </Card>
      ) : (
        <Card><p className="text-sm" data-pas-de-crise>Aucune crise en cours. La main courante s&apos;ouvre au déclenchement du <Link className="text-primary" href="/urgences/plan-blanc">plan blanc</Link> ; elle sert aussi pendant les exercices.</p>
          {alerts.length > 0 && <p className="mt-2 text-sm">{alerts.length} matériel(s) de crise à vérifier : <Link className="text-primary" href="/urgences/crise?vue=materiel">voir</Link>.</p>}</Card>
      ))}

      {vue === "fiches" && (
        <>
          {Object.entries(CRISIS_KIND).map(([k, v]) => { const cs = ((cards ?? []) as { id: string; crisis_kind: string; role_name: string; title: string; steps: string; phone: string | null }[]).filter((c) => c.crisis_kind === k); return cs.length ? (
            <Card key={k} title={v} className="mb-4"><div className="grid gap-3 sm:grid-cols-2">{cs.map((c) => (
              <div key={c.id} className="rounded-lg border border-line p-3 text-sm break-inside-avoid" data-fiche={c.role_name}><div className="font-semibold">{c.role_name} — {c.title}</div>{c.phone && <div className="text-xs text-muted">Tél. {c.phone}</div>}
                <ol className="mt-1 list-decimal pl-5">{c.steps.split("\n").filter(Boolean).map((s, i) => <li key={i}>{s}</li>)}</ol>
                {pilot && <details className="mt-2 print:hidden"><summary className="cursor-pointer text-xs text-primary">Modifier</summary>
                  <form action={saveCard} className="mt-2 flex flex-col gap-1"><input type="hidden" name="id" value={c.id} /><input type="hidden" name="crisis_kind" value={c.crisis_kind} />
                    <Input name="role_name" defaultValue={c.role_name} /><Input name="title" defaultValue={c.title} /><Textarea name="steps" rows={5} defaultValue={c.steps} /><Input name="phone" defaultValue={c.phone ?? ""} placeholder="Téléphone" /><div><Button variant="ghost">Enregistrer</Button></div></form></details>}
              </div>))}</div></Card>) : null; })}
          {pilot && <Card title="Nouvelle fiche réflexe" className="print:hidden"><form action={saveCard} className="grid gap-2 sm:grid-cols-2" data-form-fiche>
            <Field label="Situation"><Select name="crisis_kind" defaultValue="afflux">{Object.entries(CRISIS_KIND).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
            <Field label="Fonction"><Input name="role_name" required /></Field><Field label="Titre"><Input name="title" required /></Field><Field label="Téléphone"><Input name="phone" /></Field>
            <div className="sm:col-span-2"><Field label="Conduite à tenir (une étape par ligne)"><Textarea name="steps" rows={5} required /></Field></div><div><Button>Ajouter</Button></div></form></Card>}
        </>)}

      {vue === "exercices" && (
        <>
          <Table head={["Date", "Situation", "Format", "Scénario", "Participants", "État"]} empty="Aucun exercice.">
            {((drills ?? []) as { id: string; drill_date: string; crisis_kind: string; format: string; scenario: string; participants: number | null; status: string }[]).map((d) => (
              <tr key={d.id} data-exercice={d.scenario.slice(0, 30)}><Td><Link className="text-primary" href={`/urgences/crise/exercices/${d.id}`}>{dateFr(d.drill_date)}</Link></Td><Td className="text-sm">{CRISIS_KIND[d.crisis_kind]}</Td><Td className="text-sm">{DRILL_FORMAT[d.format]}</Td><Td className="text-sm">{d.scenario}</Td><Td className="tabular-nums">{d.participants ?? ""}</Td>
                <Td><Badge tone={d.status === "realise" ? "ok" : d.status === "prevu" ? "info" : "neutral"}>{d.status === "realise" ? "Réalisé" : d.status === "prevu" ? "Prévu" : "Annulé"}</Badge></Td></tr>))}
          </Table>
          {pilot && <Card title="Programmer un exercice" className="mt-4 print:hidden"><form action={addDrill} className="grid gap-2 sm:grid-cols-4" data-form-exercice>
            <Field label="Date"><Input name="drill_date" type="date" required /></Field><Field label="Situation"><Select name="crisis_kind">{Object.entries(CRISIS_KIND).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
            <Field label="Format"><Select name="format">{Object.entries(DRILL_FORMAT).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field><Field label="Scénario"><Input name="scenario" required /></Field><div><Button>Programmer</Button></div></form></Card>}
        </>)}

      {vue === "materiel" && (
        <>
          <Table head={["Matériel", "Emplacement", "Quantité / cible", "Péremption", "Vérifié le", "État", "Vérification"]}>
            {supplies.map((s) => { const is = supplyIssues(s, today); return (
              <tr key={s.id} data-materiel={s.name}><Td>{s.name}</Td><Td className="text-sm">{s.location}</Td><Td className="tabular-nums">{s.quantity} / {s.target}</Td><Td className="text-sm">{s.expires_on ? dateFr(s.expires_on) : "—"}</Td><Td className="text-sm">{s.checked_on ? dateFr(s.checked_on) : "jamais"}</Td>
                <Td>{is.length ? is.map((x) => <Badge key={x} tone="warn">{x}</Badge>) : <Badge tone="ok">Prêt</Badge>}</Td>
                <Td><form action={checkSupply.bind(null, s.id)} className="flex gap-1 print:hidden"><input name="quantity" type="number" min={0} defaultValue={s.quantity} className="w-16 rounded border border-line px-1" aria-label="Quantité" /><input name="expires_on" type="date" defaultValue={s.expires_on ?? ""} className="rounded border border-line px-1" aria-label="Péremption" /><button className="text-xs text-primary underline">Vérifié</button></form></Td></tr>); })}
          </Table>
          {pilot && <Card title="Ajouter un matériel" className="mt-4 print:hidden"><form action={saveSupply} className="grid gap-2 sm:grid-cols-6" data-form-materiel>
            <Field label="Désignation"><Input name="name" required /></Field><Field label="Emplacement"><Input name="location" /></Field><Field label="Quantité"><Input name="quantity" type="number" min={0} defaultValue={0} /></Field>
            <Field label="Cible"><Input name="target" type="number" min={0} defaultValue={0} /></Field><Field label="Péremption"><Input name="expires_on" type="date" /></Field><Field label="Vérifier tous les (jours)"><Input name="check_every_days" type="number" min={1} defaultValue={90} /></Field><div><Button>Ajouter</Button></div></form></Card>}
        </>)}
    </>
  );
}
