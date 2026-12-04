export const VKIND: Record<string, string> = { ambulance: "Ambulance", service: "Véhicule de service", liaison: "Véhicule de liaison", utilitaire: "Utilitaire", moto: "Moto", autre: "Autre" };
export const VSTATUS: Record<string, [string, "ok" | "info" | "danger" | "neutral"]> = { disponible: ["Disponible", "ok"], en_mission: ["En mission", "info"], en_panne: ["En panne", "danger"], reforme: ["Réformé", "neutral"] };
export const SERVICE_KIND: Record<string, string> = { vidange: "Vidange", revision: "Révision", pneus: "Pneumatiques", freins: "Freins", reparation: "Réparation", carrosserie: "Carrosserie", visite_technique: "Visite technique", equipement_sanitaire: "Équipement sanitaire", autre: "Autre" };
type V = { odometer: number; insurance_until: string | null; inspection_until: string | null; service_every_km: number | null; last_service_km: number | null; status: string };
/** Échéances d'un véhicule : assurance et visite technique (30 jours), entretien au kilométrage (500 km). */
export function vehicleAlerts(v: V, today: string) {
  const soon = new Date(new Date(today).getTime() + 30 * 864e5).toISOString().slice(0, 10);
  const out: string[] = [];
  if (v.status === "reforme") return out;
  if (!v.insurance_until) out.push("assurance non renseignée"); else if (v.insurance_until < today) out.push("assurance expirée"); else if (v.insurance_until <= soon) out.push("assurance à renouveler");
  if (!v.inspection_until) out.push("visite technique non renseignée"); else if (v.inspection_until < today) out.push("visite technique dépassée"); else if (v.inspection_until <= soon) out.push("visite technique proche");
  if (v.service_every_km && v.last_service_km != null) { const left = v.last_service_km + v.service_every_km - v.odometer; if (left <= 500) out.push(left < 0 ? `entretien dépassé de ${-left} km` : `entretien dans ${left} km`); }
  return out;
}
/** Consommation moyenne (L/100 km) entre le premier et le dernier plein renseignés. */
export function consumption(fills: { liters: number; odometer: number | null }[]) {
  const f = fills.filter((x) => x.odometer != null).sort((a, b) => a.odometer! - b.odometer!);
  if (f.length < 2) return null;
  const km = f[f.length - 1].odometer! - f[0].odometer!;
  if (km <= 0) return null;
  const liters = f.slice(1).reduce((s, x) => s + Number(x.liters), 0);
  return Math.round((1000 * liters) / km) / 10;
}
