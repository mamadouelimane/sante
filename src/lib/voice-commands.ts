/**
 * Commandes vocales : la phrase dictée (transcrite par le service de dictée de l'établissement) devient une navigation.
 * Pas d'action d'écriture à la voix : la commande ouvre l'écran, l'agent vérifie et valide lui-même.
 */
export type VoiceAction =
  | { kind: "go"; href: string; label: string }
  | { kind: "theme" | "lock" | "help"; label: string }
  | { kind: "unknown"; heard: string };

const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[.,!?;:«»"']/g, " ").replace(/\s+/g, " ").trim();

/** `patient` : dossier ouvert à l'écran (pour « résultats », « constantes », « ordonnance »). `home` : file de l'espace. */
export function parseVoiceCommand(text: string, ctx: { home: string; patient?: string | null }): VoiceAction {
  const t = norm(text);
  const has = (...w: string[]) => w.some((x) => new RegExp(`\\b${x}\\b`).test(t));
  const search = /^(?:rechercher|recherche|cherche|chercher|trouve|trouver|ouvre le dossier de|dossier de|patient)\s+(.{2,})$/.exec(t);
  if (search) { const q = search[1].replace(/^(le |la |les |du |de |monsieur |madame |mme |m )/, "").trim(); return { kind: "go", href: `/patients?q=${encodeURIComponent(q)}`, label: `Recherche : ${q}` }; }
  const p = ctx.patient;
  if (has("ordonnance", "prescrire", "prescription")) return { kind: "go", href: p ? `/prescriptions/nouvelle?patient=${p}` : "/prescriptions/nouvelle", label: "Nouvelle ordonnance" };
  if (p && has("resultat", "resultats", "analyse", "analyses", "bilan")) return { kind: "go", href: `/patients/${p}#examens`, label: "Résultats du patient" };
  if (p && has("constante", "constantes", "tension", "temperature")) return { kind: "go", href: `/patients/${p}/courbes`, label: "Constantes du patient" };
  if (has("nouveau patient", "nouvelle patiente", "creer un patient", "enregistrer un patient")) return { kind: "go", href: "/patients/nouveau", label: "Nouveau patient" };
  if (has("ma file", "accueil", "ma liste", "file")) return { kind: "go", href: ctx.home, label: "Ma file" };
  if (has("patients", "patient")) return { kind: "go", href: "/patients", label: "Patients" };
  if (has("rendez vous", "agenda", "rdv")) return { kind: "go", href: "/rendez-vous", label: "Rendez-vous" };
  if (has("alertes", "alerte", "notifications", "notification")) return { kind: "go", href: "/notifications", label: "Alertes" };
  if (has("lits", "lit", "plan des lits")) return { kind: "go", href: "/lits", label: "Plan des lits" };
  if (has("laboratoire", "labo")) return { kind: "go", href: "/labo", label: "Laboratoire" };
  if (has("pharmacie")) return { kind: "go", href: "/pharmacie", label: "Pharmacie" };
  if (has("factures", "facture", "caisse")) return { kind: "go", href: "/factures", label: "Factures" };
  if (has("mode nuit", "nuit", "mode jour", "jour", "clair")) return { kind: "theme", label: "Clair / nuit" };
  if (has("verrouiller", "verrouille", "bloquer le poste")) return { kind: "lock", label: "Verrouiller le poste" };
  if (has("aide", "raccourcis", "commandes")) return { kind: "help", label: "Aide" };
  return { kind: "unknown", heard: text.trim() };
}

export const VOICE_EXAMPLES = ["« Ma file »", "« Rechercher Diallo »", "« Nouveau patient »", "« Ordonnance »", "« Résultats »", "« Constantes »", "« Alertes »", "« Mode nuit »", "« Verrouiller »"];
