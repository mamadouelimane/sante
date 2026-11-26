// Application automatique des migrations SQL en production, à la fin du build Vercel.
//
// - Ne s'exécute que pour un déploiement de production Vercel (VERCEL_ENV=production) ou si MIGRATE_FORCE=1.
// - Se connecte avec POSTGRES_URL_NON_POOLING, fournie par l'intégration Supabase de Vercel (aucun secret en clair).
// - Tient un registre public.app_migrations ; à la première exécution, les migrations déjà appliquées à la main
//   (jusqu'à BASELINE inclus) sont seulement enregistrées.
// - Chaque migration s'exécute dans sa propre transaction ; en cas d'erreur, le build échoue et la version
//   précédente du site reste en ligne.
// - Un verrou consultatif empêche deux builds simultanés de migrer en même temps.
import { readFileSync, readdirSync } from "node:fs";
import { createHash } from "node:crypto";
import { join } from "node:path";
import pg from "pg";

const BASELINE = process.env.MIGRATE_BASELINE || "0129";
const DIR = join(process.cwd(), "supabase", "migrations");
const LOCK = 727274;

const env = process.env.VERCEL_ENV;
if (env !== "production" && process.env.MIGRATE_FORCE !== "1") {
  console.log(`[migrations] ignorées (environnement : ${env ?? "local"})`);
  process.exit(0);
}
const raw = process.env.POSTGRES_URL_NON_POOLING || process.env.MIGRATE_DATABASE_URL;
if (!raw) {
  console.warn("[migrations] POSTGRES_URL_NON_POOLING absente : migrations non appliquées");
  process.exit(0);
}
const url = new URL(raw);
url.searchParams.delete("sslmode");
url.searchParams.delete("supa");
const local = ["localhost", "127.0.0.1"].includes(url.hostname) || url.searchParams.has("host");

const files = readdirSync(DIR).filter((f) => /^\d{4}_.+\.sql$/.test(f)).sort();
const sum = (s) => createHash("sha256").update(s).digest("hex").slice(0, 16);

const client = new pg.Client({ connectionString: url.toString(), ssl: local ? false : { rejectUnauthorized: false }, statement_timeout: 600000 });
await client.connect();
try {
  await client.query("select pg_advisory_lock($1)", [LOCK]);
  await client.query(`create table if not exists public.app_migrations (
    name text primary key, checksum text, applied_at timestamptz not null default now(), baseline boolean not null default false)`);
  await client.query("alter table public.app_migrations enable row level security");
  await client.query("revoke all on public.app_migrations from anon, authenticated");

  const { rows } = await client.query("select name, checksum from public.app_migrations");
  const done = new Map(rows.map((r) => [r.name, r.checksum]));

  if (done.size === 0) {
    const base = files.filter((f) => f.slice(0, 4) <= BASELINE);
    for (const f of base) {
      await client.query("insert into public.app_migrations(name, checksum, baseline) values ($1, $2, true)", [f, sum(readFileSync(join(DIR, f), "utf8"))]);
      done.set(f, null);
    }
    console.log(`[migrations] registre initialisé : ${base.length} migrations déjà en place (jusqu'à ${BASELINE})`);
  }

  let applied = 0;
  for (const f of files) {
    const sql = readFileSync(join(DIR, f), "utf8");
    if (done.has(f)) {
      const prev = done.get(f);
      if (prev && prev !== sum(sql)) console.warn(`[migrations] attention : ${f} a été modifiée après application (non rejouée)`);
      continue;
    }
    const t0 = Date.now();
    try {
      await client.query("begin");
      await client.query(sql);
      await client.query("insert into public.app_migrations(name, checksum) values ($1, $2)", [f, sum(sql)]);
      await client.query("commit");
    } catch (e) {
      await client.query("rollback").catch(() => {});
      console.error(`[migrations] ÉCHEC de ${f} : ${e.message}`);
      process.exitCode = 1;
      break;
    }
    applied++;
    console.log(`[migrations] ${f} appliquée (${Date.now() - t0} ms)`);
  }
  if (applied > 0) await client.query("notify pgrst, 'reload schema'");
  if (!process.exitCode) console.log(`[migrations] terminé : ${applied} nouvelle(s) migration(s)`);
} finally {
  await client.query("select pg_advisory_unlock($1)", [LOCK]).catch(() => {});
  await client.end();
}
