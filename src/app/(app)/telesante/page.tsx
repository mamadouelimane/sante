import Link from "next/link";
import { Badge, LinkButton, PageHeader, Stat, Table, Td, cx } from "@/components/ui";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateTimeFr, todayISO } from "@/lib/format";
import { EX_STATUS, TC_STATUS, caseLabel, type ExSnapshot } from "@/lib/telehealth";

export const metadata = { title: "Télésanté" };

type T = { id: string; scheduled_at: string; status: string; reason: string; patient: { first_name: string; last_name: string; file_number: string } | null; doctor: { full_name: string } | null };
type E = { id: string; number: number; direction: string; specialty: string; urgency: string; status: string; facility_name: string; requested_at: string; patient_snapshot: ExSnapshot; question: string };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "medecin", "infirmier", "accueil"]);
  const sp = await searchParams;
  const vue = ["teleconsultations", "entrantes", "sortantes"].includes(sp.vue) ? sp.vue : staff.role === "infirmier" ? "sortantes" : "teleconsultations";
  const supabase = await createClient();
  const today = todayISO();
  const [{ data: tc }, { data: ex }, { count: toAnswer }] = await Promise.all([
    supabase.from("teleconsultations").select("id, scheduled_at, status, reason, patient:patients(first_name, last_name, file_number), doctor:profiles!teleconsultations_doctor_id_fkey(full_name)")
      .gte("scheduled_at", sp.tout ? "2000-01-01" : `${today}T00:00:00Z`).order("scheduled_at").limit(200),
    vue === "teleconsultations" ? Promise.resolve({ data: [] }) :
      supabase.from("expertise_requests").select("id, number, direction, specialty, urgency, status, facility_name, requested_at, patient_snapshot, question")
        .eq("direction", vue === "entrantes" ? "entrante" : "sortante").order("requested_at", { ascending: false }).limit(200),
    supabase.from("expertise_requests").select("id", { count: "exact", head: true }).eq("direction", "entrante").in("status", ["envoyee", "en_cours"]),
  ]);
  const tcs = (tc ?? []) as unknown as T[];
  const tab = (k: string, l: string) => <Link href={`/telesante?vue=${k}`} aria-current={vue === k ? "page" : undefined} className={cx("-mb-px whitespace-nowrap border-b-2 px-4 py-2 text-sm font-semibold", vue === k ? "border-primary text-primary" : "border-transparent text-muted")}>{l}</Link>;
  return (
    <>
      <PageHeader title="Télésanté" subtitle="Téléconsultations vidéo avec les patients et demandes d'avis à distance (télé-expertise)" />
      <div className="mb-6 grid gap-3 sm:grid-cols-3">
        <Stat label="Téléconsultations aujourd'hui" value={tcs.filter((t) => t.scheduled_at.slice(0, 10) === today).length} />
        <Stat label="En cours" value={tcs.filter((t) => t.status === "en_cours").length} />
        <Stat label="Avis à rendre" value={toAnswer ?? 0} hint="demandes reçues d'autres établissements" />
      </div>
      <nav aria-label="Navigation de la télésanté" className="mb-4 flex min-w-0 max-w-full gap-1 overflow-x-auto overscroll-x-contain border-b border-line">
        {staff.role !== "infirmier" && tab("teleconsultations", "Téléconsultations")}
        {staff.role !== "accueil" && tab("entrantes", `Avis demandés à notre équipe${toAnswer ? ` (${toAnswer})` : ""}`)}
        {staff.role !== "accueil" && tab("sortantes", "Nos demandes d'avis")}
      </nav>
      {vue === "teleconsultations" ? (
        <>
          <p className="mb-3 text-sm text-muted">Pour planifier : ouvrez le dossier du patient › <b>Téléconsultation</b>. {sp.tout ? <Link className="underline" href="/telesante">À venir seulement</Link> : <Link className="underline" href="/telesante?tout=1">Voir l&apos;historique</Link>}</p>
          <Table head={["Heure", "Patient", "Médecin", "Motif", "Statut", ""]} empty="Aucune téléconsultation à venir.">
            {tcs.map((t) => (
              <tr key={t.id} data-tc={t.id}>
                <Td>{dateTimeFr(t.scheduled_at)}</Td>
                <Td>{t.patient ? `${t.patient.first_name} ${t.patient.last_name}` : "—"}<div className="text-xs text-muted">{t.patient?.file_number}</div></Td>
                <Td>{t.doctor?.full_name}</Td><Td className="text-sm">{t.reason}</Td>
                <Td><Badge tone={TC_STATUS[t.status].tone}>{TC_STATUS[t.status].label}</Badge></Td>
                <Td><LinkButton variant="secondary" href={`/telesante/${t.id}`}>Ouvrir</LinkButton></Td>
              </tr>
            ))}
          </Table>
        </>
      ) : (
        <>
          {vue === "sortantes" && <p className="mb-3 text-sm text-muted">Pour demander un avis : ouvrez le dossier du patient › <b>Demander un avis</b>.</p>}
          <Table head={["N°", "Date", vue === "entrantes" ? "Demandé par" : "Adressé à", "Spécialité", "Cas", "Statut", ""]} empty="Aucune demande.">
            {((ex ?? []) as E[]).map((e) => (
              <tr key={e.id} data-ex={e.id}>
                <Td>{e.number}</Td><Td>{dateTimeFr(e.requested_at)}</Td><Td>{e.facility_name}</Td>
                <Td>{e.specialty} {e.urgency === "urgente" && <Badge tone="danger">Urgent</Badge>}</Td>
                <Td className="text-sm">{caseLabel(e.patient_snapshot)}<div className="max-w-xs truncate text-xs text-muted">{e.question}</div></Td>
                <Td><Badge tone={EX_STATUS[e.status].tone}>{EX_STATUS[e.status].label}</Badge></Td>
                <Td><LinkButton variant="secondary" href={`/telesante/expertise/${e.id}`}>Ouvrir</LinkButton></Td>
              </tr>
            ))}
          </Table>
        </>
      )}
    </>
  );
}
