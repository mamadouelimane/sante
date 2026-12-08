/**
 * Configure la connexion PostgreSQL du migrateur. La politique TLS est définie
 * ici pour éviter qu'un paramètre de l'URL ne remplace la vérification.
 */
export function migrationConnection(raw, trustedCa) {
  const url = new URL(raw);
  if (!["postgres:", "postgresql:"].includes(url.protocol)) throw new Error("URL PostgreSQL invalide");

  const socket = url.searchParams.get("host");
  if (socket !== null && !socket.startsWith("/")) {
    throw new Error("Utilisez le nom du serveur dans l’adresse PostgreSQL");
  }
  const local = socket !== null || ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  for (const param of ["ssl", "sslmode", "sslcert", "sslkey", "sslrootcert", "uselibpqcompat", "supa"]) {
    url.searchParams.delete(param);
  }

  const ca = trustedCa?.trim();
  const ssl = local ? false : { rejectUnauthorized: true, ...(ca ? { ca } : {}) };
  return { connectionString: url.toString(), ssl };
}
