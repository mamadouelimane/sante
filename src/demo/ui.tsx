"use client";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useDemo } from "./store";

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");

/* ---------------------------------------------------------------- boutons et champs */
type V = "primary" | "secondary" | "ghost" | "danger" | "soft";
const VAR: Record<V, string> = {
  primary: "bg-primary text-white hover:bg-primary-strong shadow-sm",
  secondary: "bg-surface text-ink border border-line hover:bg-bg",
  ghost: "text-primary hover:bg-primary-soft",
  danger: "bg-danger text-white hover:opacity-90",
  soft: "bg-primary-soft text-primary hover:bg-primary/15",
};
export function Btn({ v = "primary", sm, className, ...p }: React.ButtonHTMLAttributes<HTMLButtonElement> & { v?: V; sm?: boolean }) {
  return <button type="button" className={cx("inline-flex items-center justify-center gap-1.5 rounded-lg font-semibold transition disabled:cursor-not-allowed disabled:opacity-40", sm ? "px-2.5 py-1 text-xs" : "px-3.5 py-2 text-sm", VAR[v], className)} {...p} />;
}
const inp = "w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink placeholder:text-muted/70 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/15";
export const Input = (p: React.InputHTMLAttributes<HTMLInputElement>) => <input {...p} className={cx(inp, p.className)} />;
export const Select = (p: React.SelectHTMLAttributes<HTMLSelectElement>) => <select {...p} className={cx(inp, p.className)} />;
export const Textarea = (p: React.TextareaHTMLAttributes<HTMLTextAreaElement>) => <textarea {...p} className={cx(inp, "min-h-20", p.className)} />;
export function Field({ label, children, hint, className }: { label: string; children: ReactNode; hint?: string; className?: string }) {
  return <label className={cx("flex flex-col gap-1", className)}><span className="text-xs font-semibold uppercase tracking-wide text-muted">{label}</span>{children}{hint && <span className="text-xs text-muted">{hint}</span>}</label>;
}

/* ---------------------------------------------------------------- badges */
export type Tone = "neutral" | "ok" | "warn" | "danger" | "info" | "primary" | "violet";
const TONE: Record<Tone, string> = {
  neutral: "bg-bg text-muted border-line", ok: "bg-ok-soft text-ok border-ok/20", warn: "bg-warn-soft text-warn border-warn/25",
  danger: "bg-danger-soft text-danger border-danger/25", info: "bg-info-soft text-info border-info/20", primary: "bg-primary-soft text-primary border-primary/20",
  violet: "bg-[#efe9fb] text-[#5b3ea6] border-[#5b3ea6]/20",
};
export const Badge = ({ tone = "neutral", children, dot }: { tone?: Tone; children: ReactNode; dot?: boolean }) => (
  <span className={cx("inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-semibold", TONE[tone])}>{dot && <span className="h-1.5 w-1.5 rounded-full bg-current" />}{children}</span>
);
const AUTO: Record<string, Tone> = {
  "Payée": "ok", "Validé": "ok", "Dispensée": "ok", "Terminée": "ok", "Vu": "ok", "Acceptée": "ok", "Envoyé": "ok", "Reçu": "ok", "Libre": "ok", "Accouchée": "ok", "Prise en charge totale": "ok", "Actif": "ok", "Conforme": "ok", "Disponible": "ok", "Réalisée": "ok", "Clôturé": "ok",
  "À payer": "danger", "Rejetée": "danger", "Absent": "danger", "Bloqué": "danger", "Rupture": "danger", "Critique": "danger", "En panne": "danger", "Ouvert": "danger",
  "Partielle": "warn", "En attente": "warn", "Attente": "warn", "À dispenser": "warn", "Demandé": "warn", "À envoyer": "warn", "Nettoyage": "warn", "Travail": "warn", "Stock bas": "warn", "En maintenance": "warn", "À faire": "warn", "En cours d'analyse": "warn",
  "En cours": "primary", "En soins": "primary", "Arrivé": "primary", "Prélevé": "info", "En analyse": "info", "Envoyée": "info", "Programmée": "info", "Prévu": "info", "Occupé": "info", "Observation": "violet", "Orienté": "neutral", "Césarienne": "violet", "Payée partiellement": "warn",
  "Annulée": "neutral", "Remboursé": "ok", "Imputé": "ok", "Imputée": "neutral", "Restituée": "neutral", "À rembourser": "warn", "Émis": "info", "Accepté": "ok", "Facturé": "ok", "Expiré": "neutral",
  "Accusé de réception": "info", "Liquidé": "ok", "À rapprocher": "warn", "Rapproché": "ok", "En retard": "danger", "Relancé": "info", "Échéancier": "violet", "Irrécouvrable": "neutral", "À jour": "ok",
  "Instable": "danger", "Stable": "ok", "Amélioration": "ok", "En poste": "ok", "Complet": "ok", "Incomplet": "warn", "À vérifier": "warn", "Corrigé": "ok",
  "Transmis": "info", "Contrôlé": "ok", "Arriéré": "danger", "Payé": "ok", "Préparé": "warn",
  "Non conforme": "danger", "À surveiller": "warn", "En stage": "ok", "Terminé": "ok", "Inclusion": "primary", "Analyse": "info", "Autorisation": "warn", "Ouverte": "info", "Complète": "neutral", "Demande": "warn", "Validée": "ok", "Commandée": "info", "Livrée": "ok", "Partiellement livrée": "warn", "Mandatée": "ok", "Réceptionnée": "ok", "Signalée": "danger", "Diagnostic": "warn", "Pièce commandée": "warn", "Réparée": "ok", "Planifiée": "info", "Faite": "ok", "En retard ": "danger", "Compatible": "ok", "Incompatible": "danger", "Réservée": "info", "Délivrée": "ok", "Transfusée": "ok", "Périmée": "neutral", "Déclaré": "warn", "En analyse ": "info", "Actions définies": "primary", "Congé": "warn", "Formation": "info", "Maladie": "danger", "Mission": "info",
  "Constaté": "warn", "Déclaré à l'état civil": "info", "Corps remis": "ok", "Répondu": "ok",
};
export const Status = ({ s }: { s: string }) => <Badge tone={AUTO[s] ?? "neutral"} dot>{s}</Badge>;

/* ---------------------------------------------------------------- cartes et indicateurs */
export function Panel({ title, sub, actions, children, className, pad = true }: { title?: ReactNode; sub?: string; actions?: ReactNode; children: ReactNode; className?: string; pad?: boolean }) {
  return (
    <section className={cx("rounded-2xl border border-line bg-surface shadow-[0_1px_2px_rgba(16,24,20,0.04)]", className)}>
      {(title || actions) && (
        <header className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-3.5">
          <div><h2 className="text-sm font-bold text-ink">{title}</h2>{sub && <p className="text-xs text-muted">{sub}</p>}</div>
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </header>
      )}
      <div className={pad ? "p-5" : ""}>{children}</div>
    </section>
  );
}
export function Kpi({ label, value, delta, tone = "neutral", hint, spark }: { label: string; value: ReactNode; delta?: string; tone?: "ok" | "danger" | "neutral" | "warn"; hint?: string; spark?: number[] }) {
  return (
    <div className="rounded-2xl border border-line bg-surface p-4 shadow-[0_1px_2px_rgba(16,24,20,0.04)]">
      <div className="text-xs font-semibold uppercase tracking-wide text-muted">{label}</div>
      <div className="mt-1.5 flex items-end justify-between gap-2">
        <div className="text-2xl font-bold tabular-nums text-ink">{value}</div>
        {spark && <Spark values={spark} />}
      </div>
      <div className="mt-1 flex items-center gap-2 text-xs">
        {delta && <span className={cx("font-semibold", tone === "ok" && "text-ok", tone === "danger" && "text-danger", tone === "warn" && "text-warn", tone === "neutral" && "text-muted")}>{delta}</span>}
        {hint && <span className="text-muted">{hint}</span>}
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------- graphiques SVG */
const C = ["var(--color-primary)", "var(--color-accent)", "var(--color-info)", "#7a5bc4", "var(--color-warn)", "var(--color-danger)"];
export function Spark({ values, color = C[0] }: { values: number[]; color?: string }) {
  const max = Math.max(...values), min = Math.min(...values);
  const pts = values.map((v, i) => `${(i / (values.length - 1)) * 80},${24 - ((v - min) / (max - min || 1)) * 22}`).join(" ");
  return <svg viewBox="0 0 80 26" className="h-7 w-20"><polyline points={pts} fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round" /></svg>;
}
export function Bars({ values, labels, unit = "", color = C[0], highlightLast, height = 180 }: { values: number[]; labels: string[]; unit?: string; color?: string; highlightLast?: boolean; height?: number }) {
  const max = Math.max(...values) * 1.1;
  const W = 600, H = height, pb = 22, pt = 14;
  const bw = W / values.length;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img">
      {[0.25, 0.5, 0.75, 1].map((g) => <line key={g} x1="0" x2={W} y1={pt + (H - pb - pt) * (1 - g)} y2={pt + (H - pb - pt) * (1 - g)} stroke="var(--color-line)" />)}
      {values.map((v, i) => {
        const h = ((H - pb - pt) * v) / max;
        const hot = highlightLast && i === values.length - 1;
        return (
          <g key={i}>
            <rect x={i * bw + bw * 0.18} y={H - pb - h} width={bw * 0.64} height={h} rx="4" fill={color} opacity={hot ? 1 : 0.55}><title>{`${labels[i]} : ${v.toLocaleString("fr-FR")} ${unit}`}</title></rect>
            <text x={i * bw + bw / 2} y={H - 6} textAnchor="middle" fontSize="11" fill="var(--color-muted)">{labels[i]}</text>
            {hot && <text x={i * bw + bw / 2} y={H - pb - h - 5} textAnchor="middle" fontSize="11" fontWeight="700" fill="var(--color-ink)">{v.toLocaleString("fr-FR")}</text>}
          </g>
        );
      })}
    </svg>
  );
}
export function Lines({ series, labels, height = 190, refLine }: { series: { name: string; values: number[]; color?: string; dashed?: boolean }[]; labels: string[]; height?: number; refLine?: { value: number; label: string } }) {
  const all = series.flatMap((s) => s.values).concat(refLine ? [refLine.value] : []);
  const hi = Math.max(...all), lo = Math.min(...all), zoom = lo > 0 && lo > hi * 0.45, pad = (hi - lo || 1) * 0.25;
  const max = zoom ? hi + pad : hi * 1.08, min = zoom ? lo - pad : Math.min(0, lo);
  const W = 600, H = height, pb = 22, pt = 12, pl = 4;
  const x = (i: number) => pl + (i / (labels.length - 1)) * (W - pl * 2);
  const y = (v: number) => pt + (H - pb - pt) * (1 - (v - min) / (max - min || 1));
  return (
    <div>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img">
        {[0.25, 0.5, 0.75, 1].map((g) => <line key={g} x1="0" x2={W} y1={pt + (H - pb - pt) * (1 - g)} y2={pt + (H - pb - pt) * (1 - g)} stroke="var(--color-line)" />)}
        {refLine && <g><line x1="0" x2={W} y1={y(refLine.value)} y2={y(refLine.value)} stroke="var(--color-danger)" strokeDasharray="5 4" /><text x={W - 4} y={y(refLine.value) - 5} textAnchor="end" fontSize="11" fill="var(--color-danger)">{refLine.label}</text></g>}
        {series.map((s, k) => (
          <g key={s.name}>
            <polyline points={s.values.map((v, i) => `${x(i)},${y(v)}`).join(" ")} fill="none" stroke={s.color ?? C[k]} strokeWidth="2.5" strokeDasharray={s.dashed ? "6 5" : undefined} strokeLinejoin="round" />
            {s.values.map((v, i) => <circle key={i} cx={x(i)} cy={y(v)} r="3" fill="var(--color-surface)" stroke={s.color ?? C[k]} strokeWidth="2"><title>{`${s.name} — ${labels[i]} : ${v.toLocaleString("fr-FR")}`}</title></circle>)}
          </g>
        ))}
        {labels.map((l, i) => <text key={i} x={x(i)} y={H - 5} textAnchor={i === 0 ? "start" : i === labels.length - 1 ? "end" : "middle"} fontSize="11" fill="var(--color-muted)">{l}</text>)}
      </svg>
      {series.length > 1 && <div className="mt-2 flex flex-wrap gap-4 text-xs text-muted">{series.map((s, k) => <span key={s.name} className="flex items-center gap-1.5"><span className="h-0.5 w-4" style={{ background: s.color ?? C[k] }} />{s.name}</span>)}</div>}
    </div>
  );
}
export function Donut({ parts, center, sub }: { parts: { label: string; value: number; color?: string }[]; center: string; sub?: string }) {
  const total = parts.reduce((s, p) => s + p.value, 0) || 1;
  let acc = 0;
  const R = 52, L = 2 * Math.PI * R;
  return (
    <div className="flex items-center gap-5">
      <svg viewBox="0 0 140 140" className="h-36 w-36 shrink-0">
        <circle cx="70" cy="70" r={R} fill="none" stroke="var(--color-bg)" strokeWidth="18" />
        {parts.map((p, i) => { const len = (p.value / total) * L; const el = <circle key={i} cx="70" cy="70" r={R} fill="none" stroke={p.color ?? C[i]} strokeWidth="18" strokeDasharray={`${len} ${L - len}`} strokeDashoffset={-acc} transform="rotate(-90 70 70)"><title>{`${p.label} : ${p.value}`}</title></circle>; acc += len; return el; })}
        <text x="70" y="68" textAnchor="middle" fontSize="20" fontWeight="700" fill="var(--color-ink)">{center}</text>
        {sub && <text x="70" y="86" textAnchor="middle" fontSize="10" fill="var(--color-muted)">{sub}</text>}
      </svg>
      <ul className="flex flex-col gap-1.5 text-sm">
        {parts.map((p, i) => <li key={p.label} className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: p.color ?? C[i] }} /><span className="text-ink">{p.label}</span><span className="ml-auto pl-3 font-semibold tabular-nums text-muted">{Math.round((p.value / total) * 100)} %</span></li>)}
      </ul>
    </div>
  );
}
export function HBars({ items, unit = "", max: mx }: { items: { label: string; value: number; tone?: Tone }[]; unit?: string; max?: number }) {
  const max = mx ?? Math.max(...items.map((i) => i.value), 1);
  return (
    <ul className="flex flex-col gap-2.5">
      {items.map((it) => (
        <li key={it.label} className="text-sm">
          <div className="mb-1 flex justify-between gap-2"><span className="truncate text-ink">{it.label}</span><span className="shrink-0 font-semibold tabular-nums">{it.value.toLocaleString("fr-FR")}{unit}</span></div>
          <div className="h-2 rounded-full bg-bg"><div className={cx("h-2 rounded-full", it.tone === "danger" ? "bg-danger" : it.tone === "warn" ? "bg-accent" : "bg-primary")} style={{ width: `${Math.min(100, (it.value / max) * 100)}%` }} /></div>
        </li>
      ))}
    </ul>
  );
}
export const Progress = ({ value, tone = "primary" }: { value: number; tone?: "primary" | "warn" | "danger" | "ok" }) => (
  <div className="h-2 w-full rounded-full bg-bg"><div className={cx("h-2 rounded-full", tone === "primary" && "bg-primary", tone === "warn" && "bg-accent", tone === "danger" && "bg-danger", tone === "ok" && "bg-ok")} style={{ width: `${Math.max(0, Math.min(100, value))}%` }} /></div>
);

/* ---------------------------------------------------------------- tableau de données */
export type Col<T> = { key: string; label: string; render?: (r: T) => ReactNode; value?: (r: T) => string | number; align?: "right" | "center"; className?: string };
export function Table<T extends { id?: string }>({ rows, cols, search, onRow, pageSize = 10, empty = "Aucun élément.", filters, toolbar, dense }: {
  rows: T[]; cols: Col<T>[]; search?: (r: T) => string; onRow?: (r: T) => void; pageSize?: number; empty?: string;
  filters?: { label: string; options: string[]; get: (r: T) => string }[]; toolbar?: ReactNode; dense?: boolean;
}) {
  const [q, setQ] = useState("");
  const [page, setPage] = useState(0);
  const [sort, setSort] = useState<{ k: string; dir: 1 | -1 } | null>(null);
  const [f, setF] = useState<Record<string, string>>({});
  const list = useMemo(() => {
    let l = rows;
    if (q && search) { const n = q.toLowerCase(); l = l.filter((r) => search(r).toLowerCase().includes(n)); }
    for (const fl of filters ?? []) if (f[fl.label]) l = l.filter((r) => fl.get(r) === f[fl.label]);
    if (sort) { const c = cols.find((x) => x.key === sort.k); if (c?.value) l = [...l].sort((a, b) => { const va = c.value!(a), vb = c.value!(b); return (va > vb ? 1 : va < vb ? -1 : 0) * sort.dir; }); }
    return l;
  }, [rows, q, search, filters, f, sort, cols]);
  const pages = Math.max(1, Math.ceil(list.length / pageSize));
  const view = list.slice(page * pageSize, page * pageSize + pageSize);
  return (
    <div>
      {(search || filters || toolbar) && (
        <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-3">
          {search && <div className="relative min-w-56 flex-1"><span className="pointer-events-none absolute left-3 top-2.5 text-muted">⌕</span><Input value={q} onChange={(e) => { setQ(e.target.value); setPage(0); }} placeholder="Rechercher…" className="pl-8" /></div>}
          {filters?.map((fl) => (
            <Select key={fl.label} value={f[fl.label] ?? ""} onChange={(e) => { setF({ ...f, [fl.label]: e.target.value }); setPage(0); }} className="w-auto">
              <option value="">{fl.label} : tous</option>
              {fl.options.map((o) => <option key={o} value={o}>{o}</option>)}
            </Select>
          ))}
          {toolbar}
          <span className="ml-auto text-xs text-muted">{list.length} élément(s)</span>
        </div>
      )}
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="bg-bg/70 text-[11px] uppercase tracking-wide text-muted">
            <tr>{cols.map((c) => (
              <th key={c.key} className={cx("whitespace-nowrap px-4 py-2.5 font-semibold", c.align === "right" && "text-right", c.align === "center" && "text-center", c.value && "cursor-pointer select-none hover:text-ink")} onClick={() => c.value && setSort(sort?.k === c.key ? { k: c.key, dir: sort.dir === 1 ? -1 : 1 } : { k: c.key, dir: 1 })}>
                {c.label}{sort?.k === c.key ? (sort.dir === 1 ? " ▲" : " ▼") : ""}
              </th>
            ))}</tr>
          </thead>
          <tbody className="divide-y divide-line">
            {view.length === 0 ? <tr><td colSpan={cols.length} className="px-4 py-10 text-center text-muted">{empty}</td></tr> : view.map((r, i) => (
              <tr key={r.id ?? i} onClick={onRow ? () => onRow(r) : undefined} className={cx(onRow && "cursor-pointer hover:bg-primary-soft/40")}>
                {cols.map((c) => <td key={c.key} className={cx(dense ? "px-4 py-2" : "px-4 py-3", "align-middle", c.align === "right" && "whitespace-nowrap text-right tabular-nums", c.align === "center" && "text-center", c.className)}>{c.render ? c.render(r) : String((r as Record<string, unknown>)[c.key] ?? "")}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {pages > 1 && (
        <div className="flex items-center justify-end gap-2 border-t border-line px-4 py-2.5 text-xs text-muted">
          <Btn v="secondary" sm disabled={page === 0} onClick={() => setPage(page - 1)}>Précédent</Btn>
          <span>Page {page + 1} / {pages}</span>
          <Btn v="secondary" sm disabled={page >= pages - 1} onClick={() => setPage(page + 1)}>Suivant</Btn>
        </div>
      )}
    </div>
  );
}

/* ---------------------------------------------------------------- tiroir, modale, onglets */
function useEscape(open: boolean, onClose: () => void) {
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [open, onClose]);
}
export function Drawer({ open, onClose, title, children, wide, footer }: { open: boolean; onClose: () => void; title: ReactNode; children: ReactNode; wide?: boolean; footer?: ReactNode }) {
  useEscape(open, onClose);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true">
      <div className="absolute inset-0 bg-ink/30 backdrop-blur-[1px]" onClick={onClose} />
      <aside className={cx("relative flex h-full w-full flex-col bg-surface shadow-2xl", wide ? "max-w-3xl" : "max-w-xl")}>
        <header className="flex items-center justify-between gap-3 border-b border-line px-6 py-4"><h3 className="text-base font-bold">{title}</h3><button onClick={onClose} className="rounded-lg px-2 py-1 text-muted hover:bg-bg" aria-label="Fermer">✕</button></header>
        <div className="flex-1 overflow-y-auto px-6 py-5">{children}</div>
        {footer && <footer className="flex justify-end gap-2 border-t border-line bg-bg/50 px-6 py-3">{footer}</footer>}
      </aside>
    </div>
  );
}
export function Modal({ open, onClose, title, children, footer }: { open: boolean; onClose: () => void; title: ReactNode; children: ReactNode; footer?: ReactNode }) {
  useEscape(open, onClose);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 grid place-items-center p-4" role="dialog" aria-modal="true">
      <div className="absolute inset-0 bg-ink/30" onClick={onClose} />
      <div className="relative w-full max-w-lg rounded-2xl bg-surface shadow-2xl">
        <header className="flex items-center justify-between border-b border-line px-5 py-3.5"><h3 className="font-bold">{title}</h3><button onClick={onClose} className="rounded-lg px-2 py-1 text-muted hover:bg-bg" aria-label="Fermer">✕</button></header>
        <div className="max-h-[70vh] overflow-y-auto px-5 py-4">{children}</div>
        {footer && <footer className="flex justify-end gap-2 border-t border-line px-5 py-3">{footer}</footer>}
      </div>
    </div>
  );
}
export function Tabs({ tabs, value, onChange }: { tabs: { id: string; label: string; count?: number }[]; value: string; onChange: (id: string) => void }) {
  return (
    <div className="flex gap-1 overflow-x-auto border-b border-line">
      {tabs.map((t) => (
        <button key={t.id} onClick={() => onChange(t.id)} className={cx("whitespace-nowrap border-b-2 px-3.5 py-2.5 text-sm font-semibold transition", value === t.id ? "border-primary text-primary" : "border-transparent text-muted hover:text-ink")}>
          {t.label}{t.count !== undefined && <span className={cx("ml-1.5 rounded-full px-1.5 text-[11px]", value === t.id ? "bg-primary-soft" : "bg-bg")}>{t.count}</span>}
        </button>
      ))}
    </div>
  );
}
export function Toasts() {
  const { toasts, dismiss } = useDemo();
  return (
    <div className="pointer-events-none fixed bottom-4 right-4 z-[60] flex w-[min(92vw,380px)] flex-col gap-2">
      {toasts.slice(-3).map((t) => (
        <div key={t.id} className={cx("pointer-events-auto flex items-start gap-3 rounded-xl border px-4 py-3 text-sm shadow-lg", t.tone === "ok" && "border-ok/20 bg-surface", t.tone === "warn" && "border-warn/30 bg-warn-soft", t.tone === "danger" && "border-danger/30 bg-danger-soft")}>
          <span className={cx("mt-0.5 font-bold", t.tone === "ok" ? "text-ok" : t.tone === "warn" ? "text-warn" : "text-danger")}>{t.tone === "ok" ? "✓" : "!"}</span>
          <span className="flex-1 text-ink">{t.text}</span>
          <button onClick={() => dismiss(t.id)} className="text-muted" aria-label="Fermer">✕</button>
        </div>
      ))}
    </div>
  );
}
export const Avatar = ({ name, sex }: { name: string; sex?: "F" | "M" }) => (
  <span className={cx("grid h-9 w-9 shrink-0 place-items-center rounded-full text-xs font-bold", sex === "F" ? "bg-[#f6e3ea] text-[#9b2c55]" : "bg-info-soft text-info")}>{name.split(" ").filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase()}</span>
);
export const Empty = ({ children }: { children: ReactNode }) => <div className="rounded-xl border border-dashed border-line px-4 py-8 text-center text-sm text-muted">{children}</div>;
export const KV = ({ items }: { items: [string, ReactNode][] }) => (
  <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">{items.map(([k, v]) => <div key={k} className="contents"><dt className="text-muted">{k}</dt><dd className="font-medium text-ink">{v}</dd></div>)}</dl>
);
