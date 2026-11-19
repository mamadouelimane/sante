import { createClient } from "@/lib/supabase/server";

/** Reçoit les erreurs affichées à l'utilisateur (écran « Une erreur est survenue ») pour le journal de supervision. */
export async function POST(req: Request) {
  let body: { path?: string; message?: string; digest?: string } = {};
  try { body = await req.json(); } catch { return new Response(null, { status: 400 }); }
  const supabase = await createClient();
  await supabase.rpc("log_app_error", { p_path: String(body.path ?? "").slice(0, 300), p_message: String(body.message ?? "").slice(0, 1000),
    p_digest: String(body.digest ?? "").slice(0, 100) || null, p_user_agent: (req.headers.get("user-agent") ?? "").slice(0, 300) });
  return new Response(null, { status: 204 });
}
