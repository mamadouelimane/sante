"use server";

import { after } from "next/server";
import { sendFirstVisitConfirmation } from "@/lib/whatsapp-appointments";
import { redirect } from "next/navigation";
import { aiCall } from "@/lib/ai-gateway";
import { requireRole } from "@/lib/session";
import { createClient, createServiceClient } from "@/lib/supabase/server";

const route = "/secretariat/premieres-visites";

export async function processFirstVisit(id: string, expected: string, form: FormData) {
  await requireRole(["admin", "secretariat", "accueil"]);
  const db = await createClient();
  const status = String(form.get("status") ?? "");
  const date = String(form.get("date") ?? "");
  const time = String(form.get("time") ?? "");
  const start = /^\d{4}-\d{2}-\d{2}$/.test(date) && /^\d{2}:\d{2}$/.test(time) ? `${date}T${time}:00Z` : null;
  const { error } = await db.rpc("process_first_visit", {
    p_id: id, p_expected: expected, p_status: status,
    ...(status === "booked" ? {
      p_file: String(form.get("file") ?? "").slice(0, 60), p_doctor: form.get("doctor"),
      p_start: start, p_minutes: Number(form.get("minutes")) || null,
    } : {}),
  });
  if (!error && status === "booked") after(() => sendFirstVisitConfirmation(createServiceClient(), id));
  redirect(`${route}?${error ? `erreur=${error.code === "23P01" ? "creneau" : "traitement"}` : "ok=1"}`);
}

const fallback = "Bonjour, je vous appelle de la part du secrétariat de l’hôpital au sujet de votre demande de première visite. Est-ce un bon moment pour parler ? Vérifiez l’identité et le service demandé avant de proposer un créneau. En cas de répondeur, laissez uniquement les coordonnées publiques du standard.";

export async function suggestCallback(): Promise<{ text: string; generated: boolean }> {
  await requireRole(["admin", "secretariat", "accueil"]);
  try {
    const result = await aiCall(await createClient(), "rdv", {
      system: "Rédige en français une courte trame de rappel administratif pour un premier rendez-vous hospitalier. Sépare les mots à dire et les vérifications à faire. Aucun conseil médical, aucune promesse de créneau, aucun téléphone inventé. En cas de répondeur, ne révèle pas le motif de l'appel. Maximum 100 mots.",
      prompt: "Situation générique : le secrétariat rappelle un demandeur, vérifie son identité puis lui propose un créneau à confirmer ensemble.",
    });
    if (result.ok && result.text.trim()) return { text: result.text.trim().slice(0, 800), generated: true };
  } catch {
    // La trame locale reste disponible quand le service IA est indisponible.
  }
  return { text: fallback, generated: false };
}
