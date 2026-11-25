import Link from "next/link";
import { Badge, Card, Field, Input, LinkButton, Notice, PageHeader } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, fullName } from "@/lib/format";
import { MODALITY } from "@/lib/labels";
import { saveDevice } from "../safety-actions";

export const metadata = { title: "Planning des appareils d'imagerie" };
export const dynamic = "force-dynamic";
const hm = (iso: string) => new Date(iso).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: "Africa/Dakar" });

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "medecin", "imagerie", "accueil", "direction"]);
  const sp = await searchParams;
  const day = sp.jour ?? new Date().toISOString().slice(0, 10);
  const supabase = await createClient();
  const [{ data: devices }, { data: orders }, { count: unassigned }] = await Promise.all([
    supabase.from("imaging_devices").select("*").order("modality").order("name"),
    supabase.from("imaging_orders").select("id, number, exam_name, scheduled_at, duration_min, device_id, urgency, protocol, modality, patient:patients(first_name, last_name)")
      .eq("status", "planifiee").gte("scheduled_at", `${day}T00:00:00Z`).lt("scheduled_at", `${day}T23:59:59Z`).order("scheduled_at"),
    supabase.from("imaging_orders").select("id", { count: "exact", head: true }).eq("status", "demandee"),
  ]);
  const admin = can(staff, ["admin", "imagerie"]);
  type P = { first_name: string; last_name: string };
  return (
    <>
      <PageHeader title="Planning par appareil" subtitle={dateFr(day)} actions={<><LinkButton variant="secondary" href="/imagerie?vue=a-faire">{unassigned ?? 0} demande(s) à planifier</LinkButton><LinkButton variant="secondary" href="/imagerie">Imagerie</LinkButton></>} />
      {sp.ok && <Notice tone="ok">Appareil enregistré.</Notice>}
      {sp.erreur && <Notice tone="danger"><span data-erreur>{sp.erreur}</span></Notice>}
      <form className="mb-6 flex items-end gap-2"><Input type="date" name="jour" defaultValue={day} aria-label="Jour" className="w-auto" /><button className="h-10 rounded-[10px] border border-line-strong bg-surface px-3 text-sm font-semibold">Afficher</button></form>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {[...(devices ?? []), { id: "", name: "Sans appareil attribué", modality: "", room: null, opens: "", closes: "", active: true }].map((d) => {
          const slots = (orders ?? []).filter((o) => (o.device_id ?? "") === d.id);
          if (!d.id && slots.length === 0) return null;
          const busy = slots.reduce((a, o) => a + (o.duration_min ?? 15), 0);
          const open = d.opens ? (Number(d.closes.slice(0, 2)) * 60 + Number(d.closes.slice(3, 5))) - (Number(d.opens.slice(0, 2)) * 60 + Number(d.opens.slice(3, 5))) : 0;
          return (
            <Card key={d.id || "none"} title={d.name} actions={d.modality ? <Badge tone={d.active ? "neutral" : "warn"}>{MODALITY[d.modality] ?? d.modality}{d.active ? "" : " · inactif"}</Badge> : undefined}>
              <div className="flex flex-col gap-1 text-sm" data-device={d.name}>
                {d.id && <p className="text-xs text-muted">{d.room ?? ""} · {d.opens.slice(0, 5)}–{d.closes.slice(0, 5)} · occupation {open ? Math.round((busy / open) * 100) : 0} %</p>}
                {slots.length === 0 && <p className="text-muted">Aucun rendez-vous.</p>}
                {slots.map((o) => (
                  <Link key={o.id} href={`/imagerie/${o.id}`} className="flex justify-between gap-2 rounded-lg border border-line px-2 py-1 hover:bg-surface-2" data-slot>
                    <span><b>{hm(o.scheduled_at!)}</b> · {o.duration_min ?? 15} min · {fullName(o.patient as unknown as P)}</span>
                    <span className="text-xs">{o.exam_name}{o.urgency === "urgente" && <Badge tone="danger">Urgent</Badge>}</span>
                  </Link>
                ))}
              </div>
            </Card>
          );
        })}
      </div>
      {admin && (
        <Card title="Ajouter un appareil" className="mt-6">
          <form action={saveDevice} className="flex flex-wrap items-end gap-3">
            <Field label="Nom"><Input name="name" required /></Field>
            <Field label="Modalité"><select name="modality" className="rounded-lg border border-line px-3 py-2 text-sm">{Object.entries(MODALITY).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
            <Field label="Salle"><Input name="room" /></Field>
            <Field label="Ouverture"><Input name="opens" type="time" defaultValue="08:00" /></Field>
            <Field label="Fermeture"><Input name="closes" type="time" defaultValue="18:00" /></Field>
            <Submit variant="secondary">Ajouter</Submit>
          </form>
        </Card>
      )}
    </>
  );
}
