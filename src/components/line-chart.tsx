/**
 * Courbe simple en SVG, rendue côté serveur (aucune bibliothèque) : axes, grille, séries, points, zones de référence.
 */
export type Pt = { x: number; y: number; label?: string };
export type Series = { name: string; points: Pt[]; color: string; dashed?: boolean; dots?: boolean; width?: number };

export function LineChart({ series, xLabel, yLabel, xTicks, yMin, yMax, height = 260, band, xFormat = (v) => String(v), title }: {
  series: Series[]; xLabel?: string; yLabel?: string; xTicks?: number[]; yMin?: number; yMax?: number; height?: number;
  band?: { from: number; to: number; color: string }; xFormat?: (v: number) => string; title: string;
}) {
  const W = 720, H = height, L = 48, R = 16, T = 12, B = 36;
  const all = series.flatMap((s) => s.points);
  if (all.length === 0) return <p className="text-sm text-muted">Pas encore de mesure.</p>;
  const xs = all.map((p) => p.x), ys = all.map((p) => p.y);
  const x0 = Math.min(...xs), x1 = Math.max(...xs) === x0 ? x0 + 1 : Math.max(...xs);
  const lo = yMin ?? Math.floor(Math.min(...ys, band?.from ?? Infinity) * 0.95), hi = yMax ?? Math.ceil(Math.max(...ys, band?.to ?? -Infinity) * 1.05);
  const sx = (x: number) => L + ((x - x0) / (x1 - x0)) * (W - L - R);
  const sy = (y: number) => T + (1 - (y - lo) / (hi - lo || 1)) * (H - T - B);
  const step = niceStep((hi - lo) / 5);
  const yt: number[] = []; for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) yt.push(Math.round(v * 100) / 100);
  const xt = xTicks ?? Array.from({ length: 6 }, (_, i) => x0 + ((x1 - x0) * i) / 5);
  return (
    <figure className="w-full">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={title} className="h-auto w-full">
        {band && <rect x={L} width={W - L - R} y={sy(band.to)} height={Math.max(0, sy(band.from) - sy(band.to))} fill={band.color} />}
        {yt.map((v) => <g key={`y${v}`}><line x1={L} x2={W - R} y1={sy(v)} y2={sy(v)} stroke="var(--color-line)" /><text x={L - 6} y={sy(v) + 4} textAnchor="end" fontSize="11" fill="var(--color-muted)">{v}</text></g>)}
        {xt.map((v, i) => <text key={`x${i}`} x={sx(v)} y={H - B + 16} textAnchor="middle" fontSize="11" fill="var(--color-muted)">{xFormat(v)}</text>)}
        <line x1={L} x2={W - R} y1={H - B} y2={H - B} stroke="var(--color-muted)" />
        {series.map((s) => {
          const pts = [...s.points].sort((a, b) => a.x - b.x);
          return (
            <g key={s.name}>
              {pts.length > 1 && <polyline fill="none" stroke={s.color} strokeWidth={s.width ?? 2} strokeDasharray={s.dashed ? "5 4" : undefined} points={pts.map((p) => `${sx(p.x)},${sy(p.y)}`).join(" ")} />}
              {s.dots && pts.map((p, i) => <circle key={i} cx={sx(p.x)} cy={sy(p.y)} r={3.5} fill={s.color}><title>{p.label ?? `${s.name} : ${p.y}`}</title></circle>)}
            </g>
          );
        })}
        {yLabel && <text x={12} y={T + 4} fontSize="11" fill="var(--color-muted)">{yLabel}</text>}
        {xLabel && <text x={W - R} y={H - 4} textAnchor="end" fontSize="11" fill="var(--color-muted)">{xLabel}</text>}
      </svg>
      <figcaption className="mt-1 flex flex-wrap gap-4 text-xs text-muted">
        {series.map((s) => <span key={s.name} className="flex items-center gap-1"><span className="inline-block h-0.5 w-5" style={{ background: s.color, borderTop: s.dashed ? `2px dashed ${s.color}` : undefined }} />{s.name}</span>)}
      </figcaption>
    </figure>
  );
}

function niceStep(raw: number) {
  const p = Math.pow(10, Math.floor(Math.log10(raw || 1)));
  const n = raw / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p;
}
