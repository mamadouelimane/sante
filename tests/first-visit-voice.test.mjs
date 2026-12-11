import assert from "node:assert/strict";
import test from "node:test";
import { handleFirstVisitVoice, voiceSignature } from "../src/lib/first-visit-voice.mjs";

const url = "https://gravity.example/api/telephonie/premier-rendez-vous";
const account = "AC" + "a".repeat(32);
const config = { url, account, token: "fake-token" };
const services = [
  { slug: "neurologie", name: "Neurologie", aliases: ["neuro"] },
  { slug: "orl", name: "ORL", aliases: ["o r l"] },
];
const send = (query = "", fields = {}, signed = true, caller = "+221770000000") => {
  const form = new URLSearchParams({ AccountSid: account, CallSid: "CA" + "b".repeat(32), From: caller, ...fields });
  return new Request(url + query, {
    method: "POST",
    body: form,
    headers: { "X-Twilio-Signature": signed ? voiceSignature(url + query, form, config.token) : "fake" },
  });
};

test("appel signé : reconnaissance, consentement, transmission et clé stable en cas de renvoi", async () => {
  const rows = new Map();
  const deps = { catalog: async () => services, submit: async (id, s, phone) => rows.set(id, [s.slug, phone]) };
  const welcome = await handleFirstVisitVoice(send(), config, deps);
  assert.equal(welcome.status, 200);
  assert.match(await welcome.text(), /input="dtmf speech"/);
  const choice = await handleFirstVisitVoice(send("?step=service", { SpeechResult: "Le service de neurologie" }), config, deps);
  assert.match(await choice.text(), /step=consent&amp;service=neurologie/);
  assert.equal(rows.size, 0);
  const finalQuery = "?step=consent&service=neurologie";
  const result = await handleFirstVisitVoice(send(finalQuery, { Digits: "1" }), config, deps);
  assert.match(await result.text(), /demande a été transmise/);
  await handleFirstVisitVoice(send(finalQuery, { Digits: "1" }), config, deps);
  assert.deepEqual([...rows.values()], [["neurologie", "+221770000000"]]);
});

test("numéro masqué, reconnaissance ambiguë et tentative de falsification", async () => {
  let rows = 0;
  const deps = { catalog: async () => services, submit: async () => { rows++; } };
  const query = "?step=number&service=accueil-central";
  assert.equal((await handleFirstVisitVoice(send(query, { Digits: "770000000" }, false), config, deps)).status, 401);
  const choice = await handleFirstVisitVoice(send("?step=service", { SpeechResult: "ORL ou neurologie" }), config, deps);
  assert.match(await choice.text(), /retry=1/);
  const alternate = await handleFirstVisitVoice(send("?step=service&retry=1", {}, true, "anonymous"), config, deps);
  assert.match(await alternate.text(), /step=number&amp;service=accueil-central/);
  const invalid = await handleFirstVisitVoice(send(query, { Digits: "123" }), config, deps);
  assert.match(await invalid.text(), /Ce numéro n’est pas valide/);
  assert.equal(rows, 0);
  const accepted = await handleFirstVisitVoice(send(query, { Digits: "770000000" }), config, deps);
  assert.match(await accepted.text(), /demande a été transmise/);
  assert.equal(rows, 1);
});

test("configuration absente et erreur de stockage sans confirmation trompeuse", async () => {
  const deps = { catalog: async () => services, submit: async () => { throw new Error("database"); } };
  assert.equal((await handleFirstVisitVoice(send(), {}, deps)).status, 503);
  const response = await handleFirstVisitVoice(send("?step=consent&service=orl", { Digits: "1" }), config, deps);
  assert.match(await response.text(), /n’a pas pu être transmise/);
});
