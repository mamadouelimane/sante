"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { signWithPin, type EncryptedKey } from "@/lib/esig";
import { esigPrepare, esigSubmit } from "../../mon-espace/signature/actions";

export function EsigButton({ reportId }: { reportId: string }) {
  const [pin, setPin] = useState(""); const [busy, setBusy] = useState(false); const [err, setErr] = useState("");
  const router = useRouter();
  async function go() {
    setErr(""); setBusy(true);
    try {
      const p = await esigPrepare(reportId);
      if ("error" in p) throw new Error(p.error);
      const sig = await signWithPin(p.key.encrypted_private as unknown as EncryptedKey, pin, p.payload);
      const r = await esigSubmit(reportId, p.key.id, sig);
      if ("error" in r && r.error) throw new Error(r.error);
      router.refresh();
    } catch (e) { setErr((e as Error).message); }
    setBusy(false);
  }
  return (
    <div className="mt-4 flex flex-wrap items-end gap-2 border-t border-line pt-4" data-esig>
      <input className="rounded-lg border border-line px-3 py-2 text-sm" type="password" placeholder="Code de signature" value={pin} onChange={(e) => setPin(e.target.value)} name="esig_code" autoComplete="off" />
      <button className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-white disabled:opacity-50" disabled={busy || !pin} onClick={go}>Signer électroniquement (signature avancée)</button>
      {err && <span className="text-sm text-danger" data-esig-error>{err}</span>}
    </div>
  );
}
