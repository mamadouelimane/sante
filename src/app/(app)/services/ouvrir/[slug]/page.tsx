import { notFound, redirect } from "next/navigation";
import { can, getStaff } from "@/lib/session";
import { serviceLanding } from "@/lib/service-catalog";
import { workspaceForDepartment } from "@/lib/service-workspaces";
import { createClient } from "@/lib/supabase/server";

export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const staff = await getStaff();
  const { slug } = await params;
  const service = await serviceLanding(slug);
  if (!service) notFound();

  // Les publications de la vitrine sont celles de l’établissement de démonstration.
  const db = await createClient();
  const internalId = /^service-([a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/.exec(slug)?.[1];
  if (staff.clinic.is_demo && (service.departmentCode || internalId)) {
    const query = db.from("departments")
      .select("id, head_id, nurse_manager_id")
      .eq("clinic_id", staff.clinic_id).eq("active", true);
    const { data: department } = await (internalId
      ? query.eq("id", internalId) : query.eq("code", service.departmentCode!)).maybeSingle();
    if (department && (staff.department_id === department.id || department.head_id === staff.id
      || department.nurse_manager_id === staff.id || can(staff, ["admin", "direction"]))) {
      redirect(`/services/${department.id}/accueil`);
    }
    if (department) redirect("/espace?horsService=1");
  }
  redirect(`/espace/${workspaceForDepartment(service.departmentCode)}`);
}
