"use client";
import type { ComponentType } from "react";
import { Empty } from "../ui";
import { Dashboard } from "./dashboard";
import { Admission, FileAttente, Identite, Lits, RendezVous } from "./patient";
import { Administration, Consultations, Dossier, Hospitalisation, Urgences } from "./clinical";
import { Bloc, Laboratoire, Maternite, Pharmacie } from "./medtech";
import { Imagerie, Stocks } from "./deep4";
import { Caisse, Facturation, Gratuites, TiersPayant } from "./finance";
import { Interoperabilite, RapportsNationaux, Securite, VueNationale } from "./platform";
import { Portail, Prescription, Reference, Telemedecine } from "./deep5";
import { GEN, Generic } from "./generic";
import { PlanSesame } from "./sesame";
import { Deploiement } from "./deep10";
import { Editions } from "./editions";
import { Achats, BanqueSang, Biomedical, Qualite, Reanimation } from "./deep";
import { Paie, Personnel, Plannings } from "./rh";
import { Anapath, Batiments, Couts, Enseignement, Formation, Hygiene, Recherche, Restauration, Specialites, Sterilisation } from "./deep3";
import { AideDecision, Ambulances, Codage, Deces, Entrepot, Nutrition, Programmes } from "./deep2";
import { Comptabilite, PilotageFinancier, Recouvrement, Tarifs, Tresorerie } from "./finance2";

export const SCREENS: Record<string, ComponentType> = {
  identite: Identite, admission: Admission, "rendez-vous": RendezVous, "file-attente": FileAttente, lits: Lits, reference: Reference, portail: Portail,
  dossier: Dossier, consultations: Consultations, urgences: Urgences, hospitalisation: Hospitalisation, prescription: Prescription, administration: Administration,
  bloc: Bloc, maternite: Maternite, telemedecine: Telemedecine, laboratoire: Laboratoire, imagerie: Imagerie, pharmacie: Pharmacie,
  facturation: Facturation, "tiers-payant": TiersPayant, caisse: Caisse, gratuites: Gratuites, "plan-sesame": PlanSesame, deploiement: Deploiement, editions: Editions, reanimation: Reanimation, "banque-sang": BanqueSang, biomedical: Biomedical, achats: Achats, qualite: Qualite, personnel: Personnel, plannings: Plannings, paie: Paie, "aide-decision": AideDecision, programmes: Programmes, entrepot: Entrepot, ambulances: Ambulances, codage: Codage, deces: Deces, nutrition: Nutrition, specialites: Specialites, anapath: Anapath, sterilisation: Sterilisation, couts: Couts, restauration: Restauration, batiments: Batiments, hygiene: Hygiene, formation: Formation, recherche: Recherche, enseignement: Enseignement, tarifs: Tarifs, recouvrement: Recouvrement, comptabilite: Comptabilite, tresorerie: Tresorerie, "pilotage-financier": PilotageFinancier, stocks: Stocks,
  "tableau-de-bord": Dashboard, "rapports-nationaux": RapportsNationaux, "vue-nationale": VueNationale, interoperabilite: Interoperabilite, securite: Securite,
};

export function ModuleScreen({ id }: { id: string }) {
  const S = SCREENS[id];
  if (S) return <S />;
  const cfg = GEN[id];
  if (cfg) return <Generic key={id} id={id} cfg={cfg} />;
  return <Empty>Module introuvable.</Empty>;
}
