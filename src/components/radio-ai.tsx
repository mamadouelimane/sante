"use client";
// Envoi d'un cliché pour pré-lecture : l'image est réduite dans le navigateur (1 600 px, JPEG) avant l'envoi.
import { useRouter } from "next/navigation";
import { useState } from "react";

async function shrink(file: File): Promise<Blob> {
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas");
  c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
  return new Promise((ok, ko) => c.toBlob((b) => (b ? ok(b) : ko(new Error("Image illisible"))), "image/jpeg", 0.88));
}

export function RadioAiUpload({ orderId }: { orderId: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  async function onChange(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0]; if (!f) return;
    setBusy(true); setErr(null);
    try {
      const fd = new FormData();
      fd.append("order", orderId);
      fd.append("image", await shrink(f), "cliche.jpg");
      const r = await fetch("/api/ia/radio", { method: "POST", body: fd });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || "Échec de la pré-lecture");
      router.refresh();
    } catch (x) { setErr(x instanceof Error ? x.message : "Échec de la pré-lecture"); }
    finally { setBusy(false); e.target.value = ""; }
  }
  return (
    <div className="flex flex-col gap-2 text-sm" data-radio-upload>
      <label className="inline-flex w-fit cursor-pointer items-center gap-2 rounded-lg border border-line px-3 py-2 font-medium hover:bg-bg">
        <input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={onChange} disabled={busy} />
        {busy ? "Analyse du cliché…" : "Choisir le cliché (export JPEG ou PNG de la visionneuse)"}
      </label>
      {err && <p role="alert" className="text-[var(--color-danger,#b42318)]">{err}</p>}
    </div>
  );
}
