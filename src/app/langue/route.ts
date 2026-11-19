import { NextResponse, type NextRequest } from "next/server";
import { LANG_COOKIE, isLang } from "@/lib/i18n";

/** Changement de langue : /langue?l=wo&r=/portail (retour limité aux adresses internes). */
export function GET(req: NextRequest) {
  const l = req.nextUrl.searchParams.get("l");
  const r = req.nextUrl.searchParams.get("r") ?? "/";
  const back = r.startsWith("/") && !r.startsWith("//") && !r.startsWith("/\\") ? r : "/";
  const res = NextResponse.redirect(new URL(back, req.nextUrl.origin));
  if (isLang(l)) res.cookies.set(LANG_COOKIE, l, { path: "/", maxAge: 365 * 86400, sameSite: "lax" });
  return res;
}
