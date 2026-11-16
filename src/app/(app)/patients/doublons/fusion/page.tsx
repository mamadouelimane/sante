import { notFound } from "next/navigation";
import { Card, Field, Input, LinkButton, Notice, PageHeader } from "@/components/ui";
import { Submit } from "@/components/submit";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr } from "@/lib/format";
import { mergePatients } from "../../duplicates";

export const metadata = { title: "Fusion de dossiers" };

const ROWS: [string, string][] = [["file_number", "N° de dossier"], ["legacy_number", "Ancien n°"], ["first_name", "Prénom"], ["last_name", "Nom"], ["sex", "Sexe"], ["birth_date", "Naissance"],
  ["phone", "Téléphone"], ["nin", "NIN"], ["address", "Adresse"], ["blood_group", "Groupe sanguin"], ["allergies", "Allergies"], ["conditions", "Antécédents"], ["created_at", "Créé le"]];

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requireRole(["admin"]);
  const sp = await searchParams;
  const supabase = await createClient();
  const { data: pats } = await supabase.from("patients").select("*").in("id", [sp.a ?? "", sp.b ?? ""].filter((x) => /^[0-9a-f-]{36}$/.test(x)));
  if (!pats || pats.length !== 2) notFound();
  const [a, b] = sp.a === pats[0].id ? pats : [pats[1], pats[0]];
  const counts = async (id: string) => {
    const tables = ["opd_visits", "admissions", "invoices", "lab_orders", "prescriptions", "diagnoses"] as const;
    const r = await Promise.all(tables.map((t) => supabase.from(t).select("id", { count: "exact", head: true }).eq("patient_id", id)));
    return tables.map((t, i) => [t, r[i].count ?? 0] as const);
  };
  const [ca, cb] = await Promise.all([counts(a.id), counts(b.id)]);
  const LABEL: Record<string, string> = { opd_visits: "Consultations", admissions: "Hospitalisations", invoices: "Factures", lab_orders: "Examens", prescriptions: "Ordonnances", diagnoses: "Diagnostics" };
  const show = (p: Record<string, unknown>, k: string) => {
    const v = p[k];
    if (Array.isArray(v)) return v.join(", ") || "—";
    if (k === "birth_date" || k === "created_at") return v ? dateFr(String(v)) : "—";
    return v ? String(v) : "—";
  };
  // par défaut on garde le dossier le plus ancien
  const keepDefault = new Date(a.created_at) <= new Date(b.created_at) ? a.id : b.id;

  return (
    <>
      <PageHeader title="Fusionner deux dossiers" subtitle="Toutes les consultations, hospitalisations, factures, examens et ordonnances passent sur le dossier conservé. L'autre dossier est supprimé, sa copie est archivée."
        actions={<LinkButton variant="secondary" href="/patients/doublons">← Doublons</LinkButton>} />
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      <form action={mergePatients} className="flex flex-col gap-6">
        <div className="overflow-x-auto rounded-xl border border-line bg-white">
          <table className="w-full text-sm">
            <thead><tr className="border-b border-line text-left"><th className="p-3"></th>
              {[a, b].map((p) => (
                <th key={p.id} className="p-3">
                  <label className="flex items-center gap-2 font-semibold">
                    <input type="radio" name="keep" value={p.id} defaultChecked={p.id === keepDefault} required className="h-4 w-4 accent-[var(--color-primary)]" />
                    Conserver ce dossier
                  </label>
                </th>
              ))}
            </tr></thead>
            <tbody>
              {ROWS.map(([k, l]) => (
                <tr key={k} className={`border-b border-line ${show(a, k) !== show(b, k) ? "bg-warn-soft/60" : ""}`}>
                  <td className="p-3 text-muted">{l}</td><td className="p-3">{show(a, k)}</td><td className="p-3">{show(b, k)}</td>
                </tr>
              ))}
              {ca.map(([t, n], i) => (
                <tr key={t} className="border-b border-line"><td className="p-3 text-muted">{LABEL[t]}</td><td className="p-3 tabular-nums">{n}</td><td className="p-3 tabular-nums">{cb[i][1]}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
        <MergeDrop a={a.id} b={b.id} />
        <Card>
          <div className="flex flex-col gap-3">
            <Notice tone="warn">Les informations manquantes du dossier conservé (téléphone, NIN, naissance…) sont complétées par l&apos;autre ; allergies et antécédents sont réunis. Opération enregistrée dans le journal, non réversible automatiquement.</Notice>
            <Field label="Motif de la fusion *"><Input name="reason" required placeholder="Même personne : même NIN / même mère / vérifié avec le patient…" /></Field>
            <div><Submit variant="danger">Fusionner les deux dossiers</Submit></div>
          </div>
        </Card>
      </form>
    </>
  );
}

/** Le dossier non coché est celui qui disparaît : calculé côté navigateur. */
function MergeDrop({ a, b }: { a: string; b: string }) {
  return (
    <>
      <input type="hidden" name="pair" value={`${a},${b}`} />
    </>
  );
}
