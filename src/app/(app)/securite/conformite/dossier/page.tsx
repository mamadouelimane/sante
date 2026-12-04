import { PrintButton } from "@/components/print-button";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, dateTimeFr } from "@/lib/format";

export const dynamic = "force-dynamic";
type Pa = { code: string; name: string; purpose: string | null; legal_basis: string | null; data_subjects: string | null; data_categories: string | null; sensitive: boolean | null;
  recipients: string | null; retention: string | null; transfers: string | null; security_measures: string | null; cdp_formality: string | null; cdp_status: string | null; cdp_reference: string | null; updated_at: string };

/**
 * Dossier de conformité à remettre à la Commission de protection des données personnelles (CDP) : établissement, registre des
 * traitements complet (finalité, base légale, données, destinataires, durée de conservation, sécurité, formalité), demandes des
 * personnes et violations des 12 derniers mois, état du registre d'intégrité. Imprimable ; contenu à faire valider par un juriste.
 */
export default async function Page() {
  const staff = await requireRole(["admin", "direction", "qualite"]);
  const supabase = await createClient();
  const since = new Date(Date.now() - 365 * 86_400_000).toISOString();
  const [{ data: clinic }, { data: pa }, { data: rr }, { data: br }, { data: ver }] = await Promise.all([
    supabase.from("clinics").select("name, address, phone, email, facility_code, require_mfa, mfa_roles, idle_minutes").eq("id", staff.clinic_id).single(),
    supabase.from("processing_activities").select("*").order("code"),
    supabase.from("rights_requests").select("kind, status, received_at, responded_at").gte("received_at", since),
    supabase.from("data_breaches").select("detected_at, severity, cdp_notified_at, closed_at").gte("detected_at", since),
    supabase.from("ledger_verifications").select("at, ok, records_checked").order("at", { ascending: false }).limit(1).maybeSingle(),
  ]);
  const P = (pa ?? []) as Pa[];
  const cell = "border border-line p-1.5 align-top text-xs";
  return (
    <article className="mx-auto max-w-5xl bg-surface p-6 print:p-0" data-dossier-cdp>
      <div className="mb-4 flex items-start justify-between print:hidden"><p className="text-sm text-muted">Document généré par Gravity Santé à partir des données de l&apos;établissement. À relire et à faire valider par un juriste avant tout envoi.</p><PrintButton label="Imprimer ou enregistrer en PDF" /></div>
      <h1 className="text-2xl font-bold">Dossier de conformité — protection des données personnelles</h1>
      <p className="text-sm">{clinic?.name}{clinic?.facility_code ? ` · code établissement ${clinic.facility_code}` : ""} · {clinic?.address} · {clinic?.phone} · {clinic?.email}</p>
      <p className="text-sm text-muted">Édité le {dateTimeFr(new Date().toISOString())} par {staff.full_name}</p>

      <h2 className="mt-6 text-lg font-semibold">1. Registre des traitements ({P.length})</h2>
      {!P.length ? <p className="text-sm text-danger">Aucun traitement recensé : créez le registre depuis la page Protection des données personnelles.</p> : (
        <table className="mt-2 w-full border-collapse" data-no-stack data-registre-traitements>
          <thead><tr className="text-left text-xs">{["Traitement", "Finalité et base légale", "Personnes et données", "Destinataires et transferts", "Conservation", "Sécurité", "Formalité CDP"].map((h) => <th key={h} className={cell}>{h}</th>)}</tr></thead>
          <tbody>{P.map((p) => (
            <tr key={p.code}><td className={cell}><b>{p.code}</b> {p.name}</td><td className={cell}>{p.purpose}<br /><i>{p.legal_basis}</i></td>
              <td className={cell}>{p.data_subjects}<br />{p.data_categories}{p.sensitive ? <><br /><b>Données sensibles (santé)</b></> : null}</td>
              <td className={cell}>{p.recipients}{p.transfers ? <><br />Transferts : {p.transfers}</> : null}</td><td className={cell}>{p.retention ?? <span className="text-danger">à préciser</span>}</td>
              <td className={cell}>{p.security_measures}</td><td className={cell}>{p.cdp_formality} · {p.cdp_status ?? "à faire"}{p.cdp_reference ? ` · réf. ${p.cdp_reference}` : ""}</td></tr>))}</tbody>
        </table>)}

      <h2 className="mt-6 text-lg font-semibold">2. Mesures de sécurité techniques</h2>
      <ul className="list-disc pl-5 text-sm">
        <li>Double authentification : {clinic?.require_mfa ? "obligatoire pour tous les comptes" : (clinic?.mfa_roles ?? []).length ? `obligatoire pour les rôles ${(clinic?.mfa_roles ?? []).join(", ")}` : "facultative"} ; déconnexion après {clinic?.idle_minutes ?? 15} minutes d&apos;inactivité.</li>
        <li>Droits d&apos;accès par rôle et par établissement, contrôlés par la base de données ; consultations des dossiers tracées.</li>
        <li>Registre d&apos;intégrité des documents médicaux (chaîne d&apos;empreintes) : {ver ? `dernière vérification le ${dateTimeFr(ver.at)}, ${ver.ok ? "intacte" : "anomalie signalée"}, ${ver.records_checked} documents vérifiés` : "jamais vérifié"}.</li>
        <li>Chiffrement des échanges (HTTPS) ; secrets des connecteurs chiffrés.</li>
      </ul>

      <h2 className="mt-6 text-lg font-semibold">3. Demandes des personnes (12 derniers mois)</h2>
      <p className="text-sm">{(rr ?? []).length} demande(s) reçue(s), {(rr ?? []).filter((r) => r.responded_at).length} traitée(s).</p>

      <h2 className="mt-6 text-lg font-semibold">4. Violations de données (12 derniers mois)</h2>
      {!(br ?? []).length ? <p className="text-sm">Aucune violation enregistrée.</p> : (
        <ul className="list-disc pl-5 text-sm">{(br ?? []).map((b, i) => <li key={i}>Détectée le {dateFr(b.detected_at)} · gravité {b.severity ?? "—"} · {b.cdp_notified_at ? `notifiée à la CDP le ${dateFr(b.cdp_notified_at)}` : "non notifiée à la CDP"} · {b.closed_at ? "close" : "en cours"}</li>)}</ul>)}
    </article>
  );
}
