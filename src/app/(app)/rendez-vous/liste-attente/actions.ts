"use server";

import { redirect } from "next/navigation";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { FRONT } from "@/lib/types";

const PATH = "/rendez-vous/liste-attente";

export async function setWaitlist(appointment: string, enabled: boolean) {
  await requireRole(FRONT);
  const db = await createClient();
  const { error } = await db.rpc("set_appointment_waitlist", { p_appointment: appointment, p_enabled: enabled });
  redirect(PATH + (error ? "?erreur=1" : "?ok=1"));
}

export async function offerSlot(entry: string, form: FormData) {
  await requireRole(FRONT);
  const db = await createClient();
  const { error } = await db.rpc("offer_appointment_slot", {
    p_entry: entry, p_slot: String(form.get("slot") ?? ""), p_channel: String(form.get("channel") ?? ""),
  });
  redirect(PATH + (error ? "?erreur=1" : "?ok=1"));
}

export async function answerSlot(offer: string, form: FormData) {
  await requireRole(FRONT);
  const response = form.get("response");
  if (response !== "accept" && response !== "decline") redirect(PATH + "?erreur=1");
  const db = await createClient();
  const { error } = await db.rpc("answer_appointment_slot", { p_offer: offer, p_accept: response === "accept" });
  redirect(PATH + (error ? "?erreur=1" : "?ok=1"));
}
