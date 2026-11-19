import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, Card, Field, Input, Notice, PageHeader, Table, Td, Textarea, cx } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, dateTimeFr, fullName, todayISO } from "@/lib/format";
import { DOC_KIND, DOC_WITH_DATES, template } from "@/lib/documents";
import { VACCINES } from "@/lib/vaccines";
import { createDocument } from "../../dossier-actions";

export const metadata = { title: "Documents médicaux" };

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "medecin", "infirmier", "accueil"]);
  const { id } = await params;
  const sp = await searchParams;
  const supabase = await createClient();
  const kind = DOC_KIND[sp.type] ? sp.type : null;
  const [{ data: p }, { data: docs }, { data: vac }] = await Promise.all([
    supabase.from("patients").select("id, first_name, last_name, file_number, sex, birth_date").eq("id", id).maybeSingle(),
    supabase.from("medical_documents").select("id, number, kind, title, issued_at, author_name, start_date, end_date, cancelled_at").eq("patient_id", id).order("issued_at", { ascending: false }),
    kind === "certificat_vaccination" ? supabase.from("vaccinations").select("vaccine, dose, given_on").eq("patient_id", id).order("given_on") : Promise.resolve({ data: [] as { vaccine: string; dose: number; given_on: string }[] }),
  ]);
  if (!p) notFound();
  const { data: stay } = kind === "attestation_hospitalisation"
    ? await supabase.from("admissions").select("admitted_at, discharged_at").eq("patient_id", id).order("admitted_at", { ascending: false }).limit(1).maybeSingle()
    : { data: null };
  const write = can(staff, ["admin", "medecin"]);
  const vaccines = (vac ?? []).map((v) => `- ${VACCINES[v.vaccine] ?? v.vaccine}, dose ${v.dose} : ${dateFr(v.given_on)}`);

  return (
    <>
      <PageHeader title={`Documents médicaux — ${fullName(p)}`} subtitle={p.file_number}
        actions={<Link className="text-sm text-primary" href={`/patients/${id}`}>← Dossier</Link>} />
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      <div className="grid gap-6 lg:grid-cols-3">
        <Card title="Documents délivrés" className={write ? "lg:col-span-1" : "lg:col-span-3"}>
          <Table head={["N°", "Document", "Date"]} empty="Aucun document.">
            {(docs ?? []).map((d) => (
              <tr key={d.id} data-doc={d.kind}>
                <Td><Link className="font-semibold text-primary" href={`/documents/${d.id}`}>{d.number}</Link></Td>
                <Td>{d.title}{d.cancelled_at && <div><Badge tone="danger">Annulé</Badge></div>}<div className="text-xs text-muted">{d.author_name}</div></Td>
                <Td>{dateTimeFr(d.issued_at)}</Td>
              </tr>
            ))}
          </Table>
        </Card>
        {write && (
          <Card title="Rédiger un document" className="lg:col-span-2">
            <div className="mb-4 flex flex-wrap gap-2">
              {Object.entries(DOC_KIND).map(([k, v]) => (
                <Link key={k} href={`/patients/${id}/documents?type=${k}`} className={cx("rounded-full border px-3 py-1 text-sm", kind === k ? "border-primary bg-primary-soft text-primary" : "border-line text-muted hover:text-ink")}>{v}</Link>
              ))}
            </div>
            {kind ? (
              <form action={createDocument.bind(null, id)} className="flex flex-col gap-3">
                <input type="hidden" name="kind" value={kind} />
                <Field label="Titre"><Input name="title" required defaultValue={DOC_KIND[kind]} /></Field>
                {DOC_WITH_DATES[kind] && <div className="grid gap-3 sm:grid-cols-2">
                  <Field label={DOC_WITH_DATES[kind][0]}><Input type="date" name="start_date" required defaultValue={kind === "attestation_hospitalisation" ? stay?.admitted_at?.slice(0, 10) ?? todayISO() : todayISO()} /></Field>
                  <Field label={DOC_WITH_DATES[kind][1]}><Input type="date" name="end_date" required defaultValue={kind === "attestation_hospitalisation" ? stay?.discharged_at?.slice(0, 10) ?? "" : ""} /></Field>
                </div>}
                {kind === "courrier" && <Field label="Destinataire"><Input name="recipient" required placeholder="Dr Ba, service de cardiologie, Hôpital Principal" /></Field>}
                <Field label="Contenu" hint="Le document délivré ne se modifie plus : en cas d'erreur, il s'annule et se refait."><Textarea name="body" rows={12} required defaultValue={template(kind, p, staff.full_name, { vaccines })} /></Field>
                <Submit>Délivrer le document</Submit>
              </form>
            ) : <p className="text-sm text-muted">Choisissez le type de document : un modèle pré-rempli s&apos;affiche.</p>}
          </Card>
        )}
      </div>
    </>
  );
}
