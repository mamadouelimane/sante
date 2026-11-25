import { notFound } from "next/navigation";
import { getStaff } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr } from "@/lib/format";
import { PrintButton } from "@/components/print-button";

export const metadata = { title: "Courrier" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const staff = await getStaff();
  const { id } = await params;
  const supabase = await createClient();
  const [{ data: m }, { data: c }] = await Promise.all([
    supabase.from("mail_items").select("number, mail_date, correspondent, correspondent_address, subject, body, signatory, status, direction").eq("id", id).maybeSingle(),
    supabase.from("clinics").select("name, address, phone, email").eq("id", staff.clinic_id).maybeSingle(),
  ]);
  if (!m || m.direction !== "sortant") notFound();
  return (
    <div className="mx-auto max-w-[760px] bg-white p-10 text-[15px] leading-relaxed text-black print:p-0">
      <div className="mb-6 flex justify-end print:hidden"><PrintButton /></div>
      {m.status !== "valide" && m.status !== "envoye" && <p className="mb-4 rounded border border-red-300 bg-red-50 p-2 text-center text-sm font-semibold text-red-700 print:border-red-700">PROJET — NON SIGNÉ</p>}
      <header className="mb-10 flex justify-between gap-6">
        <div><div className="text-lg font-bold">{c?.name}</div><div className="text-sm">{c?.address}</div><div className="text-sm">{[c?.phone, c?.email].filter(Boolean).join(" · ")}</div></div>
        <div className="text-right text-sm">N° {m.number}<br />Le {dateFr(m.mail_date)}</div>
      </header>
      <div className="mb-8 ml-auto w-1/2"><div className="font-semibold">{m.correspondent}</div><div className="whitespace-pre-wrap text-sm">{m.correspondent_address}</div></div>
      <p className="mb-6"><span className="font-semibold">Objet : </span>{m.subject}</p>
      <div className="whitespace-pre-wrap">{m.body}</div>
      <div className="mt-12 ml-auto w-1/2 text-center"><div className="font-semibold">{m.signatory ?? "La Direction"}</div></div>
    </div>
  );
}
