import { findVoiceService } from "./first-visit-voice.mjs";
import type { createServiceClient } from "./supabase/server";

type Db = ReturnType<typeof createServiceClient>;

export async function whatsappFirstVisit(db: Db, clinic: string, from: string, id: string, text: string) {
  const phone = "+" + from;
  if (!/^\+[1-9][0-9]{7,14}$/.test(phone) || !id) return null;
  const words = text.slice(0, 240).normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();
  const stop = /^stop[.!]?$/.test(words);
  const agree = /^oui[.!]?$/.test(words);
  const start = /\b(premier|premiere|premiers)\b/.test(words) || /\b(rendez.vous|rdv)\b/.test(words) && !/\b(mes|annuler|modifier|deplacer)\b/.test(words);
  const { data: prev, error } = await db.from("whatsapp_first_visits").select("state,updated_at,last_message")
    .eq("clinic_id", clinic).eq("phone", phone).maybeSingle();
  if (error) throw error;
  if (prev?.last_message === id) return "";
  const active = prev && Date.now() - Date.parse(prev.updated_at) < 86_400_000 && ["select", "consent"].includes(prev.state);
  if (!start && !active && !stop && !agree) return null;
  let department: { id: string; name: string } | undefined;
  const central = /^(0|accueil|standard|je ne sais pas)$/.test(words);
  if (!stop && !agree && !central) {
    const { data, error: listError } = await db.from("departments").select("id,name,code").eq("clinic_id", clinic).eq("active", true);
    if (listError) throw listError;
    const entries = (data ?? []).map((d) => ({ slug: d.id, name: d.name, departmentCode: d.code ?? "", aliases: d.code === "NEU" ? ["neurologie", "neurologue", "neuro"] : d.code === "ORL" ? ["o r l"] : [] }));
    const match = findVoiceService(text.slice(0, 240), entries);
    if (match) department = data?.find((d) => d.id === match.slug);
  }
  const action = stop ? "stop" : agree ? "confirm" : department || central ? "consent" : "select";
  const { data, error: stepError } = await db.rpc("whatsapp_first_visit_step", { p_clinic: clinic, p_phone: phone, p_message: id, p_action: action, p_department: department?.id ?? null });
  if (stepError) throw stepError;
  switch (data) {
    case "duplicate": return "";
    case "stopped": return "Les notifications WhatsApp de rendez-vous pour ce numéro sont désactivées.";
    case "received": return "Votre demande a été transmise. Le secrétariat vous rappellera pour fixer le rendez-vous. Attendez sa confirmation avant de vous déplacer.";
    case "consent": return `Destination : ${department?.name ?? "Accueil central"}. Répondez OUI pour autoriser le rappel sur ce numéro et recevoir la confirmation et le rappel de rendez-vous sur WhatsApp. Envoyez STOP pour retirer cet accord.`;
    case "limit": return "La limite de demandes est atteinte. Contactez le standard si vous avez besoin d’aide.";
    case "expired": return "Pour recommencer, écrivez « Premier rendez-vous » et le nom du service.";
    default: return "Pour une première visite, indiquez uniquement le nom du service, par exemple Neurologie. Si vous ne savez pas, tapez 0 pour l’accueil central.";
  }
}
