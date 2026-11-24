import type { SupabaseClient } from "@supabase/supabase-js";

// Auto-évaluation au regard des exigences minimales attendues d'un dossier patient informatisé national
// (inspirées des standards minimaux publiés par le ministère de la Santé du Rwanda et des orientations sénégalaises :
// dossier patient unique partagé, loi 2008-12 sur les données personnelles, CSU, DHIS2). Les preuves sont mesurées en direct.
export type Level = "conforme" | "partiel" | "non_conforme";
export type Check = { key: string; theme: string; label: string; level: Level; evidence: string; fix?: { href: string; label: string } };

const DAY = 864e5;
const ago = (d: number) => new Date(Date.now() - d * DAY).toISOString();

export async function complianceChecks(db: SupabaseClient, clinicId: string): Promise<Check[]> {
  const cnt = async (t: string, f: (q: any) => any = (q) => q) => (await f(db.from(t).select("*", { count: "exact", head: true }).eq("clinic_id", clinicId))).count ?? 0; // eslint-disable-line @typescript-eslint/no-explicit-any
  const [{ data: clinic }, { data: roles }, { data: conns }, { data: lastBackup }, { data: lastRestore }, { data: lastDhis }] = await Promise.all([
    db.from("clinics").select("require_mfa, idle_minutes, dhis2_org_unit, facility_code, device_policy").eq("id", clinicId).single(),
    db.from("profiles").select("role").eq("clinic_id", clinicId).eq("active", true),
    db.from("national_connectors").select("kind, mode").eq("clinic_id", clinicId),
    db.from("backup_runs").select("created_at").eq("clinic_id", clinicId).eq("kind", "sauvegarde").eq("ok", true).order("created_at", { ascending: false }).limit(1).maybeSingle(),
    db.from("backup_runs").select("created_at").eq("clinic_id", clinicId).eq("kind", "test_restauration").eq("ok", true).order("created_at", { ascending: false }).limit(1).maybeSingle(),
    db.from("dhis2_submissions").select("period, status, created_at").eq("clinic_id", clinicId).in("status", ["accepte", "partiel"]).order("created_at", { ascending: false }).limit(1).maybeSingle(),
  ]);
  const [keys, views30, audit30, maps, payments, patients, withNin, linked, dpp, checks90, devices] = await Promise.all([
    cnt("api_clients", (q) => q.eq("active", true)), cnt("access_log", (q) => q.gte("at", ago(30))), cnt("audit_log", (q) => q.gte("at", ago(30))),
    cnt("dhis2_mappings"), cnt("payment_accounts", (q) => q.eq("enabled", true)), cnt("patients", (q) => q.is("deceased_at", null)),
    cnt("patients", (q) => q.not("nin", "is", null)), cnt("patients", (q) => q.not("national_id", "is", null)), cnt("dpp_submissions", (q) => q.eq("status", "accepte")),
    cnt("coverage_checks", (q) => q.gte("checked_at", ago(90))), cnt("staff_devices"),
  ]);
  const mode = (k: string) => (conns ?? []).find((c) => c.kind === k)?.mode ?? "simulation";
  const real = (k: string) => mode(k) === "api";
  const distinctRoles = new Set((roles ?? []).map((r) => r.role)).size;
  const pct = (a: number, b: number) => (b ? Math.round((100 * a) / b) : 0);
  const out: Check[] = [];
  const add = (c: Check) => out.push(c);

  add({ key: "fhir", theme: "Interopérabilité", label: "API HL7 FHIR R4 (Patient, Encounter, Observation, Claim, résumé IPS…)", level: keys > 0 ? "conforme" : "partiel",
    evidence: keys > 0 ? `${keys} clé(s) d'API active(s) délivrée(s) à des partenaires` : "API disponible, aucune clé délivrée à un partenaire", fix: keys ? undefined : { href: "/parametres/interoperabilite", label: "Délivrer une clé" } });
  add({ key: "registre", theme: "Interopérabilité", label: "Identité patient : NIN et rattachement au registre national", level: real("registre_patients") && pct(linked, patients) >= 50 ? "conforme" : pct(withNin, patients) >= 50 || linked > 0 ? "partiel" : "non_conforme",
    evidence: `${pct(withNin, patients)} % des patients avec NIN, ${pct(linked, patients)} % rattachés au registre (${modeLabel(mode("registre_patients"))})`, fix: { href: "/parametres/connecteurs", label: "Connecteur registre" } });
  add({ key: "dpp", theme: "Interopérabilité", label: "Dépôt des synthèses dans le dossier patient partagé", level: real("registre_patients") && dpp > 0 ? "conforme" : dpp > 0 ? "partiel" : "non_conforme",
    evidence: `${dpp} synthèse(s) déposée(s) (${modeLabel(mode("registre_patients"))})` });
  add({ key: "rbac", theme: "Sécurité", label: "Accès par rôle (chaque métier ne voit que ce qui le concerne)", level: distinctRoles >= 3 ? "conforme" : "partiel",
    evidence: `${(roles ?? []).length} compte(s) actif(s) répartis sur ${distinctRoles} rôle(s), règles d'accès appliquées par la base (RLS)` });
  add({ key: "mfa", theme: "Sécurité", label: "Double authentification obligatoire et déconnexion après inactivité", level: clinic?.require_mfa ? "conforme" : "partiel",
    evidence: `${clinic?.require_mfa ? "Obligatoire" : "Facultative"} ; déconnexion après ${clinic?.idle_minutes ?? 15} min`, fix: clinic?.require_mfa ? undefined : { href: "/securite?vue=politique", label: "Rendre obligatoire" } });
  add({ key: "devices", theme: "Sécurité", label: "Contrôle des appareils autorisés", level: clinic?.device_policy === "restreint" ? "conforme" : "partiel",
    evidence: `Politique ${clinic?.device_policy ?? "libre"}, ${devices} appareil(s) inventorié(s)`, fix: clinic?.device_policy === "restreint" ? undefined : { href: "/parametres/appareils", label: "Passer en mode restreint" } });
  add({ key: "access_log", theme: "Traçabilité", label: "Journal des accès aux dossiers, consultable par le patient", level: views30 > 0 ? "conforme" : "partiel",
    evidence: `${views30} consultation(s) tracée(s) sur 30 jours ; le patient voit les siennes et peut les signaler depuis son portail` });
  add({ key: "audit", theme: "Traçabilité", label: "Journal d'audit des créations, modifications et suppressions", level: audit30 > 0 ? "conforme" : "partiel", evidence: `${audit30} opération(s) journalisée(s) sur 30 jours` });
  add({ key: "dhis2", theme: "Rapports nationaux", label: "Rapport mensuel DHIS2 transmis automatiquement", level: clinic?.dhis2_org_unit && maps > 0 && lastDhis && real("dhis2") ? "conforme" : clinic?.dhis2_org_unit && maps > 0 ? "partiel" : "non_conforme",
    evidence: `${clinic?.dhis2_org_unit ? `Unité ${clinic.dhis2_org_unit}` : "Unité d'organisation non renseignée"}, ${maps} indicateur(s) associé(s), envoi ${modeLabel(mode("dhis2"))}${lastDhis ? `, dernier rapport accepté : ${lastDhis.period}` : ""}`,
    fix: { href: "/parametres/interoperabilite", label: "Réglages DHIS2" } });
  add({ key: "csu", theme: "Assurance", label: "Vérification des droits et transmission électronique des bordereaux (CSU)", level: real("csu") && real("sencsu") ? "conforme" : checks90 > 0 ? "partiel" : "non_conforme",
    evidence: `${checks90} vérification(s) de droits sur 90 jours ; éligibilité ${modeLabel(mode("csu"))}, bordereaux ${modeLabel(mode("sencsu"))}`, fix: { href: "/parametres/connecteurs", label: "Connecteurs" } });
  add({ key: "payment", theme: "Paiement", label: "Paiement numérique (Wave, Orange Money)", level: payments > 0 ? "conforme" : "non_conforme",
    evidence: `${payments} moyen(s) de paiement mobile actif(s)`, fix: payments ? undefined : { href: "/parametres/paiements", label: "Activer" } });
  const bAge = lastBackup ? (Date.now() - new Date(lastBackup.created_at).getTime()) / DAY : Infinity;
  const rAge = lastRestore ? (Date.now() - new Date(lastRestore.created_at).getTime()) / DAY : Infinity;
  add({ key: "backup", theme: "Continuité", label: "Sauvegarde récente et test de restauration", level: bAge <= 7 && rAge <= 90 ? "conforme" : bAge <= 30 ? "partiel" : "non_conforme",
    evidence: `${lastBackup ? `Dernière sauvegarde il y a ${Math.floor(bAge)} j` : "Aucune sauvegarde enregistrée"} ; ${lastRestore ? `restauration testée il y a ${Math.floor(rAge)} j` : "restauration jamais testée"}`,
    fix: { href: "/parametres/sauvegardes", label: "Sauvegardes" } });
  add({ key: "offline", theme: "Continuité", label: "Fonctionnement sans réseau (fiche de secours, soins, agents communautaires)", level: "conforme", evidence: "Application installable, données essentielles consultables hors ligne et synchronisées au retour du réseau" });
  return out;
}

function modeLabel(m: string) { return m === "api" ? "en réel" : m === "desactive" ? "désactivé" : "en simulation"; }

export function score(cs: Check[]) {
  const pts = cs.reduce((s, c) => s + (c.level === "conforme" ? 1 : c.level === "partiel" ? 0.5 : 0), 0);
  return Math.round((100 * pts) / Math.max(1, cs.length));
}
