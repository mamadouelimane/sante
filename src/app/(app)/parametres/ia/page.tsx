import { Badge, Card, Field, Input, Notice, Select, Stat, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateTimeFr } from "@/lib/format";
import { getAi } from "@/lib/ai-settings";
import { KEYS, hasKey } from "@/lib/ai-gateway";
import { saveAi, saveAiExtras } from "./actions";

export const metadata = { title: "Intelligence artificielle" };
export const dynamic = "force-dynamic";
const FEATURES = [
  ["dictee", "allow_dictation", "Dictée vocale", "Observations, comptes rendus et résultats dictés au micro, en français ou en wolof. Toujours Gemini (audio)."],
  ["radio", "allow_imaging", "Lecture des radiographies", "Pré-lecture des clichés thoraciques, relue et signée par le radiologue. Toujours Gemini (image)."],
  ["recherche", "allow_search", "Recherche en langage courant", "Questions de la direction traduites en indicateurs déjà calculés par l'application."],
  ["wolof", "allow_wolof", "Assistant en wolof", "Orientation et rappels pour les patients, sans avis médical."],
] as const;
const FEATURE_LABEL: Record<string, string> = { reunion: "Procès-verbal", dictee: "Dictée", radio: "Radiographie", recherche: "Recherche", wolof: "Wolof", scribe: "Scribe", codage: "Codage", preparation: "Préparation patient", reponse: "Brouillon de réponse", rdv: "WhatsApp" };
const EXTRAS = [
  ["scribe", "allow_scribe", "Scribe d'ambiance et codage", "Écoute de la consultation (accord du patient), note structurée, codes CIM-10 et actes proposés. Rien n'est conservé ; le médecin valide tout."],
  ["preparation", "allow_prep", "Préparation de la consultation par le patient", "Les réponses du patient (français ou wolof) deviennent la liste des points à aborder pour le médecin."],
  ["reponse", "allow_reply", "Brouillons de réponse aux messages", "Un brouillon est proposé dans la messagerie ; le soignant le relit et l'envoie lui-même."],
  ["reunion", "allow_meeting", "Procès-verbaux de réunion", "À partir de l'enregistrement d'une réunion (participants informés), propose la synthèse des délibérations et des décisions ; le secrétaire de séance relit tout. Toujours Gemini (audio)."],
  ["rdv", "allow_bot", "Assistant de rendez-vous WhatsApp", "Comprend les demandes écrites librement en français ou en wolof (sans IA : menus numérotés)."],
] as const;
const STATUS: Record<string, { label: string; tone: "ok" | "danger" | "warn" }> = { ok: { label: "Réussi", tone: "ok" }, erreur: { label: "Erreur", tone: "danger" }, refuse: { label: "Refusé", tone: "warn" } };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requireRole(["admin", "direction"]);
  const sp = await searchParams;
  const supabase = await createClient();
  const s = await getAi(supabase);
  const since = new Date(); since.setHours(0, 0, 0, 0);
  const { data: calls } = await supabase.from("ai_calls").select("id, feature, provider, model, status, latency_ms, input_kind, input_bytes, error, created_at, who:profiles(full_name)").order("created_at", { ascending: false }).limit(60);
  const today = (calls ?? []).filter((c) => new Date(c.created_at) >= since && c.status !== "refuse");
  const okRate = today.length ? Math.round((today.filter((c) => c.status === "ok").length / today.length) * 100) : null;
  return (
    <div className="flex flex-col gap-6">
      {sp.ok === "enregistre" && <Notice tone="ok">Réglages enregistrés.</Notice>}
      {sp.erreur && <Notice tone="danger"><span data-erreur>{sp.erreur}</span></Notice>}
      <Notice tone="info">
        Ces fonctions envoient des données à un prestataire extérieur (Google pour Gemini, DeepSeek). Elles sont <b>désactivées par défaut</b>.
        Avant l&apos;envoi, l&apos;application retire les noms, téléphones, courriels et identifiants du texte ; le son et les images ne sont pas conservés ;
        chaque appel est inscrit au journal ci-dessous, sans son contenu. Le soignant relit et valide toujours le résultat.
      </Notice>
      <div className="grid gap-4 sm:grid-cols-4" data-ai-stats>
        <Stat label="Service de texte" value={s.provider === "desactive" ? "Désactivé" : s.provider === "gemini" ? "Gemini" : "DeepSeek"} />
        <Stat label="Appels aujourd'hui" value={`${today.length} / ${s.daily_limit}`} />
        <Stat label="Réussite aujourd'hui" value={okRate === null ? "—" : `${okRate} %`} />
        <Stat label="Clés raccordées" value={[hasKey("gemini") && "Gemini", hasKey("deepseek") && "DeepSeek"].filter(Boolean).join(", ") || "Aucune"} />
      </div>
      {(!hasKey("gemini") || !hasKey("deepseek")) && (
        <Notice tone="warn">
          Clés à déclarer dans les variables d&apos;environnement Vercel (jamais dans l&apos;application) :
          {!hasKey("gemini") && <> <code>{KEYS.gemini}</code> (obtenue sur Google AI Studio)</>}
          {!hasKey("gemini") && !hasKey("deepseek") && " et"}
          {!hasKey("deepseek") && <> <code>{KEYS.deepseek}</code> (plateforme DeepSeek)</>}. La dictée et les radiographies ont besoin de la clé Gemini.
        </Notice>
      )}
      <Card title="Réglages">
        <form action={saveAi} className="flex flex-col gap-4" data-ai-form>
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Service pour le texte" hint="Recherche et assistant wolof. La voix et les images passent toujours par Gemini.">
              <Select name="provider" defaultValue={s.provider}>
                <option value="desactive">Désactivé</option><option value="gemini">Gemini (Google)</option><option value="deepseek">DeepSeek</option>
              </Select>
            </Field>
            <Field label="Modèle Gemini"><Input name="gemini_model" defaultValue={s.gemini_model} /></Field>
            <Field label="Modèle DeepSeek"><Input name="deepseek_model" defaultValue={s.deepseek_model} /></Field>
          </div>
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-1 text-sm font-medium">Fonctions activées</legend>
            {FEATURES.map(([k, col, label, hint]) => (
              <label key={k} className="flex items-start gap-2 text-sm">
                <input type="checkbox" name={k} value="1" defaultChecked={s[col]} className="mt-1 h-4 w-4 accent-[var(--color-primary)]" />
                <span><b>{label}</b><br /><span className="text-muted">{hint}</span></span>
              </label>
            ))}
          </fieldset>
          <Field label="Plafond d'appels par jour" hint="Protège le budget : au-delà, les fonctions s'arrêtent jusqu'au lendemain."><Input type="number" name="daily_limit" min={0} max={20000} defaultValue={s.daily_limit} className="w-32" /></Field>
          {s.accepted_at ? (
            <p className="text-sm text-muted" data-accepted>Conditions de transfert acceptées le {dateTimeFr(s.accepted_at)}.</p>
          ) : (
            <label className="flex items-start gap-2 rounded-lg border border-line p-3 text-sm">
              <input type="checkbox" name="accept" value="1" className="mt-1 h-4 w-4 accent-[var(--color-primary)]" />
              <span>J&apos;accepte, au nom de l&apos;établissement, que des données pseudonymisées (texte, voix, images médicales) soient transmises au prestataire choisi pour
                être traitées, conformément à la loi sénégalaise sur les données personnelles et après information des patients. Je m&apos;assure qu&apos;un contrat couvre ce traitement.</span>
            </label>
          )}
          <div><Submit>Enregistrer</Submit></div>
        </form>
      </Card>
      <Card title="Fonctions avancées (agents)">
        <form action={saveAiExtras} className="flex flex-col gap-2" data-ai-extras>
          {EXTRAS.map(([k, col, label, hint]) => (
            <label key={k} className="flex items-start gap-2 text-sm">
              <input type="checkbox" name={k} value="1" defaultChecked={s[col]} className="mt-1 h-4 w-4 accent-[var(--color-primary)]" />
              <span><b>{label}</b><br /><span className="text-muted">{hint}</span></span>
            </label>))}
          <div><Submit variant="secondary">Enregistrer les fonctions avancées</Submit></div>
        </form>
      </Card>
      <Card title="Journal des appels">
        {(calls ?? []).length === 0 ? <p className="text-sm text-muted">Aucun appel.</p> : (
          <Table head={["Date", "Fonction", "Service", "Résultat", "Durée", "Volume", "Par"]}>
            {(calls ?? []).map((c) => (
              <tr key={c.id} data-call={c.status}>
                <Td>{dateTimeFr(c.created_at)}</Td>
                <Td>{FEATURE_LABEL[c.feature]}</Td>
                <Td>{c.provider === "gemini" ? "Gemini" : "DeepSeek"} <span className="text-xs text-muted">{c.model}</span></Td>
                <Td><Badge tone={STATUS[c.status].tone}>{STATUS[c.status].label}</Badge>{c.error && <div className="text-xs text-muted">{c.error}</div>}</Td>
                <Td>{c.latency_ms != null ? `${(c.latency_ms / 1000).toFixed(1)} s` : "—"}</Td>
                <Td>{c.input_kind}{c.input_bytes ? ` · ${Math.round(c.input_bytes / 1024)} Ko` : ""}</Td>
                <Td>{(c.who as unknown as { full_name: string } | null)?.full_name ?? "—"}</Td>
              </tr>
            ))}
          </Table>
        )}
      </Card>
    </div>
  );
}
