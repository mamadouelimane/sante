import { NextResponse } from "next/server";
export function POST() {
  const res = new NextResponse(null, { status: 204 });
  res.cookies.set("gs_code_asc", "", { path: "/suivi-communautaire/agents", maxAge: 0 });
  return res;
}
