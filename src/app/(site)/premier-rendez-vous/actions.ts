"use server";

import { createHash, createHmac, randomBytes } from "node:crypto";
import { headers } from "next/headers";
import { SUPABASE_SERVICE_KEY } from "@/lib/env";
import { createServiceClient } from "@/lib/supabase/server";
import { serviceLanding } from "@/lib/service-catalog";
import { serviceSlug } from "@/lib/staff-login-path";

type Receipt = { state: string; reference?: string };

const hashReference = (reference: string) => createHash("sha256").update(reference).digest("hex");

export async function requestFirstVisit(_previous: Receipt, form: FormData): Promise<Receipt> {
  const slug = String(form.get("service") ?? "");

  const raw = String(form.get("phone") ?? "").trim();
  const digits = raw.replace(/[\s().-]/g, "").replace(/^00/, "+");
  const phone = /^[0-9]{9}$/.test(digits) ? `+221${digits}` : digits;
  const availability = String(form.get("availability") ?? "");
  const validSlug = slug !== "accueil-central" && serviceSlug(slug);
  if ((slug !== "accueil-central" && !validSlug) || !/^[+][1-9][0-9]{7,14}$/.test(phone) ||
      !/^(any|morning|afternoon)$/.test(availability) || form.get("consent") !== "on") {
    return { state: "champs" };
  }
  if (form.get("website")) return { state: "recue" };

  const reference = randomBytes(16).toString("hex").toUpperCase();
  try {
    const service = validSlug ? await serviceLanding(validSlug) : null;
    if (validSlug && !service) throw new Error("Service indisponible");
    const ip = (await headers()).get("x-vercel-forwarded-for")?.split(",")[0]?.trim();
    const sourceKey = ip && SUPABASE_SERVICE_KEY
      ? createHmac("sha256", SUPABASE_SERVICE_KEY).update(`first-visit:${new Date().toISOString().slice(0, 10)}:${ip}`).digest("hex")
      : null;
    const { data, error } = await createServiceClient().rpc("submit_first_visit", {
      p_source_key: sourceKey,
      p_code: service?.departmentCode ?? null,
      p_service: service?.name ?? "Accueil central",
      p_phone: phone,
      p_availability: availability,
      p_tracking_hash: hashReference(reference),
    });
    if (!error) return { state: "recue", ...(data ? { reference } : {}) };
    if (error.message === "FIRST_VISIT_LIMIT") return { state: "limite" };
  } catch {
    // Ne pas consigner le téléphone dans les journaux applicatifs.
  }
  return { state: "indisponible" };
}

export async function trackFirstVisit(_previous: string, form: FormData): Promise<string> {
  const reference = String(form.get("reference") ?? "").trim().replace(/[\s-]+/g, "").toUpperCase();
  if (!/^[A-F0-9]{32}$/.test(reference)) return "unknown";
  try {
    const { data, error } = await createServiceClient().rpc("first_visit_public_status", {
      p_tracking_hash: hashReference(reference),
    });
    if (error) return "unavailable";
    return typeof data === "string" ? data : "unknown";
  } catch {
    return "unavailable";
  }
}
