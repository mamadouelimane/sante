/**
 * Calendrier vaccinal de routine de l'enfant (Programme élargi de vaccination, Sénégal).
 * Âges en jours depuis la naissance. À valider avec la direction de la prévention lors de chaque mise à jour du PEV.
 */
export type Dose = { vaccine: string; dose: number; age: number; label: string; contact: string };

export const VACCINES: Record<string, string> = {
  BCG: "BCG (tuberculose)", HEPB: "Hépatite B", VPO: "Polio oral (VPO)", PENTA: "Pentavalent (DTC-HepB-Hib)", PCV: "Pneumocoque (PCV13)",
  ROTA: "Rotavirus", VPI: "Polio injectable (VPI)", RR: "Rougeole-Rubéole (RR)", VAA: "Fièvre jaune (VAA)", MENA: "Méningite A (MenAfriVac)",
  HPV: "Papillomavirus (HPV)", TD: "Tétanos-diphtérie (Td)", AUTRE: "Autre vaccin",
};

const C = { naissance: "À la naissance", s6: "6 semaines", s10: "10 semaines", s14: "14 semaines", m9: "9 mois", m15: "15 mois", a9: "9 ans (filles)" };
export const SCHEDULE: Dose[] = [
  { vaccine: "BCG", dose: 1, age: 0, label: "BCG", contact: C.naissance },
  { vaccine: "HEPB", dose: 0, age: 0, label: "Hépatite B (naissance)", contact: C.naissance },
  { vaccine: "VPO", dose: 0, age: 0, label: "VPO 0", contact: C.naissance },
  ...[1, 2, 3].flatMap((n) => [
    { vaccine: "PENTA", dose: n, age: [42, 70, 98][n - 1], label: `Penta ${n}`, contact: [C.s6, C.s10, C.s14][n - 1] },
    { vaccine: "VPO", dose: n, age: [42, 70, 98][n - 1], label: `VPO ${n}`, contact: [C.s6, C.s10, C.s14][n - 1] },
    { vaccine: "PCV", dose: n, age: [42, 70, 98][n - 1], label: `PCV ${n}`, contact: [C.s6, C.s10, C.s14][n - 1] },
  ]),
  { vaccine: "ROTA", dose: 1, age: 42, label: "Rota 1", contact: C.s6 },
  { vaccine: "ROTA", dose: 2, age: 70, label: "Rota 2", contact: C.s10 },
  { vaccine: "VPI", dose: 1, age: 98, label: "VPI 1", contact: C.s14 },
  { vaccine: "RR", dose: 1, age: 270, label: "RR 1", contact: C.m9 },
  { vaccine: "VAA", dose: 1, age: 270, label: "Fièvre jaune", contact: C.m9 },
  { vaccine: "MENA", dose: 1, age: 270, label: "MenAfriVac", contact: C.m9 },
  { vaccine: "VPI", dose: 2, age: 270, label: "VPI 2", contact: C.m9 },
  { vaccine: "RR", dose: 2, age: 450, label: "RR 2", contact: C.m15 },
  { vaccine: "HPV", dose: 1, age: 3285, label: "HPV", contact: C.a9 },
].sort((a, b) => a.age - b.age);

export type Given = { vaccine: string; dose: number; given_on: string };
export type DoseStatus = Dose & { status: "fait" | "en_retard" | "a_faire" | "a_venir" | "non_concerne"; due: string; given_on?: string };

/** Situation de chaque dose : faite, à faire (âge atteint), en retard (plus de 4 semaines), à venir. */
export function vaccineStatus(birth: string | null, sex: string | null, given: Given[], today = new Date()): DoseStatus[] {
  if (!birth) return [];
  const b = new Date(`${birth}T00:00:00Z`);
  const ageDays = Math.floor((today.getTime() - b.getTime()) / 86_400_000);
  return SCHEDULE.map((d) => {
    const due = new Date(b.getTime() + d.age * 86_400_000).toISOString().slice(0, 10);
    const g = given.find((x) => x.vaccine === d.vaccine && x.dose === d.dose);
    if (g) return { ...d, due, status: "fait" as const, given_on: g.given_on };
    if (d.vaccine === "HPV" && sex !== "F") return { ...d, due, status: "non_concerne" as const };
    // au-delà de 5 ans, les doses du nourrisson ne sont plus rattrapées en routine
    if (d.age < 3285 && ageDays > 5 * 365) return { ...d, due, status: "non_concerne" as const };
    if (ageDays < d.age) return { ...d, due, status: "a_venir" as const };
    return { ...d, due, status: ageDays > d.age + 28 ? ("en_retard" as const) : ("a_faire" as const) };
  });
}

/** Enfant complètement vacciné pour son âge (indicateur PEV). */
export const upToDate = (s: DoseStatus[]) => s.length > 0 && !s.some((x) => x.status === "en_retard" || x.status === "a_faire");
