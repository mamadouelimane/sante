/** Odontogramme : numérotation FDI et états d'une dent. */
export const TOOTH_STATUS: Record<string, { label: string; color: string }> = {
  saine: { label: "Saine", color: "#ffffff" }, carie: { label: "Carie", color: "#e74c3c" }, obturee: { label: "Obturée", color: "#3498db" },
  devitalisee: { label: "Dévitalisée", color: "#9b59b6" }, couronne: { label: "Couronne", color: "#f1c40f" }, a_extraire: { label: "À extraire", color: "#e67e22" },
  absente: { label: "Absente ou extraite", color: "#7f8c8d" }, implant: { label: "Implant", color: "#16a085" }, fracturee: { label: "Fracturée", color: "#c0392b" },
};
/** Arcade adulte vue de face : maxillaire (18 → 11 | 21 → 28), mandibule (48 → 41 | 31 → 38). */
export const ADULT = [[18, 17, 16, 15, 14, 13, 12, 11, 21, 22, 23, 24, 25, 26, 27, 28], [48, 47, 46, 45, 44, 43, 42, 41, 31, 32, 33, 34, 35, 36, 37, 38]];
export const CHILD = [[55, 54, 53, 52, 51, 61, 62, 63, 64, 65], [85, 84, 83, 82, 81, 71, 72, 73, 74, 75]];
