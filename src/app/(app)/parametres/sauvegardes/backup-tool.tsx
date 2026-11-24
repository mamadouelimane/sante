"use client";
import { useState } from "react";
import { createBrowserSupabase } from "@/lib/supabase/client";
import { LINKS, decryptBackup, encryptBackup, sha256Hex, type Payload } from "@/lib/backup-format";
import { recordBackupRun } from "./actions";

type Check = { label: string; ok: boolean; detail?: string };
const btn = "rounded-lg px-4 py-2 text-sm font-semibold disabled:opacity-50";
const input = "w-full rounded-lg border border-line bg-white px-3 py-2 text-sm";

export function BackupTool({ clinic }: { clinic: { id: string; name: string } }) {
  const [pass, setPass] = useState(""); const [pass2, setPass2] = useState("");
  const [busy, setBusy] = useState(false); const [status, setStatus] = useState(""); const [err, setErr] = useState("");
  const [file, setFile] = useState<File | null>(null); const [tpass, setTpass] = useState("");
  const [checks, setChecks] = useState<Check[] | null>(null); const [summary, setSummary] = useState("");

  async function backup() {
    setErr(""); setChecks(null);
    if (pass.length < 12) return setErr("Phrase secrète : 12 caractères au moins.");
    if (pass !== pass2) return setErr("Les deux phrases secrètes ne sont pas identiques.");
    setBusy(true);
    try {
      const sb = createBrowserSupabase();
      const tables: Payload["tables"] = {};
      // toutes les tables de l'établissement (la liste suit automatiquement les nouveaux modules)
      const { data: list, error: le } = await sb.rpc("backup_tables");
      if (le) throw new Error(le.message);
      const all = (list ?? []) as { name: string; rows: number }[];
      for (const { name: t, rows: n } of all) {
        if (!n) { tables[t] = []; continue; }
        setStatus(`Lecture : ${t} (${all.findIndex((x) => x.name === t) + 1}/${all.length})…`);
        const rows: Record<string, unknown>[] = [];
        for (let off = 0; ; off += 2000) {
          const { data, error } = await sb.rpc("backup_table", { p_table: t, p_offset: off, p_limit: 2000 });
          if (error) throw new Error(`${t} : ${error.message}`);
          const page = (data ?? []) as Record<string, unknown>[];
          rows.push(...page);
          if (page.length < 2000) break;
        }
        tables[t] = rows;
      }
      setStatus("Chiffrement…");
      const manifest = Object.fromEntries(Object.entries(tables).map(([k, v]) => [k, v.length]));
      const created_at = new Date().toISOString();
      const sha256 = await sha256Hex(JSON.stringify(tables));
      const bytes = await encryptBackup({ format: "gravity-sante-sauvegarde/1", clinic, created_at, manifest, sha256, tables }, pass);
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([bytes as BlobPart], { type: "application/octet-stream" }));
      a.download = `gravity-sante-sauvegarde-${created_at.slice(0, 16).replace(/[:T]/g, "-")}.gsbk`;
      a.click();
      const total = Object.values(manifest).reduce((s, n) => s + n, 0);
      await recordBackupRun({ kind: "sauvegarde", ok: true, total_rows: total, manifest, sha256, size_bytes: bytes.length, backup_created_at: created_at });
      setStatus(`Sauvegarde téléchargée : ${total.toLocaleString("fr-FR")} enregistrements, ${(bytes.length / 1024).toFixed(0)} Ko. Rangez-la hors de l'établissement et testez-la.`);
      setPass(""); setPass2("");
    } catch (e) { setErr((e as Error).message); setStatus(""); }
    setBusy(false);
  }

  async function test() {
    setErr(""); setChecks(null); setSummary("");
    if (!file) return setErr("Choisissez un fichier .gsbk.");
    setBusy(true); setStatus("Déchiffrement…");
    const out: Check[] = [];
    let p: Payload | null = null;
    try {
      p = await decryptBackup(new Uint8Array(await file.arrayBuffer()), tpass);
      out.push({ label: "Déchiffrement avec la phrase secrète", ok: true });
      out.push({ label: "Établissement", ok: p.clinic?.id === clinic.id, detail: p.clinic?.id === clinic.id ? p.clinic.name : `sauvegarde d'un autre établissement : ${p.clinic?.name}` });
      const sha = await sha256Hex(JSON.stringify(p.tables));
      out.push({ label: "Empreinte d'intégrité (SHA-256)", ok: sha === p.sha256, detail: sha.slice(0, 16) + "…" });
      const bad = Object.entries(p.manifest).filter(([t, n]) => (p!.tables[t]?.length ?? -1) !== n);
      out.push({ label: "Nombre d'enregistrements par table", ok: bad.length === 0, detail: bad.length ? bad.map(([t]) => t).join(", ") : `${Object.keys(p.manifest).length} tables` });
      for (const [child, col, parent] of LINKS) {
        const ids = new Set((p.tables[parent] ?? []).map((r) => r.id));
        const orphans = (p.tables[child] ?? []).filter((r) => r[col] && !ids.has(r[col])).length;
        if ((p.tables[child] ?? []).length) out.push({ label: `Liens ${child} → ${parent}`, ok: orphans === 0, detail: orphans ? `${orphans} orphelin(s)` : `${p.tables[child].length} vérifiés` });
      }
      const total = Object.values(p.manifest).reduce((s, n) => s + n, 0);
      setSummary(`Sauvegarde du ${new Date(p.created_at).toLocaleString("fr-FR")} : ${total.toLocaleString("fr-FR")} enregistrements, dont ${p.manifest.patients ?? 0} patients et ${p.manifest.invoices ?? 0} factures.`);
    } catch (e) {
      out.push({ label: "Déchiffrement avec la phrase secrète", ok: false, detail: (e as Error).message });
    }
    const ok = out.every((c) => c.ok);
    setChecks(out); setStatus("");
    await recordBackupRun({ kind: "test_restauration", ok, total_rows: p ? Object.values(p.manifest).reduce((s, n) => s + n, 0) : 0, manifest: p?.manifest ?? {}, sha256: p?.sha256 ?? null, size_bytes: file.size, backup_created_at: p?.created_at ?? null, note: ok ? null : out.filter((c) => !c.ok).map((c) => c.label).join(" ; ") });
    setBusy(false);
  }

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <section className="rounded-xl border border-line bg-white p-5">
        <h2 className="mb-1 font-bold">1. Créer une sauvegarde chiffrée</h2>
        <p className="mb-4 text-sm text-muted">Toutes les données de l&apos;établissement, y compris les dossiers protégés, chiffrées sur cet ordinateur (AES-256) avant téléchargement. Sans la phrase secrète, le fichier est illisible : conservez-la à part, sous enveloppe scellée.</p>
        <div className="flex flex-col gap-3">
          <input className={input} type="password" placeholder="Phrase secrète (12 caractères au moins)" value={pass} onChange={(e) => setPass(e.target.value)} name="backup_pass" autoComplete="new-password" />
          <input className={input} type="password" placeholder="Confirmer la phrase secrète" value={pass2} onChange={(e) => setPass2(e.target.value)} name="backup_pass2" autoComplete="new-password" />
          <button className={`${btn} bg-primary text-white`} disabled={busy} onClick={backup} data-backup>Sauvegarder maintenant</button>
        </div>
      </section>
      <section className="rounded-xl border border-line bg-white p-5">
        <h2 className="mb-1 font-bold">2. Tester une sauvegarde</h2>
        <p className="mb-4 text-sm text-muted">Vérifie, sans rien modifier dans la base, que le fichier se déchiffre, qu&apos;il est intact et que ses données sont cohérentes. À faire chaque mois et après chaque sauvegarde importante.</p>
        <div className="flex flex-col gap-3">
          <input className={input} type="file" accept=".gsbk" name="backup_file" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
          <input className={input} type="password" placeholder="Phrase secrète de cette sauvegarde" value={tpass} onChange={(e) => setTpass(e.target.value)} name="test_pass" autoComplete="off" />
          <button className={`${btn} border border-line bg-white`} disabled={busy} onClick={test} data-test-backup>Tester la sauvegarde</button>
        </div>
      </section>
      {(status || err) && <p className={`lg:col-span-2 text-sm ${err ? "text-danger" : "text-ink"}`} data-backup-status>{err || status}</p>}
      {checks && (
        <section className="lg:col-span-2 rounded-xl border border-line bg-white p-5" data-checks={checks.every((c) => c.ok) ? "ok" : "ko"}>
          <h2 className={`mb-2 font-bold ${checks.every((c) => c.ok) ? "text-ok" : "text-danger"}`}>{checks.every((c) => c.ok) ? "Test réussi : cette sauvegarde est restaurable." : "Test en échec : cette sauvegarde n'est pas fiable."}</h2>
          {summary && <p className="mb-3 text-sm">{summary}</p>}
          <ul className="flex flex-col gap-1 text-sm">{checks.map((c, i) => <li key={i}>{c.ok ? "✔" : "✘"} {c.label}{c.detail ? <span className="text-muted"> — {c.detail}</span> : null}</li>)}</ul>
        </section>
      )}
    </div>
  );
}
