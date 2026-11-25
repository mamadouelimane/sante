import { notFound } from "next/navigation";
import { getStaff } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, dateTimeFr } from "@/lib/format";
import { PrintButton } from "@/components/print-button";

export const metadata = { title: "Procès-verbal" };
const KIND: Record<string, string> = { information: "Information", decision: "Décision", recommandation: "Recommandation", vote: "Décision soumise au vote" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const staff = await getStaff();
  const { id } = await params;
  const supabase = await createClient();
  const [{ data: m }, { data: pv }, { data: c }] = await Promise.all([
    supabase.from("meetings").select("title, starts_at, location, external_participants").eq("id", id).maybeSingle(),
    supabase.from("meeting_pv").select("*, president:profiles!meeting_pv_president_id_fkey(full_name), secretary:profiles!meeting_pv_secretary_id_fkey(full_name)").eq("meeting_id", id).maybeSingle(),
    supabase.from("clinics").select("name, address").eq("id", staff.clinic_id).maybeSingle(),
  ]);
  if (!m || !pv) notFound();
  const [{ data: items }, { data: parts }, { data: valid }] = await Promise.all([
    supabase.from("meeting_pv_items").select("*").eq("pv_id", pv.id).order("position").order("id"),
    supabase.from("meeting_participants").select("response, present, profile:profiles(full_name)").eq("meeting_id", id),
    pv.content_hash ? supabase.rpc("pv_verify", { p_pv: pv.id }) : Promise.resolve({ data: null }),
  ]);
  const ps = ((parts ?? []) as unknown as { response: string; present: boolean | null; profile: { full_name: string } | null }[]).sort((a, b) => (a.profile?.full_name ?? "").localeCompare(b.profile?.full_name ?? ""));
  const names = (l: typeof ps) => l.map((p) => p.profile?.full_name).join(", ") || "néant";
  const presents = ps.filter((p) => p.present), excuses = ps.filter((p) => !p.present && p.response === "decline"), absents = ps.filter((p) => !p.present && p.response !== "decline");
  const pres = pv.president as { full_name: string } | null, sec = pv.secretary as { full_name: string } | null;
  return (
    <div className="mx-auto max-w-[780px] bg-white p-10 text-[14.5px] leading-relaxed text-black print:p-0" data-pv-print>
      <div className="mb-6 flex justify-end print:hidden"><PrintButton /></div>
      {pv.status !== "signe" && <p className="mb-4 rounded border border-red-300 bg-red-50 p-2 text-center text-sm font-semibold text-red-700">PROJET — NON SIGNÉ</p>}
      <header className="mb-8 text-center">
        <div className="font-bold uppercase">{c?.name}</div><div className="text-sm">{c?.address}</div>
        <h1 className="mt-6 text-xl font-bold uppercase tracking-wide">Procès-verbal{pv.number ? ` n° ${pv.number}` : ""}</h1>
        <div className="mt-1 font-semibold">{pv.instance}</div>
        <div className="text-sm">Séance du {dateFr(m.starts_at)}{m.location ? ` · ${m.location}` : ""}{pv.opened_at ? ` · de ${pv.opened_at.slice(0, 5)}` : ""}{pv.closed_at ? ` à ${pv.closed_at.slice(0, 5)}` : ""}</div>
      </header>
      <section className="mb-6 space-y-1">
        <p><b>Président de séance :</b> {pres?.full_name ?? "—"} · <b>Secrétaire de séance :</b> {sec?.full_name ?? "—"}</p>
        <p><b>Présents ({presents.length}) :</b> {names(presents)}</p>
        <p><b>Excusés :</b> {names(excuses)}</p>
        <p><b>Absents :</b> {names(absents)}</p>
        {m.external_participants && <p><b>Invités :</b> {m.external_participants}</p>}
        {pv.quorum_required !== null && <p><b>Quorum :</b> {presents.length} membre(s) présent(s) pour {pv.quorum_required} requis : le quorum {presents.length >= pv.quorum_required ? "est atteint, la séance peut valablement délibérer" : "n'est pas atteint"}.</p>}
      </section>
      {pv.preamble && <p className="mb-6">{pv.preamble}</p>}
      <section className="mb-6"><h2 className="mb-2 font-bold uppercase">Ordre du jour</h2><ol className="list-decimal pl-6">{(items ?? []).map((i) => <li key={i.id}>{i.title}</li>)}</ol></section>
      {(items ?? []).map((i) => (
        <section key={i.id} className="mb-5 break-inside-avoid">
          <h3 className="font-bold">{i.position}. {i.title}</h3>
          {i.discussion && <p className="mt-1 whitespace-pre-wrap">{i.discussion}</p>}
          {i.decision && <p className="mt-1 whitespace-pre-wrap"><b>{KIND[i.decision_kind] ?? "Décision"} : </b>{i.decision}</p>}
          {i.decision_kind === "vote" && <p className="mt-1">Résultat du vote : {i.votes_for ?? 0} voix pour, {i.votes_against ?? 0} contre, {i.votes_abstain ?? 0} abstention(s) — {(i.votes_for ?? 0) > (i.votes_against ?? 0) ? "adopté" : "rejeté"}.</p>}
        </section>))}
      {pv.conclusion && <p className="mt-6">{pv.conclusion}</p>}
      <footer className="mt-12 grid grid-cols-2 gap-8 text-center">
        <div><div className="font-semibold">Le secrétaire de séance</div><div>{sec?.full_name}</div><div className="mt-2 text-xs">{pv.secretary_signed_at ? `Signé électroniquement le ${dateTimeFr(pv.secretary_signed_at)}` : "Non signé"}</div></div>
        <div><div className="font-semibold">Le président de séance</div><div>{pres?.full_name}</div><div className="mt-2 text-xs">{pv.president_signed_at ? `Signé électroniquement le ${dateTimeFr(pv.president_signed_at)}` : "Non signé"}</div></div>
      </footer>
      {pv.content_hash && <p className="mt-10 border-t pt-2 text-center font-mono text-[10px] text-gray-600">Empreinte SHA-256 du contenu signé : {pv.content_hash} {valid === false ? "— CONTENU MODIFIÉ" : ""}</p>}
    </div>
  );
}
