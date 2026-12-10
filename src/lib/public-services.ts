import { POLES, type Pole } from "./ecosystem";

type ServiceName = Pole["services"][number];
type Presentation = [description: string, services: string[], head?: string];

// Catalogue de la vitrine de démonstration. Le troisième champ est le nom et le titre validés pour publication.
const presentations: Partial<Record<ServiceName, Presentation>> = {
  "Urgences adultes": ["Évaluation et prise en charge des problèmes de santé aigus chez l’adulte.", ["Accueil et tri", "Soins urgents", "Observation et orientation"]],
  "Urgences pédiatriques": ["Prise en charge des urgences chez l’enfant.", ["Évaluation pédiatrique", "Soins urgents", "Surveillance et orientation"]],
  "Réanimation polyvalente": ["Soins continus pour les patients dont l’état nécessite un soutien spécialisé.", ["Surveillance rapprochée", "Assistance respiratoire", "Coordination du transfert"]],
  "Soins intensifs de cardiologie": ["Surveillance hospitalière des urgences et complications cardiaques.", ["Monitorage cardiaque", "Prise en charge des troubles du rythme", "Suivi après stabilisation"]],
  "Anesthésie-réanimation": ["Évaluation et accompagnement avant, pendant et après une intervention.", ["Consultation préanesthésique", "Anesthésie", "Surveillance en salle de réveil"]],
  "Consultations de médecine générale": ["Premier bilan de santé et orientation vers un spécialiste si nécessaire.", ["Consultation générale", "Prévention", "Suivi des maladies courantes"]],
  "Médecine interne": ["Évaluation des symptômes complexes et des maladies touchant plusieurs organes.", ["Bilan diagnostique", "Suivi des maladies systémiques", "Coordination entre spécialistes"]],
  "Cardiologie": ["Diagnostic et suivi des maladies du cœur et des vaisseaux.", ["Consultation cardiologique", "Électrocardiogramme et échocardiographie selon indication", "Suivi de l’insuffisance cardiaque"]],
  "Pneumologie et phtisiologie": ["Évaluation et suivi des maladies respiratoires.", ["Consultation respiratoire", "Explorations du souffle", "Suivi de l’asthme et de la tuberculose"]],
  "Gastro-entérologie et hépatologie": ["Prise en charge des maladies digestives et du foie.", ["Consultation digestive", "Bilan hépatique", "Orientation pour endoscopie"]],
  "Néphrologie et hémodialyse": ["Évaluation de la fonction rénale et accompagnement des patients atteints de maladie rénale.", ["Consultation de néphrologie", "Suivi de l’insuffisance rénale", "Hémodialyse sur indication"]],
  "Neurologie": ["Évaluation des troubles du système nerveux.", ["Consultation neurologique", "Suivi de l’épilepsie et des troubles du mouvement", "Suivi après un accident vasculaire cérébral"]],
  "Endocrinologie et diabétologie": ["Suivi du diabète et des troubles hormonaux.", ["Consultation de diabétologie", "Éducation thérapeutique", "Bilan thyroïdien et endocrinien"]],
  "Maladies infectieuses et tropicales": ["Diagnostic et suivi des infections, notamment celles rencontrées en milieu tropical.", ["Consultation infectiologique", "Bilan d’infection", "Suivi des traitements"]],
  "Dermatologie": ["Évaluation des affections de la peau, des cheveux et des ongles.", ["Consultation dermatologique", "Examen des lésions cutanées", "Suivi des dermatoses"]],
  "Rhumatologie": ["Prise en charge des maladies articulaires et osseuses.", ["Bilan des douleurs articulaires", "Suivi des rhumatismes inflammatoires", "Évaluation de l’ostéoporose"]],
  "Hématologie clinique": ["Évaluation et suivi des maladies du sang.", ["Bilan des anémies", "Suivi des troubles sanguins", "Coordination avec le laboratoire"]],
  "Oncologie médicale": ["Accompagnement des personnes atteintes de cancer, du bilan initial au suivi après traitement.", ["Consultations et bilan avant traitement", "Concertation pluridisciplinaire", "Traitements médicamenteux selon indication", "Soins de support et coordination du suivi"]],
  "Radiothérapie": ["Évaluation et suivi des patients pour lesquels un traitement par irradiation est envisagé.", ["Consultation d’indication", "Préparation et planification du traitement", "Suivi pendant et après les séances"]],
  "Psychiatrie et santé mentale": ["Évaluation et accompagnement des difficultés psychiques dans un cadre confidentiel.", ["Consultation psychiatrique", "Coordination avec les professionnels de santé mentale", "Suivi après hospitalisation"]],
  "Gériatrie": ["Évaluation et suivi des personnes âgées, en tenant compte de leur autonomie et de leurs besoins.", ["Bilan gériatrique", "Évaluation du risque de chute", "Coordination du retour à domicile"]],
  "Médecine physique et réadaptation": ["Récupération et maintien des capacités après une maladie, un accident ou une opération.", ["Bilan fonctionnel", "Programme de rééducation", "Appareillage et suivi"]],
  "Chirurgie générale et digestive": ["Évaluation des affections qui peuvent nécessiter une intervention chirurgicale digestive.", ["Consultation chirurgicale", "Préparation de l’intervention", "Suivi postopératoire"]],
  "Orthopédie et traumatologie": ["Prise en charge des traumatismes et des maladies des os et articulations.", ["Évaluation des fractures", "Consultation orthopédique", "Suivi et orientation en rééducation"]],
  "Neurochirurgie": ["Évaluation chirurgicale des affections du cerveau et de la colonne vertébrale.", ["Consultation spécialisée", "Bilan préopératoire", "Suivi après intervention"]],
  "Urologie et andrologie": ["Évaluation des maladies des voies urinaires et de l’appareil génital masculin.", ["Consultation urologique", "Bilan des troubles urinaires", "Suivi après traitement"]],
  "Chirurgie thoracique et cardio-vasculaire": ["Évaluation des affections du thorax, du cœur et des vaisseaux pouvant nécessiter une intervention.", ["Consultation spécialisée", "Bilan préopératoire", "Suivi postchirurgical"]],
  "Chirurgie pédiatrique": ["Prise en charge chirurgicale adaptée aux enfants et à leurs familles.", ["Consultation spécialisée", "Préparation avec l’anesthésie", "Suivi postopératoire"]],
  "Chirurgie plastique et brûlés": ["Évaluation des brûlures, plaies complexes et besoins de reconstruction.", ["Consultation de reconstruction", "Suivi des plaies", "Évaluation des cicatrices"]],
  "ORL et chirurgie cervico-faciale": ["Prise en charge des troubles de l’oreille, du nez, de la gorge et du cou.", ["Consultations ORL", "Bilan de l’audition", "Évaluation des troubles du nez, de la voix et de la déglutition", "Chirurgie et suivi selon indication"]],
  "Ophtalmologie": ["Dépistage, diagnostic et suivi des maladies des yeux et des troubles de la vision.", ["Examen de la vue et réfraction", "Bilan de cataracte et suivi après intervention", "Dépistage et suivi du glaucome", "Surveillance de la rétinopathie diabétique"]],
  "Stomatologie et maxillo-facial": ["Évaluation des affections de la bouche, du visage et des mâchoires.", ["Consultation spécialisée", "Bilan des lésions buccales", "Suivi des traumatismes de la face"]],
  "Odontologie": ["Prévention et soins des maladies dentaires et gingivales.", ["Bilan bucco-dentaire", "Soins conservateurs", "Conseils de prévention"]],
  "Bloc opératoire central": ["Organisation des interventions programmées ou urgentes par les équipes chirurgicales.", ["Accueil préopératoire", "Intervention et surveillance", "Transmission à l’équipe de réveil"]],
  "Gynécologie-obstétrique et maternité": ["Suivi de la santé gynécologique, de la grossesse, de l’accouchement et des suites de naissance.", ["Consultation gynécologique", "Suivi prénatal", "Accouchement et suivi postnatal"]],
  "Néonatologie": ["Soins et surveillance des nouveau-nés qui ont besoin d’une prise en charge spécialisée.", ["Évaluation du nouveau-né", "Suivi des prématurés", "Accompagnement des parents avant la sortie"]],
  "Pédiatrie": ["Soins et suivi de la santé des nourrissons, enfants et adolescents.", ["Consultations", "Surveillance de la croissance", "Orientation pour vaccination et nutrition"]],
  "Santé de la mère et de l'enfant (CPN, vaccination, PF)": ["Prévention et suivi de la mère et de l’enfant.", ["Consultations prénatales", "Vaccination", "Planification familiale"]],
  "Laboratoire de biologie médicale": ["Réalisation d’analyses biologiques sur prescription.", ["Accueil et prélèvement", "Analyses biologiques", "Transmission des résultats"]],
  "Anatomie pathologique": ["Analyse des prélèvements tissulaires et cellulaires pour préciser le diagnostic.", ["Réception des biopsies", "Analyse histologique et cytologique", "Compte rendu au prescripteur"]],
  "Banque de sang": ["Préparation et mise à disposition de produits sanguins pour les équipes soignantes.", ["Vérification des demandes", "Contrôles de compatibilité", "Délivrance et traçabilité"]],
  "Imagerie médicale": ["Examens permettant de visualiser les organes et de guider le diagnostic.", ["Radiographie et échographie", "Examens complémentaires sur indication", "Compte rendu au prescripteur"]],
  "Explorations fonctionnelles et endoscopies": ["Examens spécialisés pour étudier le fonctionnement de certains organes ou les visualiser.", ["Consultation de préparation", "Endoscopie ou exploration prescrite", "Compte rendu et consignes de suivi"]],
  "Pharmacie hospitalière": ["Délivrance de médicaments et accompagnement des traitements en lien avec les équipes soignantes.", ["Vérification des prescriptions", "Délivrance aux services", "Information sur le bon usage"]],
  "Stérilisation centrale": ["Préparation du matériel réutilisable pour les soins et les interventions.", ["Nettoyage et contrôle", "Conditionnement et stérilisation", "Traçabilité de la distribution"]],
  "Dépistage VIH, tuberculose et hépatites": ["Information et orientation pour le dépistage et le suivi des infections.", ["Conseil et dépistage", "Orientation vers les soins", "Suivi coordonné avec les programmes de santé"]],
  "Médecine du travail": ["Prévention et suivi de la santé au travail.", ["Visites de santé au travail", "Évaluation des risques professionnels", "Conseils d’aménagement du poste"]],
  "Hygiène hospitalière": ["Prévention des infections associées aux soins.", ["Conseils d’hygiène", "Surveillance et prévention des infections", "Accompagnement des équipes"]],
  "Service social": ["Accompagnement des patients et des familles dans les démarches sociales liées aux soins.", ["Évaluation des besoins", "Aide aux démarches de couverture", "Coordination des aides au retour à domicile"]],
  "Morgue": ["Accueil et accompagnement des familles dans les démarches liées au décès.", ["Information des familles", "Organisation de la remise du défunt", "Orientation pour les démarches administratives"]],
  "Ambulances": ["Coordination des transports sanitaires avec les équipes de soins.", ["Transport organisé par l’hôpital", "Transfert entre établissements", "Orientation auprès de la régulation"]],
  "Services techniques et biomédical": ["Entretien des installations et des équipements nécessaires aux soins.", ["Maintenance des équipements", "Sécurité des installations", "Remise en service du matériel"]],
  "Restauration": ["Préparation et distribution des repas dans l’hôpital.", ["Repas des patients", "Régimes prescrits", "Information sur les repas et les allergies"]],
  "Blanchisserie": ["Mise à disposition et entretien du linge hospitalier.", ["Collecte du linge utilisé", "Traitement du linge", "Distribution aux unités"]],
  "Informatique médicale": ["Support des outils numériques utilisés pour le parcours patient.", ["Assistance aux outils de l’hôpital", "Continuité des applications", "Protection de l’information"]],
  "Direction générale": ["Coordination des services et des projets de l’établissement.", ["Accueil des demandes institutionnelles", "Coordination des services", "Relations avec les partenaires"]],
  "Finances et comptabilité": ["Gestion administrative et financière de l’établissement.", ["Information sur les démarches de facturation", "Coordination avec la caisse centrale", "Suivi administratif des règlements"]],
  "Accueil, admissions et facturation": ["Orientation des visiteurs et accompagnement dans les formalités de prise en charge.", ["Information et orientation", "Admission et vérification des pièces", "Facturation et couverture"]],
  "Ressources humaines": ["Accompagnement administratif des professionnels de l’établissement.", ["Information sur le recrutement", "Accueil des nouveaux agents", "Orientation des demandes de personnel"]],
  "Qualité et gestion des risques": ["Amélioration des parcours et recueil des retours des patients et familles.", ["Réception des réclamations", "Suivi des retours d’expérience", "Amélioration de la sécurité des soins"]],

};

const departmentCodes = {
  urgences: ["URG", "URP", "REA", "USIC", "ANE"],
  medecine: ["CEX", "MI", "CAR", "PNE", "GAS", "NEP", "NEU", "END", "MIT", "DER", "RHU", "HEM", "ONC", "RTH", "PSY", "GER", "MPR"],
  chirurgie: ["CGD", "ORT", "NCH", "URO", "CCV", "CPE", "CPL", "ORL", "OPH", "SMF", "ODO", "BLOC"],
  mere: ["GYN", "NEO", "PED", "SMI"],
  plateau: ["LAB", "ANP", "BTS", "IMG", "EXP", "PHA", "STE"],
  publique: ["CDT", "MTR", "HYG", "SOC"],
  soutien: ["MOR", "AMB", "TEC", "RES", "BLA", "INF"],
  admin: ["DIR", "FIN", "ADM", "GRH", "QUA"],
} satisfies Record<Pole["key"], string[]>;

const diagnostics: Record<string, string[]> = {
  URG: ["Traumatismes récents", "Douleur aiguë ou malaise", "Difficultés respiratoires"],
  URP: ["Fièvre aiguë", "Traumatisme chez l’enfant", "Déshydratation"],
  REA: ["Insuffisance respiratoire aiguë", "Défaillance circulatoire", "Complications graves après intervention"],
  USIC: ["Syndromes coronariens aigus", "Troubles du rythme", "Insuffisance cardiaque aiguë"],
  ANE: ["Évaluation du risque anesthésique", "Bilan des antécédents avant intervention"],
  CEX: ["Bilan de symptômes courants", "Dépistage de l’hypertension et du diabète"],
  MI: ["Maladies auto-immunes", "Fièvres prolongées", "Troubles touchant plusieurs organes"],
  CAR: ["Hypertension", "Troubles du rythme", "Insuffisance cardiaque"],
  PNE: ["Asthme", "Tuberculose respiratoire", "Bronchopneumopathie chronique"],
  GAS: ["Troubles digestifs persistants", "Maladies du foie", "Reflux gastro-œsophagien"],
  NEP: ["Insuffisance rénale", "Anomalies urinaires", "Complications liées au diabète ou à l’hypertension"],
  NEU: ["Épilepsie", "Troubles du mouvement", "Séquelles d’AVC"],
  END: ["Diabète", "Troubles thyroïdiens", "Autres anomalies hormonales"],
  MIT: ["Infections tropicales", "Fièvres prolongées", "Complications infectieuses"],
  DER: ["Eczéma et psoriasis", "Infections de la peau", "Lésions cutanées suspectes"],
  RHU: ["Arthrites inflammatoires", "Arthrose", "Ostéoporose"],
  HEM: ["Anémies", "Troubles de la coagulation", "Anomalies de la numération sanguine"],
  ONC: ["Évaluation d’une tumeur suspectée", "Bilan d’extension en lien avec l’imagerie", "Interprétation des résultats anatomopathologiques"],
  RTH: ["Évaluation de l’indication de radiothérapie après bilan oncologique"],
  PSY: ["Troubles anxieux et de l’humeur", "Troubles psychotiques", "Évaluation des difficultés après une hospitalisation"],
  GER: ["Troubles de la mémoire", "Fragilité et perte d’autonomie", "Risque de chute"],
  MPR: ["Limitations fonctionnelles", "Séquelles neurologiques ou orthopédiques"],
  CGD: ["Hernies", "Affections de la vésicule biliaire", "Pathologies digestives chirurgicales"],
  ORT: ["Fractures et luxations", "Lésions articulaires", "Affections de l’appareil locomoteur"],
  NCH: ["Affections du cerveau ou du rachis nécessitant un avis chirurgical"],
  URO: ["Calculs urinaires", "Troubles de la prostate", "Difficultés urinaires"],
  CCV: ["Affections du thorax et des vaisseaux nécessitant un avis chirurgical"],
  CPE: ["Malformations et affections chirurgicales de l’enfant"],
  CPL: ["Évaluation des brûlures", "Plaies complexes", "Séquelles cicatricielles"],
  ORL: ["Troubles auditifs", "Otites et sinusites", "Troubles de la voix et de la déglutition"],
  OPH: ["Cataracte", "Glaucome", "Rétinopathie diabétique", "Troubles de la réfraction"],
  SMF: ["Traumatismes de la face", "Lésions de la bouche", "Affections des mâchoires"],
  ODO: ["Caries", "Maladies gingivales", "Douleurs bucco-dentaires"],
  GYN: ["Affections gynécologiques", "Évaluation des risques pendant la grossesse"],
  NEO: ["Prématurité", "Difficultés respiratoires ou alimentaires du nouveau-né"],
  PED: ["Affections courantes de l’enfant", "Troubles de la croissance", "Difficultés nutritionnelles"],
  SMI: ["Dépistages de la grossesse", "Surveillance prénatale et de la croissance"],
  LAB: ["Hématologie", "Biochimie", "Microbiologie selon la prescription"],
  ANP: ["Analyse de biopsies", "Identification des lésions tissulaires", "Études cytologiques"],
  IMG: ["Recherche de lésions traumatiques", "Bilan abdominal", "Exploration thoracique selon prescription"],
  EXP: ["Explorations du tube digestif", "Évaluation fonctionnelle sur prescription"],
  CDT: ["Dépistage du VIH", "Dépistage de la tuberculose", "Dépistage des hépatites"],
  MTR: ["Évaluation de l’aptitude professionnelle", "Bilan en lien avec les expositions au travail"],
};

export const slugOf = (name: string) => name.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase()
  .replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

export const publicServices = new Map<string, {
  name: ServiceName;
  pole: Pole;
  description: string;
  services: string[];
  head?: string;
  departmentCode: string;
  diagnostics: string[];
  hours?: string;
}>();

for (const pole of POLES) {
  for (const [index, name] of pole.services.entries()) {
    const presentation = presentations[name];
    if (!presentation) continue;
    const [description, services, head] = presentation;
    const departmentCode = departmentCodes[pole.key][index];
    publicServices.set(slugOf(name), {
      name, pole, description, services, head, departmentCode,
      diagnostics: diagnostics[departmentCode] ?? [],
      hours: ["URG", "URP"].includes(departmentCode) ? "Ouvert 24 h sur 24, 7 j sur 7." : undefined,
    });
  }
}

export function serviceHref(name: ServiceName) {
  const slug = slugOf(name);
  return publicServices.has(slug) ? `/bienvenue/services/${slug}` : undefined;
}


export function appointmentServiceSlug(value: unknown) {
  if (typeof value !== "string") return null;
  const service = publicServices.get(value);
  return service && ["medecine", "chirurgie", "mere", "plateau", "publique"].includes(service.pole.key) ? value : null;
}
