// Imagerie approfondie : libellés partagés (clichés rejetés, implants, protocoles).

export const REJECT_REASON: Record<string, string> = {
  positionnement: "Positionnement", mouvement: "Mouvement du patient", sous_exposition: "Sous-exposition", sur_exposition: "Surexposition",
  artefact: "Artefact (bijou, vêtement)", collimation: "Collimation", mauvaise_incidence: "Mauvaise incidence", identification: "Erreur d'identification", panne: "Panne ou erreur de l'appareil",
};

export const IMPLANT_KIND: Record<string, string> = {
  stimulateur: "Stimulateur cardiaque", defibrillateur: "Défibrillateur implantable", neurostimulateur: "Neurostimulateur", implant_cochleaire: "Implant cochléaire",
  valve_cardiaque: "Valve cardiaque", stent: "Stent", clip_anevrisme: "Clip d'anévrisme", prothese_articulaire: "Prothèse articulaire",
  materiel_osteosynthese: "Matériel d'ostéosynthèse", pompe: "Pompe implantable", eclats_metalliques: "Éclats métalliques", autre: "Autre",
};

export const MR_STATUS: Record<string, { label: string; tone: "ok" | "warn" | "danger" | "neutral" }> = {
  mr_safe: { label: "Compatible IRM", tone: "ok" },
  mr_conditionnel: { label: "IRM sous conditions", tone: "warn" },
  mr_dangereux: { label: "Incompatible IRM", tone: "danger" },
  inconnu: { label: "Statut IRM inconnu", tone: "danger" },
};

export const PROTO_CONTRAST: Record<string, string> = { aucun: "Sans injection", gadolinium: "Gadolinium", iode: "Produit iodé", selon_indication: "Selon l'indication" };

export type Seq = { name: string; min?: number };

/** « T2 FLAIR axial | 4 » ligne par ligne → séquences. */
export function parseSequences(text: string): Seq[] {
  return text.split("\n").map((l) => l.trim()).filter(Boolean).map((l) => {
    const [name, m] = l.split("|").map((x) => x.trim());
    const min = Number(String(m ?? "").replace(",", "."));
    return Number.isFinite(min) && min > 0 ? { name, min: Math.round(min) } : { name };
  }).filter((s) => s.name.length >= 2);
}

export const seqMinutes = (s: Seq[]) => s.reduce((t, x) => t + (x.min ?? 0), 0);

export const pct = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 1000) / 10 : null);
