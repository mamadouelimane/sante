import Link from "next/link";
import { Badge, Button, Card, Field, Input, Notice, PageHeader, Select, Stat, Table, Td } from "@/components/ui";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateTimeFr, fcfa } from "@/lib/format";
import { ALERT_STATUS, CONTROL_RULE, REF_LINK } from "@/lib/internal-control";
import { resolveAlert, runControls, saveControlSettings } from "./actions";

export const metadata = { title: "Contrôle interne" };
type A = { id: string; rule: string; ref_table: string; ref_id: string; amount: number | null; detail: string; detected_at: string; status: string; resolution: string | null; profile_id: string | null;
  who: { full_name: string; role: string } | null; resolver: { full_name: string } | null };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "direction", "comptable"]);
  const sp = await searchParams;
  const supabase = await createClient();
  const [{ data }, { data: st }] = await Promise.all([
    supabase.from("control_alerts").select("id, rule, ref_table, ref_id, amount, detail, detected_at, status, resolution, profile_id, who:profiles!control_alerts_profile_id_fkey(full_name, role), resolver:profiles!control_alerts_resolved_by_fkey(full_name)")
      .gte("detected_at", new Date(Date.now() - 180 * 864e5).toISOString()).order("detected_at", { ascending: false }).limit(500),
    supabase.from("control_settings").select("*").maybeSingle(),
  ]);
  const all = (data ?? []) as unknown as A[];
  const open = all.filter((a) => a.status === "ouverte");
  const shown = sp.vue === "toutes" ? all : open;
  const byAgent = Object.values(all.reduce<Record<string, { name: string; role: string; n: number; open: number; confirmed: number }>>((m, a) => {
    if (!a.who) return m;
    const k = a.profile_id!; m[k] ??= { name: a.who.full_name, role: a.who.role, n: 0, open: 0, confirmed: 0 };
    m[k].n++; if (a.status === "ouverte") m[k].open++; if (a.status === "confirmee") m[k].confirmed++; return m;
  }, {})).sort((a, b) => b.n - a.n);
  const decide = can(staff, ["admin", "direction"]);
  return (
    <>
      <PageHeader title="Contrôle interne" subtitle="Remises, annulations, caisse, dépenses et écritures : les opérations sensibles sont contrôlées chaque nuit et doivent être justifiées"
        actions={<form action={runControls}><Button variant="secondary">Lancer le contrôle maintenant</Button></form>} />
      {sp.nouvelles !== undefined && <Notice tone="ok">Contrôle effectué : {sp.nouvelles} nouvelle(s) alerte(s).</Notice>}
      {sp.ok && <Notice tone="ok">Décision enregistrée.</Notice>}
      {sp.reglages && <Notice tone="ok">Seuils enregistrés.</Notice>}
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      {st && !st.enabled && <Notice tone="warn">Le contrôle automatique est désactivé.</Notice>}
      <div className="mb-6 grid gap-4 sm:grid-cols-4">
        <Stat label="Alertes à examiner" value={<span data-open={open.length}>{open.length}</span>} />
        <Stat label="Séparation des tâches" value={all.filter((a) => ["separation_encaissement", "avoir_meme_agent"].includes(a.rule)).length} hint="encaisser et annuler ou rembourser" />
        <Stat label="Écarts de caisse" value={fcfa(all.filter((a) => a.rule === "ecart_caisse").reduce((s, a) => s + Math.abs(Number(a.amount ?? 0)), 0))} hint="6 derniers mois" />
        <Stat label="Anomalies confirmées" value={all.filter((a) => a.status === "confirmee").length} />
      </div>
      <div className="mb-2 flex gap-3 text-sm"><Link href="?" className={sp.vue !== "toutes" ? "font-bold text-primary" : "text-muted"}>À examiner</Link><Link href="?vue=toutes" className={sp.vue === "toutes" ? "font-bold text-primary" : "text-muted"}>Toutes (6 mois)</Link></div>
      <Table head={["Détectée", "Contrôle", "Opération", "Agent", "Décision"]} empty="Aucune alerte à examiner.">
        {shown.map((a) => (
          <tr key={a.id} data-alert={a.rule} data-status={a.status}>
            <Td className="text-sm">{dateTimeFr(a.detected_at)}</Td>
            <Td><Badge tone={CONTROL_RULE[a.rule]?.tone}>{CONTROL_RULE[a.rule]?.label}</Badge></Td>
            <Td className="text-sm"><Link className="text-primary" href={REF_LINK[a.ref_table]?.(a.ref_id) ?? "#"}>{a.detail}</Link></Td>
            <Td className="text-sm">{a.who?.full_name ?? "—"}</Td>
            <Td className="min-w-72">
              {a.status === "ouverte" ? (decide && a.profile_id !== staff.id ? (
                <form action={resolveAlert.bind(null, a.id)} className="flex flex-col gap-1" data-resolve>
                  <Input name="resolution" placeholder="Justification ou suite donnée" required />
                  <div className="flex gap-2"><Select name="status" defaultValue="justifiee" aria-label="Décision"><option value="justifiee">Justifiée</option><option value="confirmee">Anomalie confirmée</option></Select><Button variant="secondary">Valider</Button></div>
                </form>) : <span className="text-xs text-muted">{a.profile_id === staff.id ? "Vous concerne : une autre personne doit décider" : "À examiner par la direction"}</span>)
                : <><Badge tone={ALERT_STATUS[a.status].tone}>{ALERT_STATUS[a.status].label}</Badge><div className="text-xs text-muted">{a.resolution}{a.resolver ? ` — ${a.resolver.full_name}` : ""}</div></>}
            </Td>
          </tr>))}
      </Table>
      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card title="Par agent (6 mois)">
          <Table head={["Agent", "Alertes", "À examiner", "Confirmées"]} empty="Aucune alerte.">
            {byAgent.map((g) => <tr key={g.name}><Td>{g.name} <span className="text-xs text-muted">{g.role}</span></Td><Td>{g.n}</Td><Td>{g.open}</Td><Td className={g.confirmed ? "font-semibold text-danger" : ""}>{g.confirmed}</Td></tr>)}
          </Table>
        </Card>
        {can(staff, ["admin"]) && (
          <Card title="Seuils">
            <form action={saveControlSettings} className="grid gap-3 sm:grid-cols-2">
              <label className="flex items-center gap-2 text-sm sm:col-span-2"><input type="checkbox" name="enabled" defaultChecked={st?.enabled ?? true} /> Contrôle automatique chaque nuit</label>
              <Field label="Remise importante à partir de (%)"><Input name="discount_pct" type="number" min={1} max={100} defaultValue={st?.discount_pct ?? 20} /></Field>
              <Field label="Remises répétées : nombre sur 7 jours"><Input name="discount_repeat" type="number" min={2} max={100} defaultValue={st?.discount_repeat ?? 5} /></Field>
              <Field label="Écart de caisse toléré (FCFA)"><Input name="cash_gap" type="number" min={0} defaultValue={st?.cash_gap ?? 5000} /></Field>
              <Field label="Montant important (dépense, écriture)"><Input name="big_amount" type="number" min={0} defaultValue={st?.big_amount ?? 500000} /></Field>
              <div className="sm:col-span-2"><Button variant="secondary">Enregistrer</Button></div>
            </form>
            <p className="mt-2 text-xs text-muted">Seuils à arrêter avec la direction financière et le commissaire aux comptes. Une alerte ne peut pas être traitée par la personne qu’elle concerne.</p>
          </Card>)}
      </div>
    </>
  );
}
