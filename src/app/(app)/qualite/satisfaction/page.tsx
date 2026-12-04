import Link from "next/link";
import { Badge, Card, Notice, PageHeader, Stat, Table, Td } from "@/components/ui";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr } from "@/lib/format";
import { QualityNav } from "../nav";

export const metadata = { title: "Satisfaction des patients" };
const fr = (v: number | null | undefined) => (v === null || v === undefined ? "—" : String(v).replace(".", ","));

export default async function Page() {
  await requireRole(["admin", "qualite", "direction"]);
  const supabase = await createClient();
  const [{ data: st }, { data: comments }, { data: settings }] = await Promise.all([
    supabase.rpc("satisfaction_stats", { p_days: 90 }),
    supabase.from("satisfaction_surveys").select("id, answered_at, score, recommend, comment").not("answered_at", "is", null).order("answered_at", { ascending: false }).limit(60),
    supabase.from("messaging_settings").select("satisfaction_enabled, mode").maybeSingle(),
  ]);
  const s = (st ?? {}) as { envoyes?: number; reponses?: number; note?: number; attente?: number; accueil?: number; recommandent?: number; avis_recommandation?: number; insatisfaits?: number; par_medecin?: { nom: string; reponses: number; note: number }[] };
  const pct = (a = 0, b = 0) => (b ? `${Math.round((100 * a) / b)} %` : "—");
  type C = { id: string; answered_at: string; score: number; recommend: boolean | null; comment: string | null };
  return (
    <>
      <PageHeader title="Satisfaction des patients" subtitle="Questionnaire envoyé par SMS après chaque consultation · 90 derniers jours" actions={<><Link className="text-sm text-primary" href="/qualite/satisfaction/services">Papier et borne, par service</Link><Link className="text-sm text-primary" href="/qualite/satisfaction/saisie">Saisir un questionnaire</Link></>} />
      <QualityNav current="/qualite/satisfaction" full />
      {!settings?.satisfaction_enabled && <Notice tone="info">L&apos;envoi du questionnaire n&apos;est pas activé. <Link className="text-primary" href="/parametres/messages">Paramètres › Rappels SMS</Link></Notice>}
      <div className="mb-6 grid gap-4 sm:grid-cols-4" data-stats>
        <Stat label="Taux de réponse" value={pct(s.reponses, s.envoyes)} hint={`${s.reponses ?? 0} réponses sur ${s.envoyes ?? 0} questionnaires`} />
        <Stat label="Note moyenne (sur 5)" value={fr(s.note)} hint={`accueil ${fr(s.accueil)} · attente ${fr(s.attente)}`} />
        <Stat label="Recommanderaient l'établissement" value={pct(s.recommandent, s.avis_recommandation)} />
        <Stat label="Patients insatisfaits (note ≤ 2)" value={s.insatisfaits ?? 0} />
      </div>
      {(s.par_medecin ?? []).length > 0 && (
        <Card title="Par médecin" className="mb-6">
          <Table head={["Médecin", "Réponses", "Note moyenne"]}>
            {(s.par_medecin ?? []).map((m) => <tr key={m.nom}><Td>{m.nom}</Td><Td className="tabular-nums">{m.reponses}</Td><Td className="tabular-nums">{fr(m.note)}{m.reponses < 5 ? <span className="ml-2 text-xs text-muted">(trop peu de réponses pour conclure)</span> : null}</Td></tr>)}
          </Table>
        </Card>
      )}
      <Card title="Derniers avis">
        {((comments ?? []) as C[]).length === 0 ? <p className="text-sm text-muted">Aucune réponse pour l&apos;instant.</p> : (
          <ul className="flex flex-col divide-y divide-line" data-avis>
            {((comments ?? []) as C[]).map((c) => (
              <li key={c.id} className="flex gap-3 py-2 text-sm">
                <Badge tone={c.score >= 4 ? "ok" : c.score === 3 ? "warn" : "danger"}>{c.score}/5</Badge>
                <span className="flex-1">{c.comment ?? <span className="text-muted">Sans commentaire</span>}</span>
                <span className="text-xs text-muted">{dateFr(c.answered_at)}{c.recommend === false ? " · ne recommande pas" : ""}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}
