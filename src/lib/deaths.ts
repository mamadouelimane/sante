export const PLACE: Record<string, string> = { hospitalisation: "En hospitalisation", urgences: "Aux urgences", bloc: "Au bloc opératoire", arrive_decede: "Arrivé(e) décédé(e)", domicile: "À domicile", autre: "Autre lieu" };
export const MANNER: Record<string, string> = { naturelle: "Mort naturelle (maladie)", accident: "Accident", suicide: "Suicide", homicide: "Homicide", indeterminee: "Indéterminée", enquete: "En attente d'enquête" };
export const AUTOPSY: Record<string, string> = { non: "Non", demandee: "Demandée", realisee: "Réalisée" };
export const PREGNANCY: Record<string, string> = { non: "Non", enceinte: "Enceinte au moment du décès", moins_42j: "Dans les 42 jours suivant la fin de la grossesse", "43j_1an": "Entre 43 jours et 1 an après la grossesse", inconnu: "Inconnu" };
