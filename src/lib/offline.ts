// Saisie hors ligne : la liste des patients hospitalisés est gardée sur l'appareil lors de la
// dernière consultation en ligne ; les constantes saisies sans réseau sont mises en file d'attente
// puis envoyées automatiquement au retour de la connexion.
export type OfflinePatient = { admissionId: string; patientId: string; name: string; file: string; bed: string; ward: string; allergies: string[] };
export type QueuedVitals = { uid: string; admissionId: string; patientId: string; takenAt: string; sys?: number; dia?: number; hr?: number; rr?: number; spo2?: number; temp?: number; consciousness?: string; notes?: string };

const PK = "gs-offline-patients", QK = "gs-offline-queue";
const read = <T,>(k: string, d: T): T => { try { return JSON.parse(localStorage.getItem(k) ?? "") as T; } catch { return d; } };
const write = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* stockage indisponible */ } };

export const offline = {
  patients: () => read<{ at: string; list: OfflinePatient[] }>(PK, { at: "", list: [] }),
  savePatients: (list: OfflinePatient[]) => write(PK, { at: new Date().toISOString(), list }),
  queue: () => read<QueuedVitals[]>(QK, []),
  push: (v: QueuedVitals) => write(QK, [...read<QueuedVitals[]>(QK, []), v]),
  setQueue: (q: QueuedVitals[]) => write(QK, q),
  // la file d'attente est conservée : des saisies non envoyées ne doivent jamais être perdues
  clearAll: () => { try { localStorage.removeItem(PK); } catch { /* rien */ } },
};

/** Envoie la file d'attente ; renvoie le nombre d'éléments envoyés. */
export async function syncQueue(): Promise<{ sent: number; left: number; error?: string }> {
  const q = offline.queue();
  if (!q.length) return { sent: 0, left: 0 };
  try {
    const r = await fetch("/api/offline/sync", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ vitals: q }) });
    if (!r.ok) return { sent: 0, left: q.length, error: r.status === 401 ? "Reconnectez-vous pour envoyer les saisies." : `Erreur ${r.status}` };
    const { accepted } = (await r.json()) as { accepted: string[] };
    const left = q.filter((v) => !accepted.includes(v.uid));
    offline.setQueue(left);
    return { sent: accepted.length, left: left.length };
  } catch {
    return { sent: 0, left: q.length };
  }
}
