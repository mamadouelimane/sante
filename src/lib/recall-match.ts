/** Équipements du parc concernés par un rappel : même modèle (et même fabricant quand la marque est renseignée). */
export const norm = (s: string | null | undefined) => (s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");
export function matches(e: { brand: string | null; model: string | null }, r: { manufacturer: string; model: string }) {
  return norm(e.model) !== "" && norm(e.model) === norm(r.model) && (!e.brand || norm(e.brand) === norm(r.manufacturer));
}
