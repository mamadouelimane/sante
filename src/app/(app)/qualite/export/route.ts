import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { toCsv } from "@/lib/csv";
import { period } from "@/lib/accounting";
import { CATEGORY, INC_STATUS, SITE } from "@/lib/quality";

/** Registre des événements indésirables (CSV), sans l'identité des déclarants. */
export async function GET(req: NextRequest) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const { data: me } = await supabase.from("profiles").select("role").eq("id", user?.id ?? "").maybeSingle();
  if (!["admin", "qualite", "direction"].includes(me?.role ?? "")) return new NextResponse("Accès refusé", { status: 403 });
  const { du, au } = period(Object.fromEntries(req.nextUrl.searchParams));
  const { data } = await supabase.from("incidents").select("number, occurred_at, category, severity, status, avoidable, infection_site, germ, multiresistant, root_causes, department:departments(code), corrective_actions(status)")
    .gte("occurred_at", du).lte("occurred_at", `${au}T23:59:59`).order("occurred_at");
  type R = { number: string; occurred_at: string; category: string; severity: number; status: string; avoidable: string | null; infection_site: string | null; germ: string | null; multiresistant: boolean | null; root_causes: string[]; department: { code: string | null } | null; corrective_actions: { status: string }[] };
  const rows = ((data ?? []) as unknown as R[]).map((e) => [e.number, e.occurred_at.slice(0, 10), CATEGORY[e.category], e.severity, e.department?.code ?? "", INC_STATUS[e.status].label, e.avoidable ?? "",
    e.infection_site ? SITE[e.infection_site] : "", e.germ ?? "", e.multiresistant ? "oui" : "", e.root_causes.join(" "), e.corrective_actions.length, e.corrective_actions.filter((a) => a.status === "fait").length]);
  return new NextResponse(toCsv([["N°", "Date", "Type", "Gravité", "Service", "État", "Évitable", "Site d'infection", "Germe", "BMR", "Facteurs", "Actions", "Actions faites"], ...rows]), {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="evenements-indesirables-${du}-${au}.csv"` },
  });
}
