"use client";
import type { ComponentType } from "react";
import { Empty } from "../ui";
import { Dashboard } from "./dashboard";
import { Admission, FileAttente, Identite, Lits, RendezVous } from "./patient";
import { Administration, Consultations, Dossier, Hospitalisation, Prescription, Urgences } from "./clinical";
import { Bloc, Imagerie, Laboratoire, Maternite, Pharmacie, Telemedecine } from "./medtech";
import { Caisse, Facturation, Gratuites, TiersPayant } from "./finance";
import { Interoperabilite, Portail, RapportsNationaux, Reference, Securite, Stocks, VueNationale } from "./platform";
import { GEN, Generic } from "./generic";
import { PlanSesame } from "./sesame";
import { Comptabilite, PilotageFinancier, Recouvrement, Tarifs, Tresorerie } from "./finance2";

export const SCREENS: Record<string, ComponentType> = {
  identite: Identite, admission: Admission, "rendez-vous": RendezVous, "file-attente": FileAttente, lits: Lits, reference: Reference, portail: Portail,
  dossier: Dossier, consultations: Consultations, urgences: Urgences, hospitalisation: Hospitalisation, prescription: Prescription, administration: Administration,
  bloc: Bloc, maternite: Maternite, telemedecine: Telemedecine, laboratoire: Laboratoire, imagerie: Imagerie, pharmacie: Pharmacie,
  facturation: Facturation, "tiers-payant": TiersPayant, caisse: Caisse, gratuites: Gratuites, "plan-sesame": PlanSesame, tarifs: Tarifs, recouvrement: Recouvrement, comptabilite: Comptabilite, tresorerie: Tresorerie, "pilotage-financier": PilotageFinancier, stocks: Stocks,
  "tableau-de-bord": Dashboard, "rapports-nationaux": RapportsNationaux, "vue-nationale": VueNationale, interoperabilite: Interoperabilite, securite: Securite,
};

export function ModuleScreen({ id }: { id: string }) {
  const S = SCREENS[id];
  if (S) return <S />;
  const cfg = GEN[id];
  if (cfg) return <Generic key={id} id={id} cfg={cfg} />;
  return <Empty>Module introuvable.</Empty>;
}
