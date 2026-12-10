import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, Notice, Stat } from "@/components/ui";
import { ServicePicto } from "@/components/site/service-picto";
import { can, getStaff, getWorkspaceContext } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { DEPT_KIND } from "@/lib/departments";
import { DOOR } from "@/lib/service-doors";
import { publicServices } from "@/lib/public-services";
import { SERVICE_ROLES, SPACES } from "@/lib/service-spaces";
import { workspaceForDepartment } from "@/lib/service-workspaces";
import { todayISO } from "@/lib/format";

const DETAIL_ROLES = ["admin", "direction", "medecin", "infirmier", "accueil", "caisse", "technique"] as const;

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const staff = await getStaff();
  const { id } = await params;
  const db = await createClient();
  const { data: service } = await db.from("departments")
    .select("id, code, name, kind, pole, location, phone, active, head_id, nurse_manager_id")
    .eq("clinic_id", staff.clinic_id).eq("id", id).maybeSingle();
  if (!service) notFound();

  const manage = can(staff, ["admin", "direction"]);
  const member = manage || staff.department_id === service.id || service.head_id === staff.id || service.nurse_manager_id === staff.id;
  const canWork = member && service.active;
  const { list } = await getWorkspaceContext(staff);
  const key = workspaceForDepartment(service.code, service.kind);
  const workspace = list.find((item) => item.key === key);
  const door = DOOR.get(key);
  const catalog = Array.from(publicServices.values()).find((item) => item.departmentCode === service.code);
  const showQueue = canWork && can(staff, ["admin", "direction", "medecin", "infirmier", "accueil"])
    && ["clinique", "chirurgie", "mere_enfant", "critique", "ambulatoire"].includes(service.kind);
  const { count } = showQueue ? await db.from("opd_visits")
    .select("id", { count: "exact", head: true })
    .eq("department_id", id).eq("visit_date", todayISO()).eq("status", "attente") : { count: null };
  const specialty = service.code && SPACES[service.code] && can(staff, SERVICE_ROLES);

  return (
    <div className="grid gap-6">
      <header className="overflow-hidden rounded-2xl border border-line bg-surface">
        <div className="h-2" style={{ background: door?.color }} />
        <div className="p-6 sm:p-8">
          {can(staff, [...DETAIL_ROLES]) && <Link className="text-sm font-semibold text-primary" href="/services">← Annuaire des services</Link>}
          <div className="mt-4 flex flex-wrap items-start gap-4">
            {door && <ServicePicto d={door.picto} color={door.color} size={56} />}
            <div className="min-w-0 flex-1">
              <p className="text-sm text-muted">{service.pole ?? DEPT_KIND[service.kind]}</p>
              <h1 className="font-[family-name:var(--font-display)] text-3xl font-bold sm:text-4xl">{service.name}</h1>
              {catalog && <p className="mt-3 max-w-2xl text-ink-2">{catalog.description}</p>}
            </div>
            {!service.active && <Badge tone="warn">Service inactif</Badge>}
          </div>
        </div>
      </header>

      {!member && <Notice tone="info">Vous pouvez consulter les coordonnées du service. Les outils de travail sont réservés aux agents habilités.</Notice>}
      {showQueue && count !== null && <div className="max-w-sm"><Stat label="Consultations en attente aujourd’hui" value={count} /></div>}

      <div className="grid gap-4 lg:grid-cols-[2fr_1fr]">
        {canWork && <section className="rounded-2xl border border-line bg-surface p-6">
          <h2 className="text-xl font-bold">Outils de travail</h2>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            {workspace && <Link className="rounded-xl bg-primary px-4 py-3 font-semibold text-white" href={`/espace/${workspace.key}`}>{workspace.label} · file de travail</Link>}
            {specialty && <Link className="rounded-xl border border-line px-4 py-3 font-semibold text-primary" href={`/services-cliniques/${service.code}`}>Dossiers et outils du service clinique</Link>}
            {can(staff, [...DETAIL_ROLES]) && <Link className="rounded-xl border border-line px-4 py-3 font-semibold text-primary" href={`/services/${id}`}>Activité et organisation du service</Link>}
            {manage && <Link className="rounded-xl border border-line px-4 py-3 font-semibold text-primary" href={`/services/vitrine?departement=${id}`}>Mettre à jour la fiche publique</Link>}
            {!workspace && <Link className="rounded-xl border border-line px-4 py-3 font-semibold text-primary" href="/espace">Mes outils selon mon rôle</Link>}
          </div>
        </section>}
        <section className="rounded-2xl border border-line bg-surface p-6">
          <h2 className="text-xl font-bold">Coordonnées du service</h2>
          <p className="mt-3">{service.location ?? "Emplacement non renseigné"}</p>
          {service.phone && <p className="mt-1 text-ink-2">{service.phone}</p>}
        </section>
      </div>
    </div>
  );
}
