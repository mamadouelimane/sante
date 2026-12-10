import "server-only";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { publicServices } from "@/lib/public-services";

export type Publication = {
  slug: string;
  name: string;
  description: string;
  services: string[];
  diagnostics: string[];
  hours: string | null;
  head: string | null;
  location: string | null;
  contact: string | null;
  updated_at: string;
};

export const publishedServices = cache(async (slug?: string) => {
  const db = await createClient();
  const { data } = await db.rpc("hospital_service_catalog", { p_slug: slug ?? null });
  return (data ?? []) as Publication[];
});

export const servicePresentation = cache(async (slug: string) => {
  const [published] = await publishedServices(slug);
  const base = publicServices.get(slug);
  if (!base && !published) return null;
  return {
    name: published?.name ?? base!.name,
    description: published?.description ?? base!.description,
    services: published?.services ?? base!.services,
    diagnostics: published?.diagnostics ?? base!.diagnostics,
    hours: published?.hours ?? base?.hours,
    head: published?.head ?? base?.head,
    location: published?.location ?? base?.pole.where,
    contact: published?.contact,
    updatedAt: published?.updated_at,
    pole: base?.pole,
    departmentCode: base?.departmentCode,
  };
});

export async function serviceLanding(slug: string) {
  const service = await servicePresentation(slug);
  if (!service) return null;
  const db = await createClient();
  const { data } = await db.rpc("hospital_service_landing", { p_slug: slug });
  const entry = (data as { mission: string | null; department_code: string | null }[] | null)?.[0];
  return {
    ...service,
    mission: entry?.mission ?? service.description,
    departmentCode: entry?.department_code ?? service.departmentCode,
  };
}
