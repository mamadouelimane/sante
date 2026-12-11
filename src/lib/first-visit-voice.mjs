import { createHash, createHmac, timingSafeEqual } from "node:crypto";

const escape = (s) => String(s).replace(/[&<>"']/g, (x) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[x]);
const say = (s) => `<Say language="fr-FR">${escape(s)}</Say>`;
const xml = (body) => new Response(`<?xml version="1.0" encoding="UTF-8"?><Response>${body}</Response>`, {
  headers: { "Content-Type": "text/xml; charset=utf-8", "Cache-Control": "no-store" },
});
const stop = (message) => xml(say(message) + "<Hangup/>");
const unavailable = "La demande n’a pas pu être transmise. Contactez le standard de l’hôpital ou utilisez la page de premier rendez-vous.";
const central = { slug: "accueil-central", name: "Accueil central", departmentCode: null, aliases: ["accueil", "standard", "je ne sais pas"] };

export function voiceSignature(url, params, token) {
  const keys = [...new Set(params.keys())].sort();
  const data = keys.reduce((value, key) =>
    value + [...new Set(params.getAll(key))].sort().map((item) => key + item).join(""), url);
  return createHmac("sha1", token).update(data).digest("base64");
}

const normalize = (text) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

export function findVoiceService(text, services) {
  const words = ` ${normalize(text)} `;
  const hits = [...services, central].flatMap((service) => [service.name, ...(service.aliases ?? [])]
    .map(normalize).filter((name) => name && words.includes(` ${name} `))
    .map((name) => ({ name, service })));
  const distinct = hits.filter(({ name }) => !hits.some((hit) => hit.name !== name && ` ${hit.name} `.includes(` ${name} `)));
  const unique = new Map(distinct.map(({ service }) => [service.slug, service]));
  return unique.size === 1 ? unique.values().next().value : null;
}

export function voicePhone(input, keypad = false) {
  if (keypad && !/^\d{8,17}$/.test(input)) return null;
  const phone = keypad ? (input.startsWith("00") ? "+" + input.slice(2) : "+221" + input) : input;
  return /^\+[1-9][0-9]{7,14}$/.test(phone) && (!keypad || input.startsWith("00") || input.length === 9) ? phone : null;
}

export async function handleFirstVisitVoice(request, config, { catalog, submit }) {
  const { url, token, account } = config;
  if (!url || !token || !/^AC[0-9a-f]{32}$/i.test(account ?? "")) return new Response("Téléphonie non configurée", { status: 503 });
  const query = new URL(request.url).search;
  const signature = request.headers.get("x-twilio-signature") ?? "";
  if (!signature) return new Response("Signature requise", { status: 401 });
  if (!request.headers.get("content-type")?.startsWith("application/x-www-form-urlencoded")) return new Response(null, { status: 415 });
  const raw = await request.text();
  if (raw.length > 16000) return new Response(null, { status: 413 });
  const form = new URLSearchParams(raw);
  const expected = voiceSignature(url + query, form, token);
  if (Buffer.byteLength(signature) !== expected.length || !timingSafeEqual(Buffer.from(signature), Buffer.from(expected))) {
    return new Response("Signature invalide", { status: 401 });
  }
  const callSid = form.get("CallSid") ?? "";
  if (form.get("AccountSid") !== account || !/^CA[0-9a-f]{32}$/i.test(callSid)) return new Response(null, { status: 403 });

  const state = new URLSearchParams(query);
  const step = state.get("step");
  const serviceSlug = state.get("service");
  const retry = state.get("retry") === "1";
  const digits = form.get("Digits") ?? "";
  const caller = voicePhone(form.get("From") ?? "");
  const gather = (next, prompt, params = {}, attributes = 'input="dtmf" numDigits="1"') => {
    const action = url + "?" + new URLSearchParams({ step: next, ...params });
    return xml(`<Gather ${attributes} method="POST" timeout="7" actionOnEmptyResult="true" action="${escape(action)}">${say(prompt)}</Gather>`);
  };
  const choose = (again = false) => gather("service",
    (again ? "Je n’ai pas reconnu un seul service. " : "Bonjour. Vous êtes en ligne avec l’assistant de premier rendez-vous. En cas d’urgence, contactez les urgences. ") +
    "Dites uniquement le nom du service. Pour être rappelé par l’accueil central, tapez zéro.",
    again ? { retry: "1" } : {}, 'input="dtmf speech" language="fr-FR" speechTimeout="auto" numDigits="1"');
  const number = (service, again = false) => gather("number",
    (again ? "Ce numéro n’est pas valide. " : "") + "Saisissez les neuf chiffres du numéro sénégalais, ou zéro zéro suivi de l’indicatif et du numéro international. Terminez par dièse. Cette saisie autorise le secrétariat à vous rappeler.",
    { service: service.slug, ...(again ? { retry: "1" } : {}) }, 'input="dtmf" finishOnKey="#"');

  if (!step) return choose();
  try {
    const services = await catalog();
    if (step === "service") {
      const speech = (form.get("SpeechResult") ?? "").slice(0, 180);
      const service = digits === "0" ? central : findVoiceService(speech, services);
      if (!service && !retry) return choose(true);
      const selected = service ?? central;
      if (!caller) return number(selected);
      return gather("consent", `Service : ${selected.name}. Pour autoriser le rappel au numéro de cet appel, tapez un. Pour saisir un autre numéro, tapez deux.`, { service: selected.slug });
    }

    const service = serviceSlug === central.slug ? central : services.find((entry) => entry.slug === serviceSlug);
    if (!service) return stop(unavailable);
    if (step === "consent" && digits === "2") return number(service);
    const phone = step === "number" ? voicePhone(digits, true) : step === "consent" && digits === "1" ? caller : null;
    if (!phone) {
      if (step === "number" && !retry) return number(service, true);
      return stop("Aucune demande n’a été envoyée. Vous pouvez rappeler ou passer par le site de l’hôpital.");
    }
    const callKey = createHash("sha256").update(account + callSid).digest("hex");
    await submit(callKey, service, phone);
    return stop(`Votre demande a été transmise à ${service.name}. Le secrétariat vous rappellera pour convenir d’un créneau. Attendez sa confirmation avant de vous déplacer.`);
  } catch {
    return stop(unavailable);
  }
}
