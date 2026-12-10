import { notFound, redirect } from "next/navigation";
import { canOpenDepartment } from "@/lib/department-access";
import { getStaff } from "@/lib/session";
import { serviceLanding } from "@/lib/service-catalog";
import { workspaceForDepartment } from "@/lib/service-workspaces";
import { createClient } from "@/lib/supabase/server";

export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const staff = await getStaff();
  const { slug } = await params;
  const service = await serviceLanding(slug);
  if (!service) notFound();

  const db = await createClient();
  const internalId = /^service-([a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/.exec(slug)?.[1];
  if (internalId || service.departmentCode) {
    const query = db.from("departments")
      .select("id, clinic_id, active, head_id, nurse_manager_id")
      .eq("clinic_id", staff.clinic_id);
    const { data: department } = await (internalId
      ? query.eq("id", internalId) : query.eq("code", service.departmentCode!)).maybeSingle();
    if (department && canOpenDepartment(staff, department)) {
      redirect(`/services/${department.id}/accueil`);
    }
    redirect("/espace?horsService=1");
  }
  redirect(`/espace/${workspaceForDepartment(service.departmentCode)}`);
}
