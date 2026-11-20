import Link from "next/link";
import { cookies } from "next/headers";
import { Badge, Card, Field, Input, LinkButton, Notice, PageHeader, Select, Stat, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateTimeFr } from "@/lib/format";
import { AGENT_KIND, VISIT_KIND } from "@/lib/community";
import { closeReferral, pairAgent, saveAgent } from "./actions";
import { OneTimeAgentCode } from "./one-time";

export const metadata = { title: "Agents communautaires" };
const VUES = [["agents", "Agents"], ["references", "Références attendues"], ["visites", "Visites communautaires"]] as const;
const OK: Record<string, string> = { agent: "Agent enregistré.", code: "Code d'activation créé.", reference: "Référence mise à jour." };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "medecin", "infirmier", "accueil", "direction"]);
  const sp = await searchParams;
  const vue = VUES.some(([k]) => k === sp.vue) ? sp.vue : "agents";
  const resp = can(staff, ["admin", "medecin", "infirmier"]);
  const supabase = await createClient();
  const from = new Date(Date.now() - 30 * 86_400_000).toISOString().slice(0, 10), to = new Date().toISOString().slice(0, 10);
  const [{ data: agents }, { data: paired }, { data: act }, { data: refs }, { data: visits }] = await Promise.all([
    supabase.from("community_agents").select("id, name, phone, zone, kind, active, last_sync_at").order("active", { ascending: false }).order("name"),
    supabase.rpc("agents_paired"),
    supabase.rpc("community_activity", { p_from: from, p_to: to }),
    resp ? supabase.from("community_visits").select("id, kind, person_name, age_months, classification, referral_reason, referral_status, visit_at, agent:community_agents(name, zone)").eq("referred", true).order("visit_at", { ascending: false }).limit(100) : Promise.resolve({ data: [] }),
    resp ? supabase.from("community_visits").select("id, kind, person_name, classification, treatment, referred, visit_at, agent:community_agents(name)").order("visit_at", { ascending: false }).limit(100) : Promise.resolve({ data: [] }),
  ]);
  const pairedIds = new Set(((paired ?? []) as { id: string }[]).map((p) => p.id));
  const s = (act ?? {}) as Record<string, number>;
  const jar = await cookies();
  let flash: { code: string; name: string } | null = null;
  try { const c = jar.get("gs_code_asc")?.value; if (c) flash = JSON.parse(c); } catch { /* ignoré */ }
  type R = { id: string; kind: string; person_name: string | null; age_months: number | null; classification: string | null; referral_reason: string | null; referral_status: string; visit_at: string; agent: { name: string; zone: string } | null };
  const waiting = ((refs ?? []) as unknown as R[]).filter((r) => r.referral_status === "attendue");

  return (
    <>
      <PageHeader title="Agents de santé communautaires" subtitle="ASC, relais et bajenu gox : appairage des téléphones, références, activité (30 jours)"
        actions={<><LinkButton variant="secondary" href="/suivi-communautaire/visites">Visites à domicile</LinkButton><LinkButton variant="secondary" href="/asc">Application de l&apos;agent</LinkButton></>} />
      {sp.ok && OK[sp.ok] && <Notice tone="ok">{OK[sp.ok]}</Notice>}
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      {flash && <OneTimeAgentCode value={flash.code} name={flash.name} />}
      <div className="mb-6 grid gap-4 sm:grid-cols-4" data-activite>
        <Stat label="Agents actifs" value={s.agents_actifs ?? 0} />
        <Stat label="Visites (30 j)" value={s.visites ?? 0} hint={`${s.enfants_malades ?? 0} enfants malades · ${s.tdr_positifs ?? 0} TDR positifs`} />
        <Stat label="Ménages recensés (30 j)" value={s.menages ?? 0} />
        <Stat label="Références" value={s.references ?? 0} hint={`${s.references_arrivees ?? 0} arrivées au centre · ${waiting.length} attendue(s)`} />
      </div>
      <nav className="mb-6 flex flex-wrap gap-1 border-b border-line">
        {VUES.map(([k, l]) => <Link key={k} href={`/suivi-communautaire/agents?vue=${k}`} className={`-mb-px border-b-2 px-3 py-2 text-sm ${vue === k ? "border-primary font-semibold text-primary" : "border-transparent text-muted"}`}>{l}{k === "references" && waiting.length ? ` (${waiting.length})` : ""}</Link>)}
      </nav>

      {vue === "agents" && (
        <div className="grid gap-6 lg:grid-cols-3">
          <div className="lg:col-span-2">
            <Table head={["Agent", "Zone", "Téléphone de l'agent", "Dernière synchronisation", ""]} empty="Aucun agent.">
              {(agents ?? []).map((a) => (
                <tr key={a.id} data-agent={a.name}>
                  <Td><b>{a.name}</b><div className="text-xs text-muted">{AGENT_KIND[a.kind]}{a.phone ? ` · ${a.phone}` : ""}</div></Td>
                  <Td>{a.zone}</Td>
                  <Td>{!a.active ? <Badge>Désactivé</Badge> : pairedIds.has(a.id) ? <Badge tone="ok">Appairé</Badge> : <Badge tone="warn">Non appairé</Badge>}</Td>
                  <Td className="text-xs">{a.last_sync_at ? dateTimeFr(a.last_sync_at) : "—"}</Td>
                  <Td>{resp && a.active && (
                    <div className="flex flex-col gap-1">
                      <form action={pairAgent.bind(null, a.id, a.name)}><button className="text-sm font-semibold text-primary">{pairedIds.has(a.id) ? "Nouveau code" : "Créer le code"}</button></form>
                      <form action={saveAgent}><input type="hidden" name="id" value={a.id} /><input type="hidden" name="name" value={a.name} /><input type="hidden" name="zone" value={a.zone} /><input type="hidden" name="phone" value={a.phone ?? ""} /><input type="hidden" name="kind" value={a.kind} /><input type="hidden" name="active" value="0" /><button className="text-xs text-danger">Désactiver</button></form>
                    </div>
                  )}</Td>
                </tr>
              ))}
            </Table>
          </div>
          {resp && (
            <Card title="Nouvel agent">
              <form action={saveAgent} className="flex flex-col gap-3" data-nouvel-agent>
                <Field label="Nom"><Input name="name" required /></Field>
                <Field label="Zone (village, quartier)"><Input name="zone" required /></Field>
                <Field label="Téléphone"><Input name="phone" inputMode="tel" /></Field>
                <Field label="Fonction"><Select name="kind">{Object.entries(AGENT_KIND).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Field>
                <Submit>Enregistrer</Submit>
              </form>
            </Card>
          )}
        </div>
      )}

      {vue === "references" && (
        <Table head={["Date", "Personne", "Motif de la référence", "Agent", "Statut", ""]} empty="Aucune référence communautaire.">
          {((refs ?? []) as unknown as R[]).map((r) => (
            <tr key={r.id} data-reference={r.person_name ?? ""} className={r.referral_status === "attendue" ? "bg-warn-soft/40" : ""}>
              <Td className="text-xs">{dateTimeFr(r.visit_at)}</Td>
              <Td><b>{r.person_name ?? "—"}</b><div className="text-xs text-muted">{VISIT_KIND[r.kind]}{r.age_months !== null && r.kind === "enfant_malade" ? ` · ${r.age_months} mois` : ""}</div></Td>
              <Td className="text-sm">{r.referral_reason}</Td>
              <Td className="text-xs">{r.agent?.name}<div className="text-muted">{r.agent?.zone}</div></Td>
              <Td>{r.referral_status === "attendue" ? <Badge tone="warn">Attendue</Badge> : r.referral_status === "arrivee" ? <Badge tone="ok">Arrivée</Badge> : <Badge tone="danger">Non venue</Badge>}</Td>
              <Td>{r.referral_status === "attendue" && (
                <div className="flex gap-2">
                  <form action={closeReferral.bind(null, r.id, "arrivee")}><button className="text-sm font-semibold text-primary">Arrivée</button></form>
                  <form action={closeReferral.bind(null, r.id, "non_venue")}><button className="text-sm text-danger">Non venue</button></form>
                </div>
              )}</Td>
            </tr>
          ))}
        </Table>
      )}

      {vue === "visites" && (
        <Table head={["Date", "Type", "Personne", "Conclusion de l'agent", "Agent"]} empty="Aucune visite synchronisée.">
          {((visits ?? []) as unknown as { id: string; kind: string; person_name: string | null; classification: string | null; treatment: string | null; referred: boolean; visit_at: string; agent: { name: string } | null }[]).map((v) => (
            <tr key={v.id} data-visite-asc={v.person_name ?? ""}>
              <Td className="text-xs">{dateTimeFr(v.visit_at)}</Td><Td className="text-xs">{VISIT_KIND[v.kind]}</Td><Td>{v.person_name ?? "—"}</Td>
              <Td className="text-sm">{v.referred && <Badge tone="danger">Référé</Badge>} {v.classification}{v.treatment ? <div className="text-xs text-muted">{v.treatment}</div> : null}</Td>
              <Td className="text-xs">{v.agent?.name}</Td>
            </tr>
          ))}
        </Table>
      )}
    </>
  );
}
