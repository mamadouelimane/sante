/** Pictogramme d'espace, blanc sur la couleur du service, comme un panneau d'orientation. */
export function ServicePicto({ d, color, size = 56 }: { d: string; color: string; size?: number }) {
  return (
    <span aria-hidden className="acc-picto" style={{ background: color, width: size, height: size, borderRadius: size * 0.18 }}>
      <svg viewBox="0 0 24 24" width={size * 0.58} height={size * 0.58} fill="none" stroke="#fff" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round">
        <path d={d} />
      </svg>
    </span>
  );
}
