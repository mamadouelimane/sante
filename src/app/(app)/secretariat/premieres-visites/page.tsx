import Link from "next/link";
import { Card, Notice, PageHeader, Stat } from "@/components/ui";
import { Submit } from "@/components/submit";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateTimeFr, todayISO } from "@/lib/format";
import { CallbackAssistant } from "./callback-assistant";
import { processFirstVisit } from "./actions";

const labels: Record<string, string> = {
  pending: "À rappeler", retry: "À relancer", reached: "Contact établi", booked: "Rendez-vous confirmé", closed: "Clôturée sans rendez-vous",
};

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "secretariat", "accueil"]);
  const sp = await searchParams;
  const db = await createClient();
  const history = sp.vue === "historique";
  const page = /^[1-9]\d{0,3}$/.test(sp.page ?? "") ? Number(sp.page) : 1;
  const offset = (page - 1) * 50;
  const pageHref = (n: number) => detailHref(history, n);
  const queue = db.from("first_visit_requests").select("id, department_id, service_label, phone, availability, status, created_at")
    .in("status", history ? ["booked", "closed"] : ["pending", "retry", "reached"])
    .order("created_at", { ascending: !history }).order("id").range(offset, offset + 50);
  const cutoff = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const countRequests = () => db.from("first_visit_requests").select("id", { count: "exact", head: true });
  const [{ data: rows, error }, { data: doctors }, pending, retry, contacted, older] = await Promise.all([
    queue,
    db.from("profiles").select("id, full_name, department_id").eq("clinic_id", staff.clinic_id).eq("active", true)
      .or("role.eq.medecin,extra_roles.cs.{medecin}").order("full_name"),
    countRequests().eq("status", "pending"),
    countRequests().eq("status", "retry"),
    countRequests().eq("status", "reached"),
    countRequests().in("status", ["pending", "retry"]).lt("created_at", cutoff),
  ]);
  return (
    <>
      <PageHeader title="Premières visites" subtitle="Demandes externes, rappels et confirmation dans l’agenda." />
      <nav className="mb-4 flex flex-wrap gap-4">
        <Link href="/secretariat" className="underline">Retour au secrétariat</Link>
        <Link href="/secretariat/premieres-visites" className="underline" aria-current={!history ? "page" : undefined}>À traiter</Link>
        <Link href="/secretariat/premieres-visites?vue=historique" className="underline" aria-current={history ? "page" : undefined}>Dernières demandes terminées</Link>
      </nav>
      {sp.ok && <Notice tone="ok">Suivi enregistré.</Notice>}
      {sp.erreur && <Notice tone="warn">{sp.erreur === "creneau" ? "Le praticien a déjà un rendez-vous sur ce créneau." : "Action impossible. Vérifiez le dossier, le créneau et l’état actuel de la demande."}</Notice>}
      {error && <Notice tone="warn">Impossible de charger les demandes pour le moment.</Notice>}
      {!history && <>
        <section aria-label="Demandes dans votre périmètre" className="mb-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <Stat label="À rappeler" value={pending.count ?? "—"} />
          <Stat label="À relancer" value={retry.count ?? "—"} />
          <Stat label="En attente de confirmation" value={contacted.count ?? "—"} />
          <Stat label="À rappeler ou relancer après 24 h" value={older.count ?? "—"} />
        </section>
        <CallbackAssistant />
      </>}
      <div className="grid gap-4">
        {!error && !rows?.length && <Notice tone="info">Aucune demande dans cette vue.</Notice>}
        {rows?.slice(0, 50).map((row) => {
          const practitioners = doctors?.filter((doctor) => !row.department_id || row.department_id === doctor.department_id) ?? [];
          const update = processFirstVisit.bind(null, row.id, row.status);
          return (
            <Card key={row.id} title={row.service_label}>
              <p className="mb-2 text-sm">{dateTimeFr(row.created_at)} · {labels[row.status]}{!row.department_id && " · Accueil central"}</p>
              {!history && <>
                <p className="mb-3"><a href={`tel:${row.phone}`} className="font-semibold text-primary underline">{row.phone}</a> · {row.availability === "morning" ? "Le matin" : row.availability === "afternoon" ? "L’après-midi" : "Sans préférence horaire"}</p>
                <form action={update} className="flex flex-wrap gap-2">
                  <Submit name="status" value="retry" variant="secondary">Sans réponse · relancer</Submit>
                  {row.status !== "reached" && <Submit name="status" value="reached" variant="secondary">Contact établi</Submit>}
                  <Submit name="status" value="closed" variant="secondary">Clôturer sans rendez-vous</Submit>
                </form>
                {row.status === "reached" && (
                  <form action={update} className="mt-4 grid gap-2 rounded-lg border border-line p-3">
                    <p className="font-semibold">Enregistrer le créneau convenu au téléphone</p>
                    <label className="grid">Numéro de dossier (créer le dossier à l’accueil si nécessaire)
                      <input required name="file" maxLength={60} className="rounded border p-2" />
                    </label>
                    <label className="grid">Praticien
                      <select required name="doctor" className="rounded border p-2">
                        <option value="">Choisir un praticien</option>
                        {practitioners.map((doctor) => <option key={doctor.id} value={doctor.id}>{doctor.full_name}</option>)}
                      </select>
                    </label>
                    <div className="grid gap-2 sm:grid-cols-3">
                      <label className="grid">Date <input required type="date" name="date" min={todayISO()} className="rounded border p-2" /></label>
                      <label className="grid">Heure (Dakar) <input required type="time" name="time" className="rounded border p-2" /></label>
                      <label className="grid">Durée (min) <input required type="number" name="minutes" defaultValue={20} min={5} max={240} className="rounded border p-2" /></label>
                    </div>
                    <div><Submit name="status" value="booked">Confirmer et inscrire à l’agenda</Submit></div>
                  </form>
                )}
              </>}
            </Card>
          );
        })}
      </div>
      {(page > 1 || (rows?.length ?? 0) > 50) && <nav aria-label="Pages de demandes" className="mt-4 flex gap-4">
        {page > 1 && <Link className="underline" href={pageHref(page - 1)}>Page précédente</Link>}
        {(rows?.length ?? 0) > 50 && <Link className="underline" href={pageHref(page + 1)}>Page suivante</Link>}
      </nav>}
    </>
  );
}

function detailHref(history: boolean, page: number) {
  return `/secretariat/premieres-visites?${new URLSearchParams({ ...(history ? { vue: "historique" } : {}), page: String(page) })}`;
}
