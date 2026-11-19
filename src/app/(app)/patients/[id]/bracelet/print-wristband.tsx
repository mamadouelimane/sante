"use client";
import { useState } from "react";
import { Button } from "@/components/ui";
import { logWristband } from "./actions";

export function PrintWristband({ patientId, printed }: { patientId: string; printed: boolean }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  return (
    <span className="no-print inline-flex items-center gap-2">
      {err && <span className="text-sm text-danger">{err}</span>}
      <Button type="button" disabled={busy} data-imprimer-bracelet onClick={async () => {
        setBusy(true); setErr(null);
        const e = await logWristband(patientId, printed);
        setBusy(false);
        if (e) setErr(e); else window.print();
      }}>{printed ? "Réimprimer le bracelet" : "Imprimer le bracelet"}</Button>
    </span>
  );
}
