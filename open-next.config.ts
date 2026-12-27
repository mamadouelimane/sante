import { defineCloudflareConfig } from "@opennextjs/cloudflare";

// Pas de cache statique intercepté afin de préserver les sessions Supabase par cookie.
export default defineCloudflareConfig({});
