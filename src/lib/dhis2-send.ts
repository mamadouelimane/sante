import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { dataValueSet, isWeekPeriod, weeklyDataValueSet } from "./dhis2";
import type { Connector } from "./national";
import { authMode, authorization } from "./connector-auth";

// Envoi à l'instance DHIS2 nationale (POST /api/dataValueSets) : rapport mensuel (période « AAAA-MM ») ou rapport
// hebdomadaire SIMR des maladies à déclaration obligatoire (période « AAAAWnn »).
// « simulation » : contrôle complet du jeu de valeurs sans rien envoyer. « api » : envoi réel, jeton dans
// GRAVITY_DHIS2_TOKEN (jeton personnel « d2pat_… », ou « utilisateur:motdepasse » pour l'authentification simple).
export const DHIS2_TOKEN_ENV = "GRAVITY_DHIS2_TOKEN";
export type Dhis2Result = { status: "accepte" | "partiel" | "rejete" | "erreur"; http: number | null; imported: number; updated: number; ignored: number; conflicts: { object?: string; value: string }[]; error: string | null };

export function authHeader(token: string) {
  if (token.startsWith("d2pat_")) return `ApiToken ${token}`;
  if (token.includes(":")) return `Basic ${Buffer.from(token).toString("base64")}`;
  return `Bearer ${token}`;
}

export async function sendDhis2(db: SupabaseClient, clinicId: string, month: string, trigger: "auto" | "manuel", userId: string | null) {
  const { data: row } = await db.from("national_connectors").select("kind, mode, endpoint, timeout_ms").eq("clinic_id", clinicId).eq("kind", "dhis2").maybeSingle();
  const c = (row as Connector | null) ?? { kind: "dhis2", mode: "simulation", endpoint: null, timeout_ms: 8000 };
  if (c.mode === "desactive") return { skipped: true as const, reason: "Connecteur DHIS2 désactivé" };
  const set = isWeekPeriod(month) ? await weeklyDataValueSet(db, clinicId, month) : await dataValueSet(db, clinicId, month);
  const body = JSON.stringify(set.payload);
  const sha = createHash("sha256").update(body).digest("hex");
  let r: Dhis2Result;
  if (!set.orgUnit) r = { status: "rejete", http: null, imported: 0, updated: 0, ignored: 0, conflicts: [], error: "Unité d'organisation DHIS2 (orgUnit) non renseignée" };
  else if (!set.payload.dataValues.length) r = { status: "rejete", http: null, imported: 0, updated: 0, ignored: 0, conflicts: [], error: "Aucun indicateur associé à un élément de données DHIS2" };
  else if (c.mode === "simulation") {
    r = { status: set.unmapped.length ? "partiel" : "accepte", http: null, imported: set.payload.dataValues.length, updated: 0, ignored: 0,
      conflicts: set.unmapped.map((k) => ({ object: k, value: "Indicateur sans élément de données : non transmis" })), error: null };
  } else {
    if (authMode("GRAVITY_DHIS2") === "absent") r = { status: "erreur", http: null, imported: 0, updated: 0, ignored: 0, conflicts: [], error: `Identifiants DHIS2 absents des variables d'environnement (${DHIS2_TOKEN_ENV})` };
    else if (!c.endpoint) r = { status: "erreur", http: null, imported: 0, updated: 0, ignored: 0, conflicts: [], error: "Adresse de l'instance DHIS2 non renseignée" };
    else {
      try {
        const res = await fetch(`${c.endpoint.replace(/\/$/, "")}/api/dataValueSets?importStrategy=CREATE_AND_UPDATE`, {
          method: "POST", body, signal: AbortSignal.timeout(c.timeout_ms),
          headers: { "content-type": "application/json", accept: "application/json", authorization: await authorization("GRAVITY_DHIS2", c.timeout_ms) },
        });
        const j = await res.json().catch(() => ({})) as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
        const rep = j.response ?? j;
        const ic = rep.importCount ?? {};
        const conflicts = ((rep.conflicts ?? []) as { object?: string; value: string }[]).slice(0, 50);
        const st = String(rep.status ?? j.status ?? "").toUpperCase();
        r = { http: res.status, imported: ic.imported ?? 0, updated: ic.updated ?? 0, ignored: ic.ignored ?? 0, conflicts,
          status: !res.ok && res.status !== 409 ? "erreur" : st === "ERROR" ? "rejete" : st === "WARNING" || conflicts.length || (ic.ignored ?? 0) > 0 ? "partiel" : "accepte",
          error: res.ok || res.status === 409 ? null : `HTTP ${res.status}${j.message ? ` : ${j.message}` : ""}` };
      } catch (e) {
        r = { status: "erreur", http: null, imported: 0, updated: 0, ignored: 0, conflicts: [], error: e instanceof Error ? e.message : "Service injoignable" };
      }
    }
  }
  await db.from("dhis2_submissions").insert({ clinic_id: clinicId, period: set.period, mode: c.mode, trigger, status: r.status, http: r.http, imported: r.imported,
    updated: r.updated, ignored: r.ignored, conflicts: r.conflicts, error: r.error, payload_sha: sha, sent_by: userId });
  return { skipped: false as const, period: set.period, ...r };
}

/** Tâche planifiée : rapport de la période écoulée (mois ou semaine SIMR) pour chaque établissement dont le connecteur est actif et qui ne l'a pas encore transmis. */
export async function sendAllDhis2(db: SupabaseClient, month: string) {
  const { data: conns } = await db.from("national_connectors").select("clinic_id, mode").eq("kind", "dhis2").neq("mode", "desactive");
  const period = isWeekPeriod(month) ? month : month.replace("-", "");
  const out: { clinic: string; status: string }[] = [];
  for (const c of conns ?? []) {
    const { data: done } = await db.from("dhis2_submissions").select("id").eq("clinic_id", c.clinic_id).eq("period", period).in("status", ["accepte", "partiel"]).limit(1);
    if (done?.length) { out.push({ clinic: c.clinic_id, status: "deja_transmis" }); continue; }
    const r = await sendDhis2(db, c.clinic_id, month, "auto", null);
    out.push({ clinic: c.clinic_id, status: r.skipped ? "ignore" : r.status });
  }
  return out;
}
