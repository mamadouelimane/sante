import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, PageHeader, Stat, Table, Td } from "@/components/ui";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, fullName } from "@/lib/format";

export const metadata = { title: "Dépistage de la rétinopathie diabétique" };
export const dynamic = "force-dynamic";
const STAGE: Record<string, { label: string; tone: "ok" | "warn" | "danger" }> = {
  aucune: { label: "Pas de rétinopathie", tone: "ok" }, legere: { label: "Légère", tone: "ok" }, moderee: { label: "Modérée", tone: "warn" },
  severe: { label: "Sévère", tone: "danger" }, proliferante: { label: "Proliférante", tone: "danger" }, oedeme_maculaire: { label: "Œdème maculaire", tone: "danger" },
};

/** Patients diabétiques : fond d'œil fait dans l'année ou à programmer. */
export default async function Page({ params }: { params: Promise<{ code: string }> }) {
  await requireRole(["admin", "medecin", "infirmier"]);
  if ((await params).code !== "OPH") notFound();
  const supabase = await createClient();
  const { data: dx } = await supabase.from("diagnoses").select("patient_id, code, patient:patients(id, first_name, last_name, file_number, phone, deceased_at)").or("code.like.E10%,code.like.E11%,code.like.E12%,code.like.E13%,code.like.E14%").neq("status", "errone").limit(2000);
  const patients = new Map<string, { id: string; first_name: string; last_name: string; file_number: string; phone: string | null }>();
  for (const d of dx ?? []) { const p = d.patient as unknown as { id: string; first_name: string; last_name: string; file_number: string; phone: string | null; deceased_at: string | null } | null; if (p && !p.deceased_at) patients.set(p.id, p); }
  const ids = [...patients.keys()];
  const { data: ex } = ids.length ? await supabase.from("specialty_exams").select("patient_id, created_at, data").eq("form", "oph_examen").in("patient_id", ids).order("created_at", { ascending: false }) : { data: [] };
  const year = Date.now() - 365 * 864e5;
  const rows = ids.map((id) => {
    const last = (ex ?? []).find((e) => e.patient_id === id && (e.data as Record<string, unknown>).retinopathie);
    return { p: patients.get(id)!, last, due: !last || +new Date(last.created_at) < year };
  }).sort((a, b) => Number(b.due) - Number(a.due) || fullName(a.p).localeCompare(fullName(b.p)));
  const ok = rows.filter((r) => !r.due).length;
  const severe = rows.filter((r) => r.last && ["severe", "proliferante", "oedeme_maculaire"].includes(String((r.last.data as Record<string, unknown>).retinopathie))).length;
  return (
    <>
      <PageHeader title="Dépistage de la rétinopathie diabétique" subtitle="Un fond d'œil par an pour chaque patient diabétique ; les formes menaçantes sont traitées sans délai"
        actions={<Link className="text-sm text-primary" href="/services-cliniques/OPH">← Ophtalmologie</Link>} />
      <div className="mb-6 grid gap-4 sm:grid-cols-3" data-retino={`${rows.length}|${ok}`}>
        <Stat label="Patients diabétiques" value={rows.length} hint="Diagnostic E10 à E14 au dossier" />
        <Stat label="Fond d'œil dans l'année" value={rows.length ? `${Math.round((ok / rows.length) * 100)} %` : "—"} hint={`${ok} patient(s)`} />
        <Stat label="Rétinopathie menaçante" value={severe} hint="Au dernier examen" />
      </div>
      <Table head={["Patient", "Téléphone", "Dernier fond d'œil", "Résultat", ""]} empty="Aucun patient diabétique au dossier.">
        {rows.map(({ p, last, due }) => { const st = last ? String((last.data as Record<string, unknown>).retinopathie) : null; return (
          <tr key={p.id} data-retino-patient={due ? "a_faire" : "a_jour"}>
            <Td><Link className="font-semibold text-primary" href={`/patients/${p.id}`}>{fullName(p)}</Link> <span className="text-xs text-muted">{p.file_number}</span></Td>
            <Td>{p.phone ?? "—"}</Td><Td>{last ? dateFr(last.created_at) : "Jamais"}</Td>
            <Td>{st && STAGE[st] ? <Badge tone={STAGE[st].tone}>{STAGE[st].label}</Badge> : "—"}</Td>
            <Td>{due ? <Badge tone="warn">À programmer</Badge> : <Badge tone="ok">À jour</Badge>}</Td>
          </tr>
        ); })}
      </Table>
      <p className="mt-2 text-xs text-muted">Le résultat vient du champ « Rétinopathie » de l&apos;examen ophtalmologique. Pour convoquer un patient, donnez-lui un rendez-vous depuis son dossier.</p>
    </>
  );
}
