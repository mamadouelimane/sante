export const SUPPLIER_FAMILIES: Record<string, string> = {
  medicaments: "Médicaments", dispositifs: "Dispositifs médicaux", equipements: "Équipements",
  services: "Services", autres: "Autres fournitures",
};

export const QUALIFICATION_DECISIONS: Record<string, string> = {
  qualifie: "Qualifié", conditionnel: "Sous conditions", suspendu: "Suspendu", refuse: "Refusé",
};

// Le type « consommable » couvre des usages médicaux et non médicaux.
export const UNAMBIGUOUS_PURCHASE_FAMILIES: Record<string, string> = {
  medicament: "medicaments", equipement: "equipements",
};
