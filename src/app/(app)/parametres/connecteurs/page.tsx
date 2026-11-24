import { Badge, Card, Field, Input, Notice, Select } from "@/components/ui";
import { Submit } from "@/components/submit";
import { createClient } from "@/lib/supabase/server";
import { dateTimeFr } from "@/lib/format";
import { CONNECTOR_LABEL, CONNECTOR_TOKEN_ENV, MODE_LABEL, getConnector, type ConnectorKind } from "@/lib/national";
import { saveConnector, testConnector } from "./actions";

export const metadata = { title: "Connecteurs nationaux" };

const CONTRACT: Record<ConnectorKind, string> = {
  csu: "POST {adresse}/eligibilite  { nin, numero_adherent, nom, prenom }  →  { statut: ouverts | fermes | inconnu, taux, fin_droits, regime, beneficiaire, reference }",
  registre_patients: "GET {adresse}/Patient?identifier=…|NIN (FHIR R4, Bundle)  ·  POST {adresse}/Patient (création)  ·  identifiant national : système https://sante.gouv.sn/fhir/NamingSystem/dpp",
  sencsu: "POST {adresse}/Claim/$submit  (Bundle FHIR R4 de ressources Claim, une par facture)  →  { reference, rejets: [{ facture, motif }] }  ·  GET {adresse}/metadata pour le test",
  dhis2: "POST {adresse}/api/dataValueSets (dataValueSet JSON, le 5 de chaque mois pour le mois écoulé)  →  { status, importCount, conflicts }  ·  GET {adresse}/api/system/info pour le test",
};

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const sp = await searchParams;
  const supabase = await createClient();
  const kinds: ConnectorKind[] = ["csu", "registre_patients", "sencsu", "dhis2"];
  const conns = await Promise.all(kinds.map((k) => getConnector(supabase, k)));
  const { data: tests } = await supabase.from("national_connectors").select("kind, last_test_at, last_test_ok, last_test_detail");
  return (
    <div className="flex flex-col gap-6">
      {sp.ok && <Notice tone="ok">Connecteur enregistré.</Notice>}
      {sp.test === "ok" && <Notice tone="ok">Test réussi : le service national répond.</Notice>}
      {sp.test === "ko" && <Notice tone="danger">Le test a échoué : voir le détail sous le connecteur.</Notice>}
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      <Notice tone="info">
        Tant que l&apos;accès aux services nationaux n&apos;est pas ouvert à l&apos;établissement, laissez les connecteurs en <b>simulation</b> : les écrans fonctionnent,
        les agents se forment, et aucune donnée ne quitte l&apos;établissement. Le jeton d&apos;accès fourni par l&apos;administration se dépose dans les variables
        d&apos;environnement du serveur ; il n&apos;est jamais enregistré en base.
      </Notice>
      {kinds.map((k, i) => {
        const c = conns[i];
        const t = (tests ?? []).find((x) => x.kind === k);
        const token = !!process.env[CONNECTOR_TOKEN_ENV[k]];
        return (
          <Card key={k} title={CONNECTOR_LABEL[k]}>
            <div className="mb-3 flex flex-wrap gap-2 text-sm" data-connecteur={k}>
              <Badge tone={c.mode === "api" ? "ok" : c.mode === "simulation" ? "info" : "neutral"}>{MODE_LABEL[c.mode]}</Badge>
              <Badge tone={token ? "ok" : "neutral"}>Jeton {CONNECTOR_TOKEN_ENV[k]} {token ? "présent" : "absent"}</Badge>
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
    </div>
  );
}
