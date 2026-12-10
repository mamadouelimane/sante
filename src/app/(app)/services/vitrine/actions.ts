"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { serviceSlug } from "@/lib/staff-login-path";

const text = (f: FormData, name: string) => String(f.get(name) ?? "").trim();
const lines = (f: FormData, name: string) => [...new Set(text(f, name).split(/\r?\n/).map((value) => value.trim()).filter(Boolean))];

export async function savePresentation(form: FormData) {
  const staff = await requireRole(["admin", "direction"]);
  const slug = serviceSlug(form.get("slug"));
  if (!slug) redirect("/services/vitrine?erreur=adresse");
  const back = `/services/vitrine?fiche=${slug}`;
  const name = text(form, "name");
  const description = text(form, "description");
  const services = lines(form, "services");
  const diagnostics = lines(form, "diagnostics");
  const hours = text(form, "hours");
  const head = text(form, "head");
  const location = text(form, "location");
  const contact = text(form, "contact");
  const mission = text(form, "professional_mission");
  const departmentCode = text(form, "department_code");
  const version = text(form, "version");

  if (name.length < 2 || name.length > 140 || description.length < 3 || description.length > 1200
    || hours.length > 1000 || head.length > 160 || location.length > 200 || contact.length > 180
    || mission.length > 1200 || departmentCode.length > 40
    || [services, diagnostics].some((entries) => entries.length > 20 || entries.some((line) => line.length > 250))) {
    redirect(back + "&erreur=contenu");
  }

  const db = await createClient();
  const row = {
    name, description, services, diagnostics, hours: hours || null, head: head || null,
    location: location || null, contact: contact || null, professional_mission: mission || null,
    department_code: departmentCode || null, published: form.get("operation") === "publier",
    updated_at: new Date().toISOString(),
  };
  const result = version
    ? await db.from("service_publications").update(row).eq("clinic_id", staff.clinic_id).eq("slug", slug)
      .eq("updated_at", version).select("slug").maybeSingle()
    : await db.from("service_publications").insert({ ...row, clinic_id: staff.clinic_id, slug }).select("slug").maybeSingle();
  if (result.error) redirect(back + "&erreur=" + (result.error.code === "23505" ? "version" : "enregistrement"));
  if (!result.data) redirect(back + "&erreur=version");

  for (const path of ["/bienvenue", `/bienvenue/services/${slug}`, "/espace-professionnel", `/espace-professionnel/services/${slug}`, "/services/vitrine"]) {
    revalidatePath(path);
  }
  redirect(back + (row.published ? "&ok=publie" : "&ok=prive"));
}
