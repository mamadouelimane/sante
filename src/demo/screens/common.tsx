"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { fullName, type Patient } from "../data";
import { useDemo } from "../store";
import { Avatar, Badge, Input, cx } from "../ui";

export function PatientPicker({ onPick, placeholder = "Rechercher un patient : nom, téléphone, IPP…", autoFocus }: { onPick: (p: Patient) => void; placeholder?: string; autoFocus?: boolean }) {
  const { patients } = useDemo();
  const [q, setQ] = useState("");
  const res = useMemo(() => {
    const n = q.trim().toLowerCase();
    if (n.length < 2) return [];
    return patients.filter((p) => `${p.firstName} ${p.lastName} ${p.phone} ${p.ipp} ${p.nin ?? ""}`.toLowerCase().includes(n)).slice(0, 7);
  }, [q, patients]);
  return (
    <div className="relative">
      <span className="pointer-events-none absolute left-3 top-2.5 text-muted">⌕</span>
      <Input autoFocus={autoFocus} value={q} onChange={(e) => setQ(e.target.value)} placeholder={placeholder} className="pl-8" />
      {res.length > 0 && (
        <ul className="absolute z-20 mt-1 w-full overflow-hidden rounded-xl border border-line bg-surface shadow-xl">
          {res.map((p) => (
            <li key={p.id}><button onClick={() => { onPick(p); setQ(""); }} className="flex w-full items-center gap-3 px-3 py-2 text-left hover:bg-primary-soft">
              <Avatar name={`${p.firstName} ${p.lastName}`} sex={p.sex} />
              <span className="min-w-0 flex-1"><span className="block text-sm font-semibold">{fullName(p)}</span><span className="block text-xs text-muted">{p.ipp} · {p.age} ans · {p.phone}</span></span>
              <Badge tone={p.coverage === "Sans couverture" ? "warn" : "ok"}>{p.coverage}</Badge>
            </button></li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function PatientBanner({ p, compact, link = true }: { p: Patient; compact?: boolean; link?: boolean }) {
  return (
    <div className={cx("flex flex-wrap items-center gap-4 rounded-2xl border border-line bg-surface", compact ? "p-3" : "p-4")}>
      <Avatar name={`${p.firstName} ${p.lastName}`} sex={p.sex} />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          {link ? <Link href={`/demo/dossier?p=${p.id}`} className="text-base font-bold text-ink hover:text-primary">{fullName(p)}</Link> : <span className="text-base font-bold">{fullName(p)}</span>}
          <span className="text-sm text-muted">{p.sex === "F" ? "Femme" : "Homme"}, {p.age} ans · {p.ipp}</span>
        </div>
        <div className="mt-1 flex flex-wrap gap-1.5">
          <Badge tone={p.coverage === "Sans couverture" ? "warn" : "ok"}>{p.coverage}{p.coverageRate ? ` · ${p.coverageRate} %` : ""}</Badge>
          <Badge tone="neutral">Groupe {p.blood}</Badge>
          {p.allergies.map((a) => <Badge key={a} tone="danger">⚠ Allergie : {a}</Badge>)}
          {p.conditions.map((c) => <Badge key={c} tone="violet">{c}</Badge>)}
        </div>
      </div>
      {!compact && <div className="text-right text-xs text-muted"><div>{p.phone}</div><div>{p.quartier}, {p.region}</div></div>}
    </div>
  );
}

export const triageInfo: Record<number, { label: string; color: string; max: string }> = {
  1: { label: "Niveau 1 — Réanimation", color: "#b42318", max: "immédiat" },
  2: { label: "Niveau 2 — Très urgent", color: "#e0662a", max: "10 min" },
  3: { label: "Niveau 3 — Urgent", color: "#d4a514", max: "30 min" },
  4: { label: "Niveau 4 — Moins urgent", color: "#137a3f", max: "60 min" },
  5: { label: "Niveau 5 — Non urgent", color: "#1d5fa8", max: "120 min" },
};
