import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, Card, Field, Input, Notice, PageHeader, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, getStaff } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, dateTimeFr, fullName } from "@/lib/format";
import { ARCHIVISTS, CATEGORY, FINAL_ACTION, LOAN_STATUS, MEDIUM, SOURCE, TRIGGER, UNIT_STATUS } from "@/lib/archives";
import { ArchivesNav } from "../../nav";
import { UnitFields } from "../unit-fields";
import { requestLoan, saveUnit, setHold, uploadScan } from "../../actions";

export const metadata = { title: "Unité d'archives" };
const OK: Record<string, string> = { creee: "Unité enregistrée.", enregistree: "Description enregistrée.", piece: "Pièce numérisée ajoutée (empreinte calculée).", gel: "Unité gelée : elle ne peut plus être éliminée.",
  degel: "Gel levé.", demande: "Demande transmise au service des archives.", depose: "Document archivé : copie et empreinte figées.", verification: "" };

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  const staff = await getStaff();
  const archivist = can(staff, ARCHIVISTS);
  const { id } = await params; const sp = await searchParams;
  const supabase = await createClient();
  const { data: u } = await supabase.from("archive_units").select("*, series:archive_series(code, title, category, retention_years, trigger, final_action, legal_basis), location:archive_locations(code, label), department:departments(name), patient:patients(id, first_name, last_name, file_number)").eq("id", id).maybeSingle();
  if (!u) notFound();
  const [{ data: files }, { data: loans }, { data: log }, { data: verify }, { data: series }, { data: deps }, { data: locs }, { data: me }] = await Promise.all([
    supabase.from("archive_files").select("id, file_name, mime, size, sha256, uploaded_at").eq("unit_id", id).order("uploaded_at"),
    supabase.from("archive_loans").select("id, status, reason, requested_at, due_on, out_at, returned_at, borrower:profiles!archive_loans_borrower_id_fkey(full_name)").eq("unit_id", id).order("requested_at", { ascending: false }),
    supabase.from("archive_log").select("id, at, action, note, user:profiles(full_name)").eq("unit_id", id).order("at", { ascending: false }).limit(30),
    sp.verifier ? supabase.rpc("archive_verify", { p_unit: id }) : Promise.resolve({ data: null }),
    supabase.from("archive_series").select("id, code, title").eq("active", true).order("code"),
    supabase.from("departments").select("id, name").eq("active", true).order("name"),
    archivist ? supabase.from("archive_locations").select("id, code, label").eq("active", true).order("code") : Promise.resolve({ data: [] }),
    supabase.from("profiles").select("department_id").eq("id", staff.id).maybeSingle(),
  ]);
  const s = u.series as unknown as { code: string; title: string; category: string; retention_years: number; trigger: string; final_action: string; legal_basis: string | null };
  const p = u.patient as unknown as { id: string; first_name: string; last_name: string; file_number: string } | null;
  const editable = u.status !== "elimine" && (archivist || (u.status === "en_service" && u.department_id === me?.department_id));
  const openLoan = (loans ?? []).find((l) => ["demande", "sorti"].includes(l.status));
  const vr = verify as { file_id: string; file_name: string; ok: boolean }[] | null;
  return (
    <>
      <PageHeader title={u.title} subtitle={`Cote ${u.number} · ${s.code} · ${s.title}`} />
      <ArchivesNav current="/archives" archivist={archivist} />
      {sp.ok && OK[sp.ok] && <Notice tone="ok">{OK[sp.ok]}</Notice>}
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      {vr && <Notice tone={vr.every((v) => v.ok) ? "ok" : "danger"}><span data-integrity={vr.every((v) => v.ok) ? "ok" : "ko"}>{vr.length === 0 ? "Aucune pièce à vérifier." : vr.every((v) => v.ok) ? `Intégrité vérifiée : ${vr.length} pièce(s) identique(s) à leur dépôt.` : `Altération détectée : ${vr.filter((v) => !v.ok).map((v) => v.file_name).join(", ")}.`}</span></Notice>}
      {u.legal_hold && <Notice tone="danger">Unité gelée{u.hold_reason ? ` : ${u.hold_reason}` : ""}. Elle ne peut pas être éliminée.</Notice>}
      <div className="mb-4 flex flex-wrap items-center gap-2" data-unit-status={u.status}>
        <Badge tone={UNIT_STATUS[u.status].tone}>{UNIT_STATUS[u.status].label}</Badge><Badge tone="neutral">{MEDIUM[u.medium]}</Badge>
        {u.source_type && <Badge tone="info">Archive électronique · {SOURCE[u.source_type]}</Badge>}
        {p && <span className="text-sm">Dossier de <Link className="font-semibold text-primary" href={`/patients/${p.id}`}>{fullName(p)}</Link> ({p.file_number})</span>}
      </div>
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <div className="flex flex-col gap-6">
          {editable && !u.source_type ? (
            <form action={saveUnit.bind(null, id)} data-unit-edit><Card title="Description"><UnitFields u={u} series={series ?? []} deps={deps ?? []} locs={(locs ?? []) as { id: string; code: string; label: string }[]} archivist={archivist} patientLabel={p?.file_number} />
              <div className="mt-3"><Submit variant="secondary">Enregistrer</Submit></div></Card></form>
          ) : (
            <Card title="Description">
              <dl className="grid gap-2 text-sm sm:grid-cols-2">
                <div><dt className="text-muted">Service producteur</dt><dd>{(u.department as { name: string } | null)?.name ?? "—"}</dd></div>
                <div><dt className="text-muted">Dates extrêmes</dt><dd>{u.date_from ? dateFr(u.date_from) : "—"} – {u.date_to ? dateFr(u.date_to) : "—"}</dd></div>
                <div><dt className="text-muted">Localisation</dt><dd>{(u.location as { code: string; label: string } | null)?.label ?? "—"}{u.box ? ` · boîte ${u.box}` : ""}</dd></div>
                {u.content_hash && <div className="sm:col-span-2"><dt className="text-muted">Empreinte SHA-256 du document</dt><dd className="break-all font-mono text-xs">{u.content_hash}</dd></div>}
                {u.description && <div className="sm:col-span-2"><dt className="text-muted">Description</dt><dd>{u.description}</dd></div>}
              </dl>
            </Card>)}
          <Card title="Pièces numérisées et documents" actions={(files ?? []).length > 0 ? <Link className="text-sm font-semibold text-primary" href={`?verifier=1`} data-verify>Vérifier l&apos;intégrité</Link> : undefined}>
            <Table head={["Pièce", "Taille", "Empreinte", "Déposée"]} empty="Aucune pièce.">
              {(files ?? []).map((f) => (
                <tr key={f.id} data-file={f.file_name}>
                  <Td>{u.status === "elimine" ? f.file_name : <a className="text-primary underline" href={`/api/archives/fichiers/${f.id}`} target="_blank" rel="noreferrer">{f.file_name}</a>}</Td>
                  <Td className="text-sm">{Math.ceil(f.size / 1024)} Ko</Td><Td className="font-mono text-xs">{f.sha256.slice(0, 16)}…</Td><Td className="text-sm">{dateFr(f.uploaded_at)}</Td>
                </tr>))}
            </Table>
            {editable && u.status !== "elimine" && (
              <form action={uploadScan.bind(null, id)} className="mt-3 flex flex-wrap items-center gap-2" data-scan-form>
                <Input type="file" name="file" accept="application/pdf,image/jpeg,image/png,image/tiff,image/webp" required className="max-w-xs" aria-label="Pièce numérisée" />
                <Submit variant="secondary">Ajouter la pièce</Submit><span className="text-xs text-muted">PDF ou image, 4 Mo maximum.</span>
              </form>)}
          </Card>
          <Card title="Historique">
            <ol className="space-y-1 text-sm" data-unit-log>{((log ?? []) as unknown as { id: number; at: string; action: string; note: string | null; user: { full_name: string } | null }[]).map((l) =>
              <li key={l.id}><span className="text-muted">{dateTimeFr(l.at)}</span> · {l.action}{l.user ? ` · ${l.user.full_name}` : ""}{l.note ? <span className="text-xs italic text-muted"> « {l.note} »</span> : null}</li>)}</ol>
            {!archivist && <p className="text-xs text-muted">L&apos;historique complet est tenu par le service des archives.</p>}
          </Card>
        </div>
        <div className="flex flex-col gap-4">
          <Card title="Conservation">
            <dl className="space-y-2 text-sm" data-retention>
              <div><dt className="text-muted">Catégorie</dt><dd>{CATEGORY[s.category]}</dd></div>
              <div><dt className="text-muted">Durée d&apos;utilité administrative</dt><dd>{s.final_action === "conservation" ? "Conservation définitive" : `${s.retention_years} ans ${TRIGGER[s.trigger]}`}</dd></div>
              <div><dt className="text-muted">Échéance</dt><dd>{u.retention_until ? dateFr(u.retention_until) : s.final_action === "conservation" ? "—" : "Renseignez la date de clôture"}</dd></div>
              <div><dt className="text-muted">Sort final</dt><dd>{FINAL_ACTION[s.final_action]}</dd></div>
              {s.legal_basis && <div className="text-xs text-muted">{s.legal_basis}</div>}
            </dl>
            {can(staff, ["admin", "archives", "direction"]) && u.status !== "elimine" && (u.legal_hold
              ? <form action={setHold.bind(null, id, false)} className="mt-3"><Submit variant="ghost">Lever le gel</Submit></form>
              : <form action={setHold.bind(null, id, true)} className="mt-3 flex gap-2" data-hold><Input name="reason" placeholder="Motif (contentieux…)" aria-label="Motif du gel" /><Submit variant="ghost">Geler</Submit></form>)}
          </Card>
          {u.status === "archive" && u.medium !== "electronique" && !openLoan && (
            <Card title="Demander le dossier">
              <form action={requestLoan.bind(null, id)} className="flex flex-col gap-2" data-loan-form>
                <Field label="Motif"><Input name="reason" required placeholder="Ex. consultation de suivi du patient" /></Field>
                <Field label="Retour prévu le"><Input type="date" name="due_on" /></Field>
                <Submit variant="secondary">Envoyer la demande</Submit>
              </form>
            </Card>)}
          <Card title="Prêts et communications">
            <ul className="space-y-2 text-sm" data-loans>{((loans ?? []) as unknown as { id: string; status: string; reason: string; requested_at: string; due_on: string | null; out_at: string | null; returned_at: string | null; borrower: { full_name: string } | null }[]).map((l) => (
              <li key={l.id}><Badge tone={LOAN_STATUS[l.status].tone}>{LOAN_STATUS[l.status].label}</Badge> {l.borrower?.full_name} · {dateFr(l.requested_at)}<div className="text-xs text-muted">{l.reason}{l.due_on && l.status === "sorti" ? ` · retour attendu le ${dateFr(l.due_on)}` : ""}</div></li>))}
              {(loans ?? []).length === 0 && <li className="text-muted">Aucun prêt.</li>}</ul>
          </Card>
        </div>
      </div>
    </>
  );
}
