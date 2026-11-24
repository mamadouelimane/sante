"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { createSigningKey } from "@/lib/esig";
import { registerKey, revokeMyKey } from "./actions";

const input = "w-full rounded-lg border border-line bg-white px-3 py-2 text-sm";
export function KeyTool({ hasKey }: { hasKey: boolean }) {
  const [p1, setP1] = useState(""); const [p2, setP2] = useState(""); const [busy, setBusy] = useState(false); const [msg, setMsg] = useState(""); const [err, setErr] = useState("");
  const router = useRouter();
  async function create() {
    setErr(""); setMsg("");
    if (p1.length < 8) return setErr("Code de signature : 8 caractères au moins.");
    if (p1 !== p2) return setErr("Les deux codes ne sont pas identiques.");
    if (hasKey && !confirm("Votre clé actuelle sera révoquée. Les signatures déjà faites restent vérifiables. Continuer ?")) return;
    setBusy(true); setMsg("Création de la clé sur ce poste…");
    try {
      const k = await createSigningKey(p1);
      const r = await registerKey(k.publicJwk, k.fingerprint, k.encrypted);
      if ("error" in r && r.error) throw new Error(r.error);
      setMsg("Clé de signature créée."); setP1(""); setP2(""); router.refresh();
    } catch (e) { setErr((e as Error).message); setMsg(""); }
    setBusy(false);
  }
  async function revoke() {
    const reason = prompt("Motif de la révocation (perte du code, départ…)");
    if (!reason) return;
    const r = await revokeMyKey(reason);
    if ("error" in r && r.error) setErr(r.error); else router.refresh();
  }
  return (
    <div className="flex max-w-md flex-col gap-3" data-key-tool>
      <input className={input} type="password" placeholder="Code de signature (8 caractères au moins)" value={p1} onChange={(e) => setP1(e.target.value)} name="esig_pin" autoComplete="new-password" />
      <input className={input} type="password" placeholder="Confirmer le code" value={p2} onChange={(e) => setP2(e.target.value)} name="esig_pin2" autoComplete="new-password" />
      <button className="w-fit rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-white disabled:opacity-50" disabled={busy} onClick={create} data-create-esig>{hasKey ? "Remplacer ma clé" : "Créer ma clé de signature"}</button>
      {hasKey && <button className="w-fit text-sm text-danger underline" onClick={revoke}>Révoquer ma clé</button>}
      {(msg || err) && <p className={`text-sm ${err ? "text-danger" : ""}`} data-esig-status>{err || msg}</p>}
    </div>
  );
}
