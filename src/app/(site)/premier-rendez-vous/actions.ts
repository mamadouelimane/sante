"use server";

import { createHmac } from "node:crypto";
import { headers } from "next/headers";
import { SUPABASE_SERVICE_KEY } from "@/lib/env";
import { redirect } from "next/navigation";
import { createServiceClient } from "@/lib/supabase/server";
import { serviceLanding } from "@/lib/service-catalog";
import { serviceSlug } from "@/lib/staff-login-path";

export async function requestFirstVisit(form: FormData) {
  const slug = String(form.get("service") ?? "");

  const raw = String(form.get("phone") ?? "").trim();
  const digits = raw.replace(/[\s().-]/g, "").replace(/^00/, "+");
  const phone = /^[0-9]{9}$/.test(digits) ? `+221${digits}` : digits;
  const availability = String(form.get("availability") ?? "");
  const validSlug = slug !== "accueil-central" && serviceSlug(slug);
  const path = (code: string) => `/premier-rendez-vous?${new URLSearchParams({ ...(validSlug ? { service: slug } : {}), demande: code })}#premiere-visite`;
  if ((slug !== "accueil-central" && !validSlug) || !/^[+][1-9][0-9]{7,14}$/.test(phone) ||
      !/^(any|morning|afternoon)$/.test(availability) || form.get("consent") !== "on") {
    redirect(path("champs"));
  }
  if (form.get("website")) redirect(path("recue"));

  let result = "indisponible";
  try {
    const service = validSlug ? await serviceLanding(validSlug) : null;
    if (validSlug && !service) throw new Error("Service indisponible");
    const ip = (await headers()).get("x-vercel-forwarded-for")?.split(",")[0]?.trim();
    const sourceKey = ip && SUPABASE_SERVICE_KEY
      ? createHmac("sha256", SUPABASE_SERVICE_KEY).update(`first-visit:${new Date().toISOString().slice(0, 10)}:${ip}`).digest("hex")
      : null;
    const { error } = await createServiceClient().rpc("submit_first_visit", {
      p_source_key: sourceKey,
      p_code: service?.departmentCode ?? null,
      p_service: service?.name ?? "Accueil central",
      p_phone: phone,
      p_availability: availability,
    });
    if (!error) result = "recue";
    else if (error.message === "FIRST_VISIT_LIMIT") result = "limite";
  } catch {
    // Ne pas consigner le téléphone dans les journaux applicatifs.
  }
  redirect(path(result));
}
