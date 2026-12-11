import { createClient, createServiceClient } from "@/lib/supabase/server";
import { publicServices } from "@/lib/public-services";
import { serviceLanding } from "@/lib/service-catalog";
import { handleFirstVisitVoice } from "@/lib/first-visit-voice.mjs";

export const runtime = "nodejs";
export const maxDuration = 10;

const commonNames: Record<string, string[]> = {
  NEU: ["neuro", "neurologue"],
  CAR: ["cardio", "cardiologue"],
  OPH: ["ophtalmo", "ophtalmologue", "ophtalmo logique"],
  ORL: ["o r l", "orl", "oto rhino", "oto rhino laryngologie"],
  GYN: ["gynécologie", "gynéco", "maternité", "obstétrique"],
  PED: ["pédiatre", "pédiatrie"],
  NEP: ["néphrologie", "dialyse"],
  ONC: ["cancérologie", "oncologue"],
  IMG: ["radiologie", "imagerie"],
  LAB: ["laboratoire"],
  DER: ["dermato", "dermatologue"],
  ODO: ["dentaire", "dentiste"],
};

export async function POST(request: Request) {
  return handleFirstVisitVoice(request, {
    url: process.env.TWILIO_FIRST_VISIT_WEBHOOK_URL,
    token: process.env.TWILIO_AUTH_TOKEN,
    account: process.env.TWILIO_ACCOUNT_SID,
  }, {
    async catalog() {
      const { data, error } = await (await createClient()).rpc("hospital_service_catalog");
      if (error) throw error;
      const entries = new Map([...publicServices].map(([slug, service]) => [slug, {
        slug, name: String(service.name), departmentCode: service.departmentCode, aliases: commonNames[service.departmentCode] ?? [],
      }]));
      for (const { slug, name } of (data ?? []) as { slug: string; name: string }[]) {
        const previous = entries.get(slug);
        entries.set(slug, { slug, name, departmentCode: previous?.departmentCode ?? "", aliases: previous ? [...previous.aliases, previous.name] : [] });
      }
      return [...entries.values()];
    },
    async submit(callKey: string, service: { slug: string; name: string }, phone: string) {
      const destination = service.slug === "accueil-central" ? null : await serviceLanding(service.slug);
      if (!destination && service.slug !== "accueil-central") throw new Error("Service indisponible");
      const { error } = await createServiceClient().rpc("submit_voice_first_visit", {
        p_call_key: callKey,
        p_code: destination?.departmentCode ?? null,
        p_service: destination?.name ?? service.name,
        p_phone: phone,
      });
      if (error) throw error;
    },
  });
}
