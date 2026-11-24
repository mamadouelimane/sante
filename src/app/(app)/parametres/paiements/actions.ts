"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createServiceClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str } from "@/lib/format";
import { resolveAccount, testCredentials, type Account, type Provider } from "@/lib/mobile-money";
import { traceCall } from "@/lib/connector-trace";
import { seal, unseal } from "@/lib/secrets";

export async function savePaymentAccount(provider: Provider, f: FormData) {
  const staff = await requireRole(["admin"]);
  if (!["wave", "orange_money"].includes(provider)) redirect("/parametres/paiements");
  const db = createServiceClient();
  const { data: cur } = await db.from("payment_accounts").select("*").eq("clinic_id", staff.clinic_id).eq("provider", provider).maybeSingle();
  const mode = str(f.get("mode")) === "live" ? "live" : "test";
  const row = {
    clinic_id: staff.clinic_id, provider, mode, enabled: f.get("enabled") !== "false",
    // un champ laissé vide conserve la valeur enregistrée
    api_key: str(f.get("api_key")) ?? cur?.api_key ?? null,
    webhook_secret: str(f.get("webhook_secret")) ?? cur?.webhook_secret ?? null,
    merchant_key: str(f.get("merchant_key")) ?? cur?.merchant_key ?? null,
    updated_by: staff.id, updated_at: new Date().toISOString(),
  };
  // contrôles sur les valeurs en clair, puis chiffrement au repos (GRAVITY_SECRETS_KEY)
  const plain = { api_key: unseal(row.api_key), webhook_secret: unseal(row.webhook_secret), merchant_key: unseal(row.merchant_key) };
  const envWave = provider === "wave" && !!process.env.GRAVITY_WAVE_API_KEY;
  const envOm = provider === "orange_money" && !!process.env.GRAVITY_ORANGE_MONEY_CLIENT_ID;
  if (mode === "live" && !envWave && !envOm) {
    const missing = provider === "wave"
      ? (!plain.api_key || !plain.webhook_secret) && "la clé API et le secret du webhook"
      : (!plain.api_key || !plain.merchant_key || !plain.api_key.includes(":")) && "client_id:client_secret et la merchant_key";
    if (missing) redirect(`/parametres/paiements?erreur=${encodeURIComponent(`Mode réel impossible : indiquez ${missing}.`)}`);
  }
  const { error } = await db.from("payment_accounts").upsert({ ...row, api_key: seal(plain.api_key), webhook_secret: seal(plain.webhook_secret), merchant_key: seal(plain.merchant_key) });
  if (error) redirect(`/parametres/paiements?erreur=${encodeURIComponent(error.message)}`);
  await db.from("audit_log").insert({ clinic_id: staff.clinic_id, user_id: staff.id, table_name: "payment_accounts", action: `UPDATE ${provider} ${mode}`, row_id: provider });
  revalidatePath("/parametres/paiements");
  redirect("/parametres/paiements?ok=1");
}

export async function testPaymentAccount(provider: Provider) {
  const staff = await requireRole(["admin"]);
  const { data } = await createServiceClient().from("payment_accounts").select("*").eq("clinic_id", staff.clinic_id).eq("provider", provider).maybeSingle();
  const acc = resolveAccount((data ?? { provider, mode: "live", enabled: true, api_key: null, webhook_secret: null, merchant_key: null }) as Account);
  const t0 = Date.now();
  const r = await testCredentials(acc as Account);
  await traceCall(provider, "vérification des identifiants", r.ok, Date.now() - t0, r.detail);
  redirect(`/parametres/paiements?${r.ok ? "ok=test" : `erreur=${encodeURIComponent(r.detail)}`}`);
}
