import { NextResponse } from "next/server";

/** Efface le cookie qui a transporté la clé d'automate (appelé une fois la clé affichée). */
export function POST() {
  const res = new NextResponse(null, { status: 204 });
  res.cookies.set("gs_cle_automate", "", { path: "/labo/automates", maxAge: 0 });
  return res;
}
