import { LINKS, sha256Hex, type Payload } from "@/lib/backup-format";

export type Check = { label: string; ok: boolean; detail?: string };

/** Contrôles d'une sauvegarde déchiffrée : établissement, empreinte, nombres d'enregistrements, liens entre tables. */
export async function backupChecks(p: Payload, clinic: { id: string }) {
  const out: Check[] = [];
  out.push({ label: "Établissement", ok: p.clinic?.id === clinic.id, detail: p.clinic?.id === clinic.id ? p.clinic.name : `sauvegarde d'un autre établissement : ${p.clinic?.name}` });
  const sha = await sha256Hex(JSON.stringify(p.tables));
  out.push({ label: "Empreinte d'intégrité (SHA-256)", ok: sha === p.sha256, detail: sha.slice(0, 16) + "…" });
  const bad = Object.entries(p.manifest).filter(([t, n]) => (p.tables[t]?.length ?? -1) !== n);
  out.push({ label: "Nombre d'enregistrements par table", ok: bad.length === 0, detail: bad.length ? bad.map(([t]) => t).join(", ") : `${Object.keys(p.manifest).length} tables` });
  for (const [child, col, parent] of LINKS) {
    const ids = new Set((p.tables[parent] ?? []).map((r) => r.id));
    const orphans = (p.tables[child] ?? []).filter((r) => r[col] && !ids.has(r[col])).length;
    if ((p.tables[child] ?? []).length) out.push({ label: `Liens ${child} → ${parent}`, ok: orphans === 0, detail: orphans ? `${orphans} orphelin(s)` : `${p.tables[child].length} vérifiés` });
  }
  const total = Object.values(p.manifest).reduce((s, n) => s + n, 0);
  const summary = `Sauvegarde du ${new Date(p.created_at).toLocaleString("fr-FR")} : ${total.toLocaleString("fr-FR")} enregistrements, dont ${p.manifest.patients ?? 0} patients et ${p.manifest.invoices ?? 0} factures.`;
  return { checks: out, summary, total };
}
