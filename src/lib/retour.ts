// Saisie ouverte depuis le dossier patient (panneau latéral) : après l'enregistrement on revient au dossier,
// et une erreur réaffiche le formulaire en gardant ce retour. Ouverte ailleurs, la saisie garde son parcours habituel.
export const RETOUR_DOSSIER = "dossier";
export const fromDossier = (f: FormData) => f.get("retour") === RETOUR_DOSSIER;
/** adresse de réaffichage du formulaire : dans le panneau du dossier (/patients/<id>/nouvelle/<type>?…) si la saisie en vient */
export const retryUrl = (f: FormData, patientId: string | null | undefined, url: string) =>
  fromDossier(f) && patientId ? url.replace(/^\/([a-z-]+)\/nouvelle\?/, `/patients/${patientId}/nouvelle/$1?`) : url;
/** destination après succès : le dossier (message `ok`) si la saisie vient du dossier, sinon `fallback` */
export const afterSave = (f: FormData, patientId: string, ok: string, fallback: string) =>
  fromDossier(f) ? `/patients/${patientId}?ok=${ok}` : fallback;
