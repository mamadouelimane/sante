// Interrogation multicritère des lignes d'écriture (compte, tiers, journal, période, montant, libellé, lettrage, service).
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type DB = any;
export type Criteria = { du: string; au: string; compte?: string; tiers?: string; journal?: string; min?: number; max?: number; texte?: string; statut?: string; lettrage?: string; service?: string; sens?: string };
export type ILine = { id: string; account: string; label: string | null; debit: number; credit: number; partner: string | null; lettrage: string | null;
  department: { code: string | null; name: string } | null; entry: { id: string; number: string | null; journal: string; entry_date: string; label: string; status: string } };

export function criteria(sp: Record<string, string>, du: string, au: string): Criteria {
  const int = (v?: string) => (v && /^\d+$/.test(v.replace(/\s/g, "")) ? Number(v.replace(/\s/g, "")) : undefined);
  return { du, au, compte: /^\d{1,8}$/.test(sp.compte ?? "") ? sp.compte : undefined, tiers: sp.tiers?.trim().split(" ")[0] || undefined, journal: sp.journal || undefined,
    min: int(sp.min), max: int(sp.max), texte: sp.texte?.trim() || undefined, statut: ["validee", "brouillon"].includes(sp.statut) ? sp.statut : undefined,
    lettrage: ["oui", "non"].includes(sp.lettrage) ? sp.lettrage : undefined, service: sp.service || undefined, sens: ["debit", "credit"].includes(sp.sens) ? sp.sens : undefined };
}

export async function searchLines(db: DB, c: Criteria, limit = 2000): Promise<{ lines: ILine[]; truncated: boolean; tiersUnknown: boolean }> {
  let tiersId: string | null = null;
  if (c.tiers) {
    const { data: t } = await db.from("third_parties").select("id").eq("code", c.tiers.toUpperCase()).maybeSingle();
    if (!t) return { lines: [], truncated: false, tiersUnknown: true };
    tiersId = t.id;
  }
  let q = db.from("entry_lines").select("id, account, label, debit, credit, partner, lettrage, department:departments(code, name), entry:journal_entries!inner(id, number, journal, entry_date, label, status)")
    .gte("entry.entry_date", c.du).lte("entry.entry_date", c.au);
  if (c.compte) q = q.like("account", `${c.compte}%`);
  if (tiersId) q = q.eq("third_party_id", tiersId);
  if (c.journal) q = q.eq("entry.journal", c.journal);
  if (c.statut) q = q.eq("entry.status", c.statut);
  if (c.lettrage === "oui") q = q.not("lettrage", "is", null);
  if (c.lettrage === "non") q = q.is("lettrage", null);
  if (c.service) q = q.eq("department_id", c.service);
  if (c.sens === "debit") q = q.gt("debit", 0);
  if (c.sens === "credit") q = q.gt("credit", 0);
  if (c.max !== undefined) q = q.lte("debit", c.max).lte("credit", c.max);
  if (c.texte) {
    const t = c.texte.replace(/[%,()*"]/g, " ").trim();
    const { data: es } = await db.from("journal_entries").select("id").or(`label.ilike.%${t}%,number.ilike.%${t}%`).gte("entry_date", c.du).lte("entry_date", c.au).limit(300);
    const ids = ((es ?? []) as { id: string }[]).map((e) => e.id);
    q = q.or([`label.ilike.%${t}%`, `partner.ilike.%${t}%`, ...(ids.length ? [`entry_id.in.(${ids.join(",")})`] : [])].join(","));
  }
  const { data } = await q.limit(limit + 1);
  let lines = (data ?? []) as unknown as ILine[];
  if (c.min !== undefined) lines = lines.filter((l) => Math.max(Number(l.debit), Number(l.credit)) >= c.min!);
  const truncated = lines.length > limit;
  lines = lines.slice(0, limit).sort((a, b) => a.entry.entry_date.localeCompare(b.entry.entry_date) || (a.entry.number ?? "").localeCompare(b.entry.number ?? ""));
  return { lines, truncated, tiersUnknown: false };
}
