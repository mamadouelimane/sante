/** Audiogramme tonal (conduction aérienne) : fréquences en abscisse, seuils en dB HL vers le bas ;
 *  oreille droite en rouge (ronds), oreille gauche en bleu (croix), selon la convention usuelle. */
const FREQ = [500, 1000, 2000, 4000];
export function Audiogram({ od, og }: { od: (number | null)[]; og: (number | null)[] }) {
  const W = 420, H = 300, L = 50, T = 20, R = 20, B = 30;
  const x = (i: number) => L + (i + 0.5) * ((W - L - R) / FREQ.length);
  const y = (db: number) => T + ((db + 10) / 130) * (H - T - B);
  const line = (v: (number | null)[]) => v.map((d, i) => (d === null ? null : `${x(i)},${y(d)}`)).filter(Boolean).join(" ");
  const bands: [number, number, string][] = [[-10, 20, "Normale"], [20, 40, "Légère"], [40, 70, "Moyenne"], [70, 90, "Sévère"], [90, 120, "Profonde"]];
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full max-w-lg" role="img" aria-label="Audiogramme tonal" data-audiogramme>
      {bands.map(([a, b, l], i) => <g key={l}><rect x={L} y={y(a)} width={W - L - R} height={y(b) - y(a)} fill={i % 2 ? "var(--color-primary-soft)" : "transparent"} opacity={0.5} /><text x={W - R - 4} y={y(a) + 12} fontSize="9" textAnchor="end" fill="var(--color-muted)">{l}</text></g>)}
      {[-10, 0, 20, 40, 60, 80, 100, 120].map((d) => <g key={d}><line x1={L} x2={W - R} y1={y(d)} y2={y(d)} stroke="var(--color-line)" /><text x={L - 6} y={y(d) + 3} fontSize="10" textAnchor="end" fill="var(--color-muted)">{d}</text></g>)}
      {FREQ.map((f, i) => <g key={f}><line x1={x(i)} x2={x(i)} y1={T} y2={H - B} stroke="var(--color-line)" /><text x={x(i)} y={H - B + 16} fontSize="10" textAnchor="middle" fill="var(--color-muted)">{f >= 1000 ? `${f / 1000} kHz` : `${f} Hz`}</text></g>)}
      <text x={12} y={T + 4} fontSize="10" fill="var(--color-muted)">dB HL</text>
      <polyline points={line(od)} fill="none" stroke="#c0392b" strokeWidth="2" />
      {od.map((d, i) => d === null ? null : <circle key={i} cx={x(i)} cy={y(d)} r="5" fill="none" stroke="#c0392b" strokeWidth="2" />)}
      <polyline points={line(og)} fill="none" stroke="#1d5fa8" strokeWidth="2" strokeDasharray="5 3" />
      {og.map((d, i) => d === null ? null : <g key={i} stroke="#1d5fa8" strokeWidth="2"><line x1={x(i) - 5} y1={y(d) - 5} x2={x(i) + 5} y2={y(d) + 5} /><line x1={x(i) - 5} y1={y(d) + 5} x2={x(i) + 5} y2={y(d) - 5} /></g>)}
    </svg>
  );
}
export const AUDIO_FREQ = FREQ;
