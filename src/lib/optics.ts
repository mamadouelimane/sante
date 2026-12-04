/** Ophtalmologie : écriture d'une réfraction (sphère, cylindre, axe) à la française. */
const d = (x: number) => `${x > 0 ? "+" : x < 0 ? "−" : ""}${Math.abs(x).toFixed(2).replace(".", ",")}`;
export function rx(sph: number | null, cyl: number | null, axis: number | null) {
  if (sph === null && !cyl) return "—";
  const s = sph === null || Number(sph) === 0 ? "Plan" : d(Number(sph));
  return cyl && Number(cyl) !== 0 ? `${s} (${d(Number(cyl))} à ${axis}°)` : s;
}
export const GLASS_OPTIONS: Record<string, string> = { antireflet: "Traitement antireflet", photochromique: "Verres photochromiques", teinte: "Verres teintés", durci: "Verres durcis" };
export const LENS: Record<string, string> = { unifocal: "Verres unifocaux", progressif: "Verres progressifs", double_foyer: "Verres à double foyer" };
export const USAGE: Record<string, string> = { permanent: "Port permanent", loin: "Vision de loin", pres: "Vision de près" };
