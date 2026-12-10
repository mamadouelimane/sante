export const CRISIS_ENTRY_TYPES = {
  info: "Information", decision: "Décision", action: "Action", alerte: "Alerte", communication: "Communication",
};

export type CrisisContext = { eventId: string; eventCode: string; clinicId: string; authorId: string };
export type CrisisEntry = CrisisContext & { id: string; at: string; kind: string; entry: string };

const CONTEXT = "gs-crisis-context";
const PREFIX = "gs-crisis-entry:";
const key = (item: CrisisEntry) => PREFIX + item.id;

export function crisisContext(): CrisisContext | null {
  return JSON.parse(localStorage.getItem(CONTEXT) ?? "null");
}

export function prepareCrisisContext(context: CrisisContext) {
  localStorage.setItem(CONTEXT, JSON.stringify(context));
}

export function crisisEntries(context: CrisisContext) {
  const entries: CrisisEntry[] = [];
  for (let i = 0; i < localStorage.length; i++) {
    const name = localStorage.key(i);
    if (!name?.startsWith(PREFIX)) continue;
    const item = JSON.parse(localStorage.getItem(name) ?? "null") as CrisisEntry | null;
    if (item && item.authorId === context.authorId && item.clinicId === context.clinicId) entries.push(item);
  }
  return entries.sort((a, b) => a.at.localeCompare(b.at));
}

export function saveCrisisEntry(item: CrisisEntry) {
  localStorage.setItem(key(item), JSON.stringify(item));
}

export async function syncCrisisEntries(context: CrisisContext) {
  const entries = crisisEntries(context).slice(0, 30);
  if (!entries.length) return { accepted: 0, error: "" };
  const response = await fetch("/api/offline/plan-blanc", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ entries }), redirect: "error",
  });
  if (!response.ok) return { accepted: 0, error: "Reconnexion avec le compte qui a préparé le plan blanc requise." };
  const result = await response.json() as { accepted: string[]; rejected: { id: string; error: string }[] };
  const confirmed = new Set(result.accepted);
  for (const item of entries) if (confirmed.has(item.id)) localStorage.removeItem(key(item));
  return { accepted: confirmed.size, error: result.rejected[0]?.error ?? "" };
}
