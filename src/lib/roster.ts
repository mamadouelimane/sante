// Outils du planning : semaines du lundi au dimanche, heure de Dakar (UTC+0).
export const DAYS = ["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"];
export function mondayOf(d: string) {
  const t = new Date(`${d}T00:00:00Z`);
  t.setUTCDate(t.getUTCDate() - ((t.getUTCDay() + 6) % 7));
  return t.toISOString().slice(0, 10);
}
export const addDays = (d: string, n: number) => { const t = new Date(`${d}T00:00:00Z`); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
export const weekDays = (monday: string) => Array.from({ length: 7 }, (_, i) => addDays(monday, i));
export const dm = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;
export const hhmm = (iso: string) => new Date(iso).toISOString().slice(11, 16);
export type ShiftType = { id: string; code: string; label: string; start_time: string; hours: number; on_call: boolean; color: string; active: boolean };
