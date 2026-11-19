import { NextResponse } from "next/server";
export function POST() {
  const res = new NextResponse(null, { status: 204 });
  res.cookies.set("gs_cle_pacs", "", { path: "/imagerie/pacs", maxAge: 0 });
  return res;
}
