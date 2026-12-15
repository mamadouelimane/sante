import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const cache = new Map();
function load(path) {
  if (cache.has(path)) return cache.get(path);
  const { outputText } = ts.transpileModule(readFileSync(path, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS },
  });
  const compiled = { exports: {} };
  new Function("require", "module", "exports", outputText)(
    (relative) => load(relative.startsWith("@/") ? resolve(lib, "..", relative.slice(2) + ".ts") : resolve(dirname(path), relative + ".ts")), compiled, compiled.exports,
  );
  cache.set(path, compiled.exports);
  return compiled.exports;
}
const lib = fileURLToPath(new URL("../src/lib/", import.meta.url));
const { canNavigate } = load(resolve(lib, "navigation-access.ts"));
const { workspacesFor } = load(resolve(lib, "workspaces.ts"));

test("une caisse ne montre ni supervision ni gestion des utilisateurs", () => {
  const staff = { role: "caisse" };
  assert.equal(canNavigate(staff, "/caisse"), true);
  assert.equal(canNavigate(staff, "/caisse/supervision"), false);
  assert.equal(canNavigate(staff, "/parametres/utilisateurs"), false);
});

test("l’accès aux résultats n’ouvre pas la réception des prélèvements", () => {
  const staff = { role: "medecin" };
  assert.equal(canNavigate(staff, "/labo"), true);
  assert.equal(canNavigate(staff, "/labo/reception"), false);
  assert.equal(canNavigate({ role: "labo" }, "/labo/reception"), true);
});

test("un raccourci ne peut pas élargir la permission de la page", () => {
  assert.equal(canNavigate({ role: "caisse" }, "/patients/nouveau?origine=menu", ["caisse"]), false);
  assert.equal(canNavigate({ role: "admin" }, "/parametres/fonction-inconnue"), false);
});

test("les espaces attribués respectent les rôles effectifs", () => {
  assert.deepEqual(workspacesFor("caisse", ["administration", "caisse"]).map(({ key }) => key), ["caisse"]);
  assert.deepEqual(workspacesFor("caisse", ["laboratoire"], ["labo"]).map(({ key }) => key), ["laboratoire"]);
  assert.equal(canNavigate({ role: "caisse", extra_roles: ["direction"] }, "/caisse/supervision"), true);
});

test("la protection des données reste réservée à l’administration, à la direction et aux archives", () => {
  assert.equal(canNavigate({ role: "admin" }, "/protection-donnees"), true);
  assert.equal(canNavigate({ role: "archives" }, "/protection-donnees"), true);
  assert.equal(canNavigate({ role: "caisse" }, "/protection-donnees"), false);
  assert.equal(canNavigate({ role: "archives" }, "/archives/dossiers-patients"), true);
  assert.equal(canNavigate({ role: "medecin" }, "/archives/dossiers-patients"), false);
  assert.equal(canNavigate({ role: "direction" }, "/parametres/sauvegardes/copies"), false);
});
