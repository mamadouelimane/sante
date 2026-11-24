import Link from "next/link";
import type { ReactNode } from "react";
import { cx } from "@/components/ui";

/** Petite courbe de tendance (rendue côté serveur). */
export function Spark({ values, color = "var(--color-primary)", height = 32 }: { values: (number | null)[]; color?: string; height?: number }) {
  const v = values.map((x) => (x === null || x === undefined ? null : Number(x)));
  const nums = v.filter((x): x is number => x !== null);
  if (nums.length < 2) return <div style={{ height }} />;
  const W = 120, lo = Math.min(...nums), hi = Math.max(...nums), H = height;
  const pts = v.map((y, i) => (y === null ? null : [(i / (v.length - 1)) * W, H - 3 - ((y - lo) / (hi - lo || 1)) * (H - 6)] as const)).filter(Boolean) as (readonly [number, number])[];
  const last = pts[pts.length - 1];
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-8 w-full" preserveAspectRatio="none" aria-hidden>
      <polyline fill="none" stroke={color} strokeWidth="1.8" vectorEffect="non-scaling-stroke" points={pts.map((p) => p.join(",")).join(" ")} />
      <circle cx={last[0]} cy={last[1]} r="2.5" fill={color} />
    </svg>
  );
}

/** Indicateur clé : valeur, évolution, objectif et tendance sur 12 mois. */
export function KpiTile({ label, value, delta, deltaGood, target, attain, series, href, id }: {
  label: string; value: string; delta?: string | null; deltaGood?: boolean | null; target?: string | null; attain?: number | null; series?: (number | null)[]; href?: string; id?: string;
}) {
  const t = attain === null || attain === undefined ? null : attain >= 100 ? "ok" : attain >= 85 ? "warn" : "danger";
  const body = (
    <div className={cx("flex h-full flex-col rounded-[var(--radius-card)] border bg-surface p-4", t === "danger" ? "border-danger/40" : "border-line")} data-kpi={id}>
      <div className="text-sm text-muted">{label}</div>
      <div className="mt-1 flex items-baseline gap-2">
        <span className="text-2xl font-bold tabular-nums">{value}</span>
        {delta && <span className={cx("text-xs font-semibold", deltaGood === null || deltaGood === undefined ? "text-muted" : deltaGood ? "text-ok" : "text-danger")}>{delta}</span>}
      </div>
      {series && <div className="mt-2"><Spark values={series} color={t === "danger" ? "var(--color-danger)" : "var(--color-primary)"} /></div>}
      {target ? (
        <div className="mt-auto pt-2">
          <div className="h-1.5 overflow-hidden rounded-full bg-bg"><div className={cx("h-full rounded-full", t === "ok" ? "bg-ok" : t === "warn" ? "bg-warn" : "bg-danger")} style={{ width: `${Math.min(100, attain ?? 0)}%` }} /></div>
          <div className="mt-1 text-xs text-muted">{target}{attain !== null && attain !== undefined ? ` · ${attain} %` : ""}</div>
        </div>
      ) : <div className="mt-auto pt-2 text-xs text-muted">Pas d&apos;objectif fixé</div>}
    </div>
  );
  return href ? <Link href={href} className="block transition hover:opacity-90">{body}</Link> : body;
}

/** Barres groupées par mois (ex. facturé et encaissé). */
export function Bars({ labels, series, format, title, height = 220 }: {
  labels: string[]; series: { name: string; color: string; values: number[] }[]; format: (n: number) => string; title: string; height?: number;
}) {
  const W = 720, H = height, L = 56, R = 8, T = 10, B = 28;
  const max = Math.max(1, ...series.flatMap((s) => s.values));
  const gw = (W - L - R) / labels.length, bw = Math.min(22, (gw - 8) / series.length);
  const sy = (v: number) => T + (1 - v / max) * (H - T - B);
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => f * max);
  return (
    <figure>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={title} className="h-auto w-full">
        {ticks.map((v) => <g key={v}><line x1={L} x2={W - R} y1={sy(v)} y2={sy(v)} stroke="var(--color-line)" /><text x={L - 6} y={sy(v) + 4} textAnchor="end" fontSize="10" fill="var(--color-muted)">{format(v)}</text></g>)}
        {labels.map((l, i) => (
          <g key={l + i}>
            {series.map((s, j) => {
              const x = L + i * gw + (gw - bw * series.length) / 2 + j * bw;
              return <rect key={s.name} x={x} y={sy(s.values[i] ?? 0)} width={bw - 2} height={Math.max(0, H - B - sy(s.values[i] ?? 0))} fill={s.color} rx="2"><title>{`${s.name} · ${l} : ${format(s.values[i] ?? 0)}`}</title></rect>;
            })}
            <text x={L + i * gw + gw / 2} y={H - 10} textAnchor="middle" fontSize="11" fill="var(--color-muted)">{l}</text>
          </g>
        ))}
      </svg>
      <figcaption className="mt-1 flex flex-wrap gap-4 text-xs text-muted">
        {series.map((s) => <span key={s.name} className="flex items-center gap-1.5"><span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: s.color }} />{s.name}</span>)}
      </figcaption>
    </figure>
  );
}

/** Barre empilée horizontale (balance âgée, répartition des encaissements). */
export function Stack({ parts, total, label }: { parts: { label: string; value: number; color: string }[]; total?: number; label?: ReactNode }) {
  const sum = total ?? parts.reduce((s, p) => s + p.value, 0);
  return (
    <div>
      {label}
      <div className="flex h-3 overflow-hidden rounded-full bg-bg">
        {sum > 0 && parts.map((p) => p.value > 0 && <div key={p.label} style={{ width: `${(100 * p.value) / sum}%`, background: p.color }} title={`${p.label} : ${Math.round((100 * p.value) / sum)} %`} />)}
      </div>
    </div>
  );
}

/** Pastille du direct : un chiffre, un libellé, un ton. */
export function Live({ label, value, hint, tone = "neutral", href }: { label: string; value: ReactNode; hint?: string; tone?: "neutral" | "danger" | "warn" | "ok"; href?: string }) {
  const c = tone === "danger" ? "text-danger" : tone === "warn" ? "text-warn" : tone === "ok" ? "text-ok" : "text-ink";
  const body = (
    <div className="px-4 py-3" data-live={label}>
      <div className={cx("text-xl font-bold tabular-nums", c)}>{value}</div>
      <div className="text-xs text-muted">{label}{hint ? ` · ${hint}` : ""}</div>
    </div>
  );
  return href ? <Link href={href} className="block hover:bg-bg">{body}</Link> : body;
}
export function LiveStrip({ children }: { children: ReactNode }) {
  return <div className="mb-6 grid grid-cols-2 divide-x divide-y divide-line overflow-hidden rounded-[var(--radius-card)] border border-line bg-surface sm:grid-cols-4 sm:divide-y-0 lg:grid-cols-7">{children}</div>;
}
