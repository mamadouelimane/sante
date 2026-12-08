import assert from "node:assert/strict";
import { test } from "node:test";
import { migrationConnection } from "../scripts/migration-connection.mjs";

test("une connexion distante vérifie le certificat, malgré les options de l'URL", () => {
  const config = migrationConnection("postgresql://postgres@db.example/db?sslmode=disable&ssl=false&sslrootcert=path");
  assert.deepEqual(config.ssl, { rejectUnauthorized: true });
  assert.equal(config.connectionString, "postgresql://postgres@db.example/db");
});

test("une autorité privée est acceptée sans désactiver la vérification", () => {
  assert.deepEqual(migrationConnection("postgres://db.example/db", " CERTIFICAT ").ssl,
    { rejectUnauthorized: true, ca: "CERTIFICAT" });
});

test("seuls les hôtes de boucle locale et les sockets Unix désactivent TLS", () => {
  assert.equal(migrationConnection("postgres://localhost/app").ssl, false);
  assert.equal(migrationConnection("postgres://[::1]/app").ssl, false);
  assert.equal(migrationConnection("postgres:///app?host=%2Fvar%2Frun%2Fpostgresql").ssl, false);
  assert.throws(() => migrationConnection("postgres://localhost/app?host=db.example"));
});
