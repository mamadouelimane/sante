import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Registre d'intégrité : ancrage public de l'empreinte d'un bloc avec OpenTimestamps (blockchain Bitcoin).
 * Seuls 32 octets (l'empreinte du bloc) quittent l'hôpital ; aucune donnée de santé.
 * Le fichier .ots produit est une preuve standard, vérifiable sur opentimestamps.org avec le fichier .bin (l'empreinte).
 */
const OTS_MAGIC = Buffer.from("004f70656e54696d657374616d7073000050726f6f6600bf89e2e884e89294", "hex");
const DEFAULT_CALENDARS = ["https://a.pool.opentimestamps.org", "https://b.pool.opentimestamps.org", "https://a.pool.eternitywall.com"];

export function calendars() {
  return (process.env.OTS_CALENDARS ?? "").split(",").map((s) => s.trim()).filter(Boolean).length
    ? (process.env.OTS_CALENDARS as string).split(",").map((s) => s.trim()).filter(Boolean)
    : DEFAULT_CALENDARS;
}

/** Fichier de preuve OpenTimestamps détaché : en-tête, version 1, opération SHA-256, empreinte, horodatage du calendrier. */
export function otsFile(digestHex: string, calendarTimestamp: Buffer) {
  return Buffer.concat([OTS_MAGIC, Buffer.from([0x01, 0x08]), Buffer.from(digestHex, "hex"), calendarTimestamp]);
}

export async function submitToCalendars(digestHex: string): Promise<{ ok: true; calendar: string; proof: string } | { ok: false; error: string }> {
  const errors: string[] = [];
  for (const cal of calendars()) {
    try {
      const r = await fetch(`${cal.replace(/\/$/, "")}/digest`, {
        method: "POST", body: Buffer.from(digestHex, "hex"),
        headers: { Accept: "application/vnd.opentimestamps.v1", "User-Agent": "gravity-sante-registre/1" },
        signal: AbortSignal.timeout(10_000),
      });
      if (!r.ok) { errors.push(`${cal} : ${r.status}`); continue; }
      const ts = Buffer.from(await r.arrayBuffer());
      if (ts.length < 4) { errors.push(`${cal} : réponse vide`); continue; }
      return { ok: true, calendar: cal, proof: otsFile(digestHex, ts).toString("base64") };
    } catch (e) { errors.push(`${cal} : ${(e as Error).message}`); }
  }
  return { ok: false, error: errors.join(" ; ") || "aucun calendrier" };
}

/** Ancre les blocs pas encore ancrés (ou en échec) ; à appeler avec le client « service ». */
export async function anchorPending(admin: SupabaseClient, clinicId?: string, limit = 20) {
  let q = admin.from("ledger_blocks").select("id, block_hash").neq("anchor_status", "soumis").order("id").limit(limit);
  if (clinicId) q = q.eq("clinic_id", clinicId);
  const { data } = await q;
  let ok = 0, ko = 0;
  for (const b of data ?? []) {
    const r = await submitToCalendars(b.block_hash);
    await admin.rpc("record_block_anchor", { p_block: b.id, p_ok: r.ok, p_calendar: r.ok ? r.calendar : null, p_proof: r.ok ? r.proof : null, p_error: r.ok ? null : r.error });
    if (r.ok) ok++; else ko++;
  }
  return { ok, ko };
}

const h = (a: Buffer): Buffer => createHash("sha256").update(a).digest();

/** Chemin de Merkle d'une entrée dans son bloc (même construction que merkle_root en base : dernier élément dupliqué si impair). */
export function merkleProof(hashes: string[], index: number) {
  const path: { side: "gauche" | "droite"; hash: string }[] = [];
  let lvl: Buffer[] = hashes.map((x) => Buffer.from(x, "hex")), i = index;
  while (lvl.length > 1) {
    const sib = i % 2 === 0 ? lvl[i + 1] ?? lvl[i] : lvl[i - 1];
    path.push({ side: i % 2 === 0 ? "droite" : "gauche", hash: sib.toString("hex") });
    const next: Buffer[] = [];
    for (let k = 0; k < lvl.length; k += 2) next.push(h(Buffer.concat([lvl[k], lvl[k + 1] ?? lvl[k]])));
    lvl = next; i = Math.floor(i / 2);
  }
  return { root: lvl[0]?.toString("hex") ?? "", path };
}

export const OP_LABEL: Record<string, string> = { creation: "Création", modification: "Modification", inventaire: "Inventaire initial", suppression: "Suppression", rescellement: "Re-scellement" };
