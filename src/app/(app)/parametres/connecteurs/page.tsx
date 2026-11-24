import { Badge, Card, Field, Input, Notice, Select } from "@/components/ui";
import { Submit } from "@/components/submit";
import { createClient } from "@/lib/supabase/server";
import { dateTimeFr } from "@/lib/format";
import { CONNECTOR_LABEL, MODE_LABEL, connectorPrefix, getConnector, type ConnectorKind } from "@/lib/national";
import { describeAuth } from "@/lib/connector-auth";
import { saveConnector, testConnector } from "./actions";

export const metadata = { title: "Connecteurs nationaux" };

const CONTRACT: Record<ConnectorKind, string> = {
  csu: "POST {adresse}/eligibilite  { nin, numero_adherent, nom, prenom }  →  { statut: ouverts | fermes | inconnu, taux, fin_droits, regime, beneficiaire, reference }",
  registre_patients: "GET {adresse}/Patient?identifier=…|NIN (FHIR R4, Bundle)  ·  POST {adresse}/Patient (création)  ·  identifiant national : système https://sante.gouv.sn/fhir/NamingSystem/dpp",
  sencsu: "POST {adresse}/Claim/$submit  (Bundle FHIR R4 de ressources Claim, une par facture)  →  { reference, rejets: [{ facture, motif }] }  ·  GET {adresse}/metadata pour le test",
  etat_civil: "POST {adresse}/declarations  { type: naissance | deces, numero, code_verification, … }  →  201 { reference, statut: transmise | enregistree }  ·  400/422 { message } en cas de rejet",
  dhis2: "POST {adresse}/api/dataValueSets (dataValueSet JSON, le 5 de chaque mois pour le mois écoulé)  →  { status, importCount, conflicts }  ·  GET {adresse}/api/system/info pour le test",
};

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const sp = await searchParams;
  const supabase = await createClient();
  const kinds: ConnectorKind[] = ["csu", "registre_patients", "sencsu", "dhis2", "etat_civil"];
  const conns = await Promise.all(kinds.map((k) => getConnector(supabase, k)));
  const [{ data: tests }, { data: calls }] = await Promise.all([
    supabase.from("national_connectors").select("kind, last_test_at, last_test_ok, last_test_detail"),
    supabase.from("connector_calls").select("id, at, connector, operation, ok, ms, detail").order("at", { ascending: false }).limit(30),
  ]);
  return (
    <div className="flex flex-col gap-6">
      {sp.ok && <Notice tone="ok">Connecteur enregistré.</Notice>}
      {sp.test === "ok" && <Notice tone="ok">Test réussi : le service national répond.</Notice>}
      {sp.test === "ko" && <Notice tone="danger">Le test a échoué : voir le détail sous le connecteur.</Notice>}
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      <Notice tone="info">
        Tant que l&apos;accès aux services nationaux n&apos;est pas ouvert à l&apos;établissement, laissez les connecteurs en <b>simulation</b> : les écrans fonctionnent,
        les agents se forment, et aucune donnée ne quitte l&apos;établissement. Les identifiants fournis par l&apos;administration se déposent dans les variables
        d&apos;environnement du serveur, jamais en base : jeton fixe (<span className="font-mono">…_TOKEN</span>) ou OAuth 2.0 « client credentials »
        (<span className="font-mono">…_CLIENT_ID</span>, <span className="font-mono">…_CLIENT_SECRET</span>, <span className="font-mono">…_TOKEN_URL</span>, <span className="font-mono">…_SCOPE</span> facultatif).
      </Notice>
      {kinds.map((k, i) => {
        const c = conns[i];
        const t = (tests ?? []).find((x) => x.kind === k);
        const auth = describeAuth(connectorPrefix(k));
        return (
          <Card key={k} title={CONNECTOR_LABEL[k]}>
            <div className="mb-3 flex flex-wrap gap-2 text-sm" data-connecteur={k}>
              <Badge tone={c.mode === "api" ? "ok" : c.mode === "simulation" ? "info" : "neutral"}>{MODE_LABEL[c.mode]}</Badge>
              <Badge tone={auth.mode === "absent" ? "neutral" : "ok"}>{auth.label}</Badge>
              {t?.last_test_at && <Badge tone={t.last_test_ok ? "ok" : "danger"}>Test du {dateTimeFr(t.last_test_at)} : {t.last_test_detail}</Badge>}
            </div>
            <form action={saveConnector.bind(null, k)} className="grid gap-3 sm:grid-cols-4">
              <Field label="Mode"><Select name="mode" defaultValue={c.mode}>
                <option value="simulation">Simulation (rien ne sort)</option><option value="api">Service national (API)</option><option value="desactive">Désactivé</option>
              </Select></Field>
              <Field label="Adresse du service" className="sm:col-span-2"><Input name="endpoint" type="url" placeholder="https://…" defaultValue={c.endpoint ?? ""} /></Field>
              <Field label="Délai d'attente (s)"><Input name="timeout_s" type="number" min={1} max={30} defaultValue={c.timeout_ms / 1000} /></Field>
              <p className="font-mono text-xs text-muted sm:col-span-4">{CONTRACT[k]}</p>
              <div className="flex gap-2 sm:col-span-4"><Submit>Enregistrer</Submit></div>
            </form>
            {c.mode === "api" && <form action={testConnector.bind(null, k)} className="mt-3"><Submit variant="secondary" pendingText="Test en cours…">Tester la connexion</Submit></form>}
          </Card>
        );
      })}
      <Card title="Journal des essais de connexion">
        {(calls ?? []).length === 0 ? <p className="text-sm text-muted">Aucun essai pour l&apos;instant.</p> : (
          <ul className="flex flex-col divide-y divide-line text-sm" data-calls>
            {(calls ?? []).map((c) => <li key={c.id} className="flex flex-wrap gap-2 py-1.5" data-call={c.connector}><span className={c.ok ? "text-ok" : "text-danger"}>{c.ok ? "✔" : "✘"}</span><span className="text-muted">{dateTimeFr(c.at)}</span><b>{c.connector}</b><span>{c.operation}</span>{c.ms != null && <span className="text-muted">{c.ms} ms</span>}<span className="text-muted">{c.detail}</span></li>)}
          </ul>)}
      </Card>
    </div>
  );
}
