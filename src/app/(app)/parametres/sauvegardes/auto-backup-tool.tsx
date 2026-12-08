"use client";
import { useState } from "react";
import { generateBackupKeys, decryptArchive } from "@/lib/backup-keys";
import { backupChecks, type Check } from "@/lib/backup-checks";
import { archiveData, backupNow, saveBackupKey } from "./auto-actions";

type A = { id: string; created_at: string; size_bytes: number; total_rows: number; storage: string; key_fingerprint: string };
const btn = "rounded-lg px-4 py-2 text-sm font-semibold disabled:opacity-50";
const input = "w-full rounded-lg border border-line bg-white px-3 py-2 text-sm";

export function AutoBackupTool({ clinic, fingerprint, keySetAt, archives }: { clinic: { id: string; name: string }; fingerprint: string | null; keySetAt: string | null; archives: A[] }) {
  const [p1, setP1] = useState(""); const [p2, setP2] = useState("");
  const [busy, setBusy] = useState(false); const [msg, setMsg] = useState(""); const [err, setErr] = useState("");
  const [keyFile, setKeyFile] = useState<string | null>(null); const [kp, setKp] = useState(""); const [sel, setSel] = useState(archives[0]?.id ?? "");
  const [checks, setChecks] = useState<Check[] | null>(null); const [summary, setSummary] = useState("");

  async function createKey() {
    setErr(""); setMsg("");
    if (p1.length < 12) return setErr("Phrase secrète : 12 caractères au moins.");
    if (p1 !== p2) return setErr("Les deux phrases secrètes ne sont pas identiques.");
    if (fingerprint && !confirm("Une clé existe déjà. Les archives déjà faites resteront lisibles uniquement avec l'ancienne clé. Continuer ?")) return;
    setBusy(true); setMsg("Génération de la clé (4096 bits), quelques secondes…");
    try {
      const k = await generateBackupKeys(p1, clinic);
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([k.file], { type: "application/json" }));
      a.download = `cle-sauvegarde-${k.fingerprint.slice(0, 8)}.gskey`; a.click();
      const r = await saveBackupKey(k.pub as Record<string, string>, k.fingerprint);
      if (!r.ok) throw new Error(r.error);
      setMsg(`Clé créée (empreinte ${k.fingerprint.slice(0, 16)}…). Le fichier de clé vient d'être téléchargé : rangez-le hors de l'établissement avec la phrase secrète, sous pli scellé. Les sauvegardes automatiques commencent cette nuit.`);
      setP1(""); setP2("");
    } catch (e) { setErr((e as Error).message); setMsg(""); }
    setBusy(false);
  }

  async function now() {
    setErr(""); setBusy(true); setMsg("Sauvegarde en cours…");
    const r = await backupNow();
    setBusy(false);
    if (r.ok) setMsg(`Sauvegarde automatique faite : ${r.enregistrements?.toLocaleString("fr-FR")} enregistrements, ${Math.round((r.taille ?? 0) / 1024)} Ko, chiffrée avec votre clé.`);
    if (r.ok && r.storage === "base") setErr("Archive chiffrée conservée dans la base. La copie séparée est indisponible.");
    else { setMsg(""); setErr(`Échec : ${r.raison}`); }
  }

  async function test() {
    setErr(""); setChecks(null); setSummary("");
    if (!keyFile || !sel) return setErr("Choisissez une archive et votre fichier de clé.");
    setBusy(true); setMsg("Récupération et déchiffrement sur ce poste…");
    try {
      const r = await archiveData(sel);
      if ("error" in r && r.error) throw new Error(r.error);
      const bytes = Uint8Array.from(atob((r as { data: string }).data), (c) => c.charCodeAt(0));
      const p = await decryptArchive(bytes, keyFile, kp);
      const res = await backupChecks(p, clinic);
      setChecks([{ label: "Déchiffrement avec la clé de l'établissement", ok: true }, ...res.checks]); setSummary(res.summary);
    } catch (e) { setChecks([{ label: "Déchiffrement avec la clé de l'établissement", ok: false, detail: (e as Error).message }]); }
    setMsg(""); setBusy(false);
  }

  async function download() {
    if (!sel) return;
    setBusy(true);
    const r = await archiveData(sel);
    setBusy(false);
    if ("error" in r && r.error) return setErr(r.error);
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([Uint8Array.from(atob((r as { data: string }).data), (c) => c.charCodeAt(0))], { type: "application/octet-stream" }));
    a.download = `gravity-sante-auto-${archives.find((x) => x.id === sel)?.created_at.slice(0, 10)}.gsbk2`; a.click();
  }

  return (
    <section className="rounded-xl border border-line bg-white p-5" data-auto-backup>
      <h2 className="mb-1 font-bold">Sauvegardes automatiques chaque nuit</h2>
      <p className="mb-4 text-sm text-muted">La plateforme archive les données de la base rattachées à l’établissement. L’archive est chiffrée avec sa clé publique. Un stockage séparé de la base est utilisé lorsqu’il est disponible.</p>
      {fingerprint ? <p className="mb-4 text-sm" data-key-set>Clé en place depuis le {new Date(keySetAt!).toLocaleDateString("fr-FR")} · empreinte <span className="font-mono">{fingerprint.slice(0, 16)}…</span></p>
        : <p className="mb-4 text-sm font-semibold text-warn">Aucune clé : les sauvegardes automatiques ne sont pas encore actives.</p>}
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="flex flex-col gap-3">
          <h3 className="text-sm font-semibold">{fingerprint ? "Remplacer la clé" : "1. Créer la clé de l'établissement"}</h3>
          <input className={input} type="password" placeholder="Phrase secrète de la clé (12 caractères au moins)" value={p1} onChange={(e) => setP1(e.target.value)} name="key_pass" autoComplete="new-password" />
          <input className={input} type="password" placeholder="Confirmer la phrase secrète" value={p2} onChange={(e) => setP2(e.target.value)} name="key_pass2" autoComplete="new-password" />
          <button className={`${btn} border border-line bg-white`} disabled={busy} onClick={createKey} data-create-key>Créer la clé et télécharger le fichier de clé</button>
          {fingerprint && <button className={`${btn} bg-primary text-white`} disabled={busy} onClick={now} data-backup-now>Faire une sauvegarde automatique maintenant</button>}
        </div>
        <div className="flex flex-col gap-3">
          <h3 className="text-sm font-semibold">Tester ou récupérer une archive</h3>
          <select className={input} value={sel} onChange={(e) => setSel(e.target.value)} name="archive" data-archives={archives.length}>
            {archives.length === 0 && <option value="">Aucune archive pour l&apos;instant</option>}
            {archives.map((a) => <option key={a.id} value={a.id}>{new Date(a.created_at).toLocaleString("fr-FR")} · {a.total_rows.toLocaleString("fr-FR")} enreg. · {Math.round(a.size_bytes / 1024)} Ko</option>)}
          </select>
          <input className={input} type="file" accept=".gskey,application/json" name="key_file" onChange={async (e) => setKeyFile(e.target.files?.[0] ? await e.target.files[0].text() : null)} />
          <input className={input} type="password" placeholder="Phrase secrète du fichier de clé" value={kp} onChange={(e) => setKp(e.target.value)} name="test_key_pass" autoComplete="off" />
          <div className="flex gap-2">
            <button className={`${btn} border border-line bg-white`} disabled={busy || !archives.length} onClick={test} data-test-auto>Tester l&apos;archive</button>
            <button className={`${btn} border border-line bg-white`} disabled={busy || !archives.length} onClick={download}>Télécharger (chiffrée)</button>
          </div>
        </div>
      </div>
      {(msg || err) && <p className={`mt-4 text-sm ${err ? "text-danger" : "text-ink"}`} data-auto-status>{err || msg}</p>}
      {checks && (
        <div className="mt-4" data-auto-checks={checks.every((c) => c.ok) ? "ok" : "ko"}>
          <h3 className={`mb-2 font-bold ${checks.every((c) => c.ok) ? "text-ok" : "text-danger"}`}>{checks.every((c) => c.ok) ? "Archive restaurable." : "Archive non fiable."}</h3>
          {summary && <p className="mb-2 text-sm">{summary}</p>}
          <ul className="flex flex-col gap-1 text-sm">{checks.map((c, i) => <li key={i}>{c.ok ? "✔" : "✘"} {c.label}{c.detail ? <span className="text-muted"> — {c.detail}</span> : null}</li>)}</ul>
        </div>
      )}
    </section>
  );
}
