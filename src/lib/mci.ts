// Plan blanc : tri START des victimes (catégories de l'avant) et correspondance avec le tri des urgences.
export const START: Record<string, { label: string; hint: string; cls: string; triage: string }> = {
  rouge: { label: "Rouge — urgence absolue", hint: "Détresse vitale, soins immédiats", cls: "bg-red-600 text-white", triage: "N1" },
  jaune: { label: "Jaune — urgence relative", hint: "Peut attendre quelques heures", cls: "bg-yellow-400 text-black", triage: "N3" },
  vert: { label: "Vert — impliqué, blessé léger", hint: "Marche, soins différés", cls: "bg-green-600 text-white", triage: "N4" },
  noir: { label: "Noir — décédé", hint: "Dépassé ou décédé", cls: "bg-black text-white", triage: "—" },
};
export const MCI_KIND: Record<string, string> = { accident: "Accident (route, transport)", incendie: "Incendie, explosion", effondrement: "Effondrement de bâtiment", intoxication: "Intoxication collective", epidemie: "Épidémie, afflux infectieux", autre: "Autre" };
