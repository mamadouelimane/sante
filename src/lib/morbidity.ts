import type { SupabaseClient } from "@supabase/supabase-js";
import type { Period } from "@/lib/reports";

export const AGE_BANDS = ["0-11 mois", "1-4 ans", "5-14 ans", "15-24 ans", "25-49 ans", "50 ans et +", "Âge inconnu"] as const;
type Band = (typeof AGE_BANDS)[number];

function band(birth: string | null, at: string): Band {
  if (!birth) return "Âge inconnu";
  const b = new Date(birth), d = new Date(at);
  const months = (d.getFullYear() - b.getFullYear()) * 12 + d.getMonth() - b.getMonth() - (d.getDate() < b.getDate() ? 1 : 0);
  if (months < 12) return "0-11 mois";
  const y = Math.floor(months / 12);
  return y < 5 ? "1-4 ans" : y < 15 ? "5-14 ans" : y < 25 ? "15-24 ans" : y < 50 ? "25-49 ans" : "50 ans et +";
}

export type MorbRow = { code: string; label: string; chapter: string; notifiable: boolean; total: number; F: number; M: number; bands: Record<Band, number>; principal: number };

/** Morbidité : nouveaux diagnostics codés sur la période (un patient compte une fois par code). */
export async function morbidity(supabase: SupabaseClient, p: Period, opts: { onlyNotifiable?: boolean } = {}) {
  let q = supabase.from("diagnoses")
    .select("code, rank, onset_date, patient_id, icd:icd10!inner(label, chapter, notifiable), patient:patients(sex, birth_date)")
    .gte("onset_date", p.du).lte("onset_date", p.au).neq("status", "errone").limit(50000);
  if (opts.onlyNotifiable) q = q.eq("icd.notifiable", true);
  const { data } = await q;
  type D = { code: string; rank: string; onset_date: string; patient_id: string; icd: { label: string; chapter: string; notifiable: boolean }; patient: { sex: string | null; birth_date: string | null } | null };
  const seen = new Set<string>();
  const m = new Map<string, MorbRow>();
  for (const d of (data ?? []) as unknown as D[]) {
    const key = `${d.patient_id}|${d.code}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const r = m.get(d.code) ?? { code: d.code, label: d.icd.label, chapter: d.icd.chapter, notifiable: d.icd.notifiable, total: 0, F: 0, M: 0, principal: 0,
      bands: Object.fromEntries(AGE_BANDS.map((b) => [b, 0])) as Record<Band, number> };
    r.total++;
    if (d.rank === "principal") r.principal++;
    if (d.patient?.sex === "F") r.F++; else if (d.patient?.sex === "M") r.M++;
    r.bands[band(d.patient?.birth_date ?? null, d.onset_date)]++;
    m.set(d.code, r);
  }
  const rows = [...m.values()].sort((a, b) => b.total - a.total || a.code.localeCompare(b.code));
  const chapters = new Map<string, number>();
  rows.forEach((r) => chapters.set(r.chapter, (chapters.get(r.chapter) ?? 0) + r.total));
  return { rows, chapters: [...chapters.entries()].sort((a, b) => b[1] - a[1]), total: rows.reduce((s, r) => s + r.total, 0) };
}

export function morbidityCsv(rows: MorbRow[]) {
  const esc = (s: string | number) => `"${String(s).replace(/"/g, '""')}"`;
  const head = ["Code CIM-10", "Libellé", "Chapitre", "Déclaration obligatoire", "Total", "Femmes", "Hommes", ...AGE_BANDS];
  return "﻿" + [head.join(";"), ...rows.map((r) => [esc(r.code), esc(r.label), r.chapter, r.notifiable ? "oui" : "non", r.total, r.F, r.M, ...AGE_BANDS.map((b) => r.bands[b])].join(";"))].join("\r\n");
}
