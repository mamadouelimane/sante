// Assistant de rendez-vous par WhatsApp, en français ou en wolof : prendre, consulter et annuler un rendez-vous,
// adresse et téléphone. Aucune donnée médicale n'est échangée. L'IA (si activée) ne sert qu'à comprendre la demande ;
// les créneaux, la réservation et l'annulation passent par les mêmes fonctions que le portail (book_online, cancel_online).
import { createServiceClient } from "@/lib/supabase/server";
import { aiCall, parseJson } from "@/lib/ai-gateway";
import { phoneKey } from "@/lib/ussd";

type Db = ReturnType<typeof createServiceClient>;
type Lang = "fr" | "wo";
type Conv = { id: string; clinic_id: string; phone: string; patient_id: string | null; lang: Lang; state: string; context: Record<string, unknown> };
type Slot = { doctor_id: string; start_at: string };

const WO_HINTS = /\b(na nga def|nanga def|jërëjëf|jerejef|dama bëgg|dama begg|bëgg|begg|waaw|déedéet|deedeet|salaam|ndax|fan|kañ|kan|tey|suba|randewu|jël|jel|doktoor|wér|wer|xam)\b/i;
const T = {
  menu: { fr: "Bonjour, ici {c}. Répondez par un chiffre :\n1. Prendre rendez-vous\n2. Mes rendez-vous (voir ou annuler)\n3. Adresse et téléphone\nVous pouvez aussi écrire votre demande en français ou en wolof.",
          wo: "Salaam aleekum, {c} la. Tontul ak benn nimero :\n1. Jël rendez-vous\n2. Samay rendez-vous (xool walla neenal)\n3. Adrees ak telefon\nMën nga bind sa laaj ci wolof walla ci faranse." },
  unknown_phone: { fr: "Ce numéro n'est lié à aucun dossier. Envoyez votre numéro de dossier (il figure sur votre carte ou vos reçus), ou présentez-vous à l'accueil.",
                   wo: "Nimero bii amul kayit. Yónnee sa nimeroo kayit (mi nekk ci sa kart walla sa reçu), walla dikk ci akkeyu bi." },
  bad_file: { fr: "Numéro de dossier introuvable. Vérifiez-le ou tapez 0 pour revenir au menu.", wo: "Nimeroo kayit bi gisuñu ko. Seetaatal ko walla bindal 0 ngir dellu ci menu bi." },
  doctors: { fr: "Avec quel médecin ?\n{l}\n0. Menu", wo: "Ak ban doktoor ?\n{l}\n0. Menu" },
  none: { fr: "Aucun créneau libre dans les 14 prochains jours. Appelez le {p}.", wo: "Amul benn waxtu bu wéy ci 14 fan yii. Wootal {p}." },
  slots: { fr: "Créneaux de {d} :\n{l}\nRépondez par le numéro choisi, 0 pour le menu.", wo: "Waxtu yu {d} :\n{l}\nTontul ak nimero bi nga tànn, 0 ngir menu bi." },
  booked: { fr: "C'est noté : rendez-vous avec {d} le {w}. Présentez-vous 15 minutes avant avec votre carte. Pour annuler, écrivez 2.",
            wo: "Bind nañu ko : rendez-vous ak {d} {w}. Dikkal 15 simili balaa waxtu wi ak sa kart. Ngir neenal ko, bindal 2." },
  mine: { fr: "Vos rendez-vous :\n{l}\nPour en annuler un, répondez par son numéro. 0 pour le menu.", wo: "Say rendez-vous :\n{l}\nNgir neenal benn, tontul ak nimeroom. 0 ngir menu bi." },
  no_rdv: { fr: "Vous n'avez aucun rendez-vous à venir. Tapez 1 pour en prendre un.", wo: "Amuloo benn rendez-vous. Bindal 1 ngir jël benn." },
  cancelled: { fr: "Rendez-vous annulé. Tapez 1 pour en reprendre un.", wo: "Rendez-vous bi neenal nañu ko. Bindal 1 ngir jël beneen." },
  info: { fr: "{c}\nAdresse : {a}\nTéléphone : {p}\nUrgences : 24 h sur 24. En cas d'urgence grave, appelez le 1515.", wo: "{c}\nAdrees : {a}\nTelefon : {p}\nUrgences yi : 24 waxtu ci 24. Bu dee lu metti, wootal 1515." },
  invalid: { fr: "Je n'ai pas compris. Répondez par un des numéros proposés, ou 0 pour le menu.", wo: "Dégguma. Tontul ak benn ci nimero yi, walla 0 ngir menu bi." },
  medical: { fr: "Je ne peux pas répondre aux questions médicales par WhatsApp. Pour un conseil, prenez rendez-vous (tapez 1) ou écrivez à l'équipe depuis votre espace patient. En cas d'urgence, appelez le 1515.",
             wo: "Mënuma tontu laaj yu jëm ci wér-gi-yaram ci WhatsApp. Jëlal rendez-vous (bindal 1) walla bindal équipe bi ci sa espace patient. Bu dee lu metti, wootal 1515." },
};
const fmt = (s: string, v: Record<string, string>) => s.replace(/\{(\w)\}/g, (_, k) => v[k] ?? "");
const say = (k: keyof typeof T, lang: Lang, v: Record<string, string> = {}) => fmt(T[k][lang], v);
const when = (iso: string, lang: Lang) => new Date(iso).toLocaleString(lang === "wo" ? "fr-FR" : "fr-FR", { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Dakar" });
const MEDICAL = /\b(douleur|fièvre|fievre|saign|vomi|tousse|toux|enceinte|médicament|medicament|traitement|résultat|resultat|metti|tàng|tang|feebar|dafa metti)\b/i;

type Intent = "rdv" | "mes_rdv" | "infos" | "medical" | "autre";
function ruleIntent(t: string): Intent {
  const s = t.toLowerCase();
  if (/^\s*1\s*$/.test(s) || /\b(rdv|rendez|randewu|jël|jel|réserv|reserv|consulter)\b/.test(s)) return "rdv";
  if (/^\s*2\s*$/.test(s) || /\b(mes rendez|annul|neenal|samay)\b/.test(s)) return "mes_rdv";
  if (/^\s*3\s*$/.test(s) || /\b(adresse|adrees|horaire|téléphone|telephone|où|fan la)\b/.test(s)) return "infos";
  if (MEDICAL.test(s)) return "medical";
  return "autre";
}

async function aiIntent(db: Db, clinicId: string, text: string): Promise<{ intent: Intent; lang: Lang } | null> {
  const r = await aiCall(db, "rdv", {
    clinicId, json: true,
    system: "Tu classes le message d'un patient envoyé au standard WhatsApp d'un hôpital sénégalais. Réponds uniquement en JSON : {\"intent\": \"rdv\"|\"mes_rdv\"|\"infos\"|\"medical\"|\"autre\", \"langue\": \"fr\"|\"wo\"}. « rdv » : veut prendre rendez-vous ; « mes_rdv » : voir ou annuler ses rendez-vous ; « infos » : adresse, horaires, téléphone ; « medical » : question de santé ou de résultats.",
    prompt: text.slice(0, 500),
  });
  const j = r.ok ? parseJson<{ intent?: string; langue?: string }>(r.text) : null;
  if (!j?.intent || !["rdv", "mes_rdv", "infos", "medical", "autre"].includes(j.intent)) return null;
  return { intent: j.intent as Intent, lang: j.langue === "wo" ? "wo" : "fr" };
}

/** Traite un message entrant et renvoie la réponse (déjà journalisée). */
export async function handleBot(db: Db, clinicId: string, phone: string, text: string, channel: "whatsapp" | "simulation"): Promise<string> {
  const key = phoneKey(phone);
  const body = text.trim().slice(0, 1000);
  const { data: existing } = await db.from("bot_conversations").select("*").eq("clinic_id", clinicId).eq("phone", key).maybeSingle();
  let conv = existing as Conv | null;
  if (!conv) {
    const { data } = await db.from("bot_conversations").insert({ clinic_id: clinicId, phone: key, channel, lang: WO_HINTS.test(body) ? "wo" : "fr" }).select("*").single();
    conv = data as Conv;
  }
  await db.from("bot_messages").insert({ clinic_id: clinicId, conversation_id: conv.id, direction: "in", body });
  if (WO_HINTS.test(body)) conv.lang = "wo";
  else if (/^(bonjour|salut|bonsoir|merci|je |j'|veux|voudrais)/i.test(body)) conv.lang = "fr";
  const reply = await step(db, clinicId, conv, body);
  await db.from("bot_conversations").update({ state: conv.state, context: conv.context, lang: conv.lang, patient_id: conv.patient_id, last_at: new Date().toISOString() }).eq("id", conv.id);
  await db.from("bot_messages").insert({ clinic_id: clinicId, conversation_id: conv.id, direction: "out", body: reply, delivered: channel === "simulation" ? null : false });
  return reply;
}

async function step(db: Db, clinicId: string, c: Conv, text: string): Promise<string> {
  const { data: clinic } = await db.from("clinics").select("name, address, phone").eq("id", clinicId).single();
  const cv = { c: clinic?.name ?? "", a: clinic?.address ?? "—", p: clinic?.phone ?? "—" };
  const L = c.lang;
  const n = /^\s*(\d{1,2})\s*$/.exec(text)?.[1];
  const reset = (): string => { c.state = "accueil"; c.context = {}; return say("menu", L, cv); };
  if (n === "0" || /^(menu|bonjour|salut|salaam|salam)\b/i.test(text) && c.state !== "accueil") return reset();

  const findPatients = async () => {
    const { data } = await db.from("patients").select("id, first_name, last_name, phone").eq("clinic_id", clinicId).is("deceased_at", null).ilike("phone", `%${c.phone.slice(-4)}%`).limit(50);
    return (data ?? []).filter((p) => p.phone && phoneKey(p.phone) === c.phone);
  };
  const listDoctors = async (): Promise<string> => {
    const { data } = await db.rpc("free_slots", { p_clinic: clinicId, p_doctor: null, p_from: new Date().toISOString().slice(0, 10), p_days: 14 });
    const slots = ((data ?? []) as Slot[]).filter((s) => new Date(s.start_at).getTime() > Date.now() + 3600e3);
    const ids = [...new Set(slots.map((s) => s.doctor_id))].slice(0, 8);
    if (!ids.length) { c.state = "accueil"; return say("none", L, cv); }
    const { data: docs } = await db.from("profiles").select("id, full_name").in("id", ids);
    const ordered = ids.map((id) => ({ id, name: docs?.find((d) => d.id === id)?.full_name ?? "Médecin" }));
    c.state = "medecin"; c.context = { ...c.context, doctors: ordered };
    return say("doctors", L, { l: ordered.map((d, i) => `${i + 1}. ${d.name}`).join("\n") });
  };
  const listMine = async (): Promise<string> => {
    if (!c.patient_id) { const ps = await findPatients(); c.patient_id = ps[0]?.id ?? null; }
    if (!c.patient_id) { c.state = "dossier"; c.context = { next: "mes_rdv" }; return say("unknown_phone", L); }
    const { data } = await db.from("appointments").select("id, start_at, doctor:profiles!appointments_doctor_id_fkey(full_name)").eq("patient_id", c.patient_id).eq("status", "prevu").gt("start_at", new Date().toISOString()).order("start_at").limit(5);
    const list = (data ?? []) as unknown as { id: string; start_at: string; doctor: { full_name: string } | null }[];
    if (!list.length) { c.state = "accueil"; return say("no_rdv", L); }
    c.state = "annuler"; c.context = { rdv: list.map((a) => a.id) };
    return say("mine", L, { l: list.map((a, i) => `${i + 1}. ${when(a.start_at, L)} — ${a.doctor?.full_name ?? ""}`).join("\n") });
  };

  switch (c.state) {
    case "dossier": {
      const { data: p } = await db.from("patients").select("id").eq("clinic_id", clinicId).eq("file_number", text.trim().toUpperCase()).is("deceased_at", null).maybeSingle();
      if (!p) return say("bad_file", L);
      c.patient_id = p.id; c.context = { ...c.context, by_file: true };
      // identifié par son seul numéro de dossier : il peut réserver, mais pas consulter ni annuler les rendez-vous
      if (c.context.next === "mes_rdv") { c.patient_id = null; c.state = "accueil"; return `${say("unknown_phone", L)}`; }
      return listDoctors();
    }
    case "medecin": {
      const docs = (c.context.doctors ?? []) as { id: string; name: string }[];
      const d = n ? docs[Number(n) - 1] : undefined;
      if (!d) return say("invalid", L);
      const { data } = await db.rpc("free_slots", { p_clinic: clinicId, p_doctor: d.id, p_from: new Date().toISOString().slice(0, 10), p_days: 14 });
      const slots = ((data ?? []) as Slot[]).filter((s) => s.doctor_id === d.id && new Date(s.start_at).getTime() > Date.now() + 3600e3);
      // les 6 premiers créneaux, au plus 2 par jour pour proposer plusieurs jours
      const pick: string[] = []; const perDay = new Map<string, number>();
      for (const s of slots) { const k = s.start_at.slice(0, 10); if ((perDay.get(k) ?? 0) < 2) { pick.push(s.start_at); perDay.set(k, (perDay.get(k) ?? 0) + 1); } if (pick.length >= 6) break; }
      if (!pick.length) { c.state = "accueil"; return say("none", L, cv); }
      c.state = "creneau"; c.context = { ...c.context, doctor: d, slots: pick };
      return say("slots", L, { d: d.name, l: pick.map((s, i) => `${i + 1}. ${when(s, L)}`).join("\n") });
    }
    case "creneau": {
      const slots = (c.context.slots ?? []) as string[]; const d = c.context.doctor as { id: string; name: string };
      const s = n ? slots[Number(n) - 1] : undefined;
      if (!s || !d || !c.patient_id) return say("invalid", L);
      const { error } = await db.rpc("book_online", { p_clinic: clinicId, p_patient: c.patient_id, p_doctor: d.id, p_start: s, p_source: "whatsapp", p_reason: "Pris par WhatsApp" });
      const byFile = !!c.context.by_file;
      c.state = "accueil"; c.context = {}; if (byFile) c.patient_id = null;
      return error ? `${error.message}\n${say("menu", L, cv)}` : say("booked", L, { d: d.name, w: when(s, L) });
    }
    case "annuler": {
      const ids = (c.context.rdv ?? []) as string[];
      const id = n ? ids[Number(n) - 1] : undefined;
      if (!id || !c.patient_id) return say("invalid", L);
      const { error } = await db.rpc("cancel_online", { p_clinic: clinicId, p_patient: c.patient_id, p_appointment: id });
      c.state = "accueil"; c.context = {};
      return error ? error.message : say("cancelled", L);
    }
  }
  // accueil : comprendre la demande
  let intent = ruleIntent(text);
  if (intent === "autre" && !n) {
    const ai = await aiIntent(db, clinicId, text).catch(() => null);
    if (ai) { intent = ai.intent; c.lang = ai.lang; }
  }
  const L2 = c.lang;
  if (intent === "infos") return say("info", L2, cv);
  if (intent === "medical") return say("medical", L2);
  if (intent === "mes_rdv") return listMine();
  if (intent === "rdv") {
    const ps = await findPatients();
    if (!ps.length) { c.state = "dossier"; c.context = { next: "rdv" }; return say("unknown_phone", L2); }
    c.patient_id = ps[0].id;
    return listDoctors();
  }
  c.state = "accueil";
  return say("menu", L2, cv);
}

/** Envoi par l'API WhatsApp Cloud (Meta) si le jeton est configuré ; sinon la réponse reste dans le journal (simulation). */
export async function sendWhatsApp(phoneNumberId: string, to: string, body: string) {
  const token = process.env.WHATSAPP_TOKEN;
  if (!token) return false;
  const r = await fetch(`https://graph.facebook.com/v21.0/${encodeURIComponent(phoneNumberId)}/messages`, {
    method: "POST", signal: AbortSignal.timeout(10_000),
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ messaging_product: "whatsapp", to: to.replace(/\D/g, ""), type: "text", text: { body } }),
  }).catch(() => null);
  return !!r?.ok;
}
