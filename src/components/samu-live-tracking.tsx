"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { createBrowserSupabase } from "@/lib/supabase/client";
import { CALL_STATUS, osm } from "@/lib/samu";
import { timeFr } from "@/lib/format";

type Mission = {
  id: string; number: number; status: string; vehicle: string; latitude: number | null; longitude: number | null;
  position_at: string | null; tracking_from: string | null; eta: string | null; eta_source: string | null; server_now: string;
};
const SIGNAL_TIMEOUT = 90_000;
type Receipt = { incident_id: string; call_id: string; call_number: number; kind: "retard" | "gps";
  received_at: string | null; reminded_at: string | null; escalated_at: string | null; may_ack: boolean };

export function SamuLiveTracking({ callId, transportOnly = false }: { callId?: string; transportOnly?: boolean }) {
  const [missions, setMissions] = useState<Mission[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [connectionError, setConnectionError] = useState(false);
  const [now, setNow] = useState(0);
  const [receipts, setReceipts] = useState<Receipt[]>([]);
  const [receiptError, setReceiptError] = useState("");
  const [ackPending, setAckPending] = useState<string | null>(null);
  const team = transportOnly ? "urgences" : "samu";

  useEffect(() => {
    let active = true, running = false;
    let clockAnchor: { server: number; local: number } | null = null;
    const db = createBrowserSupabase();
    function tick() {
      if (clockAnchor) setNow(clockAnchor.server + performance.now() - clockAnchor.local);
    }
    async function refresh() {
      if (running) return;
      running = true;
      try {
        const [{ data, error }, alerts] = await Promise.all([
          db.rpc("samu_live_missions", { p_call: callId ?? null, p_transport_only: transportOnly }),
          db.rpc("read_samu_tracking_receipts", { p_call: callId ?? null, p_team: team }),
        ]);
        if (!active) return;
        setConnectionError(!!(error || alerts.error));
        if (!alerts.error) setReceipts((alerts.data ?? []) as Receipt[]);
        if (!error) {
          const rows = (data ?? []) as Mission[];
          if (rows[0]?.server_now) clockAnchor = { server: Date.parse(rows[0].server_now), local: performance.now() };
          setMissions(rows);
        }
      } catch {
        if (active) setConnectionError(true);
      } finally {
        if (active) { setLoaded(true); tick(); }
        running = false;
      }
    }
    void refresh();
    const timer = window.setInterval(() => void refresh(), 10_000);
    const clock = window.setInterval(tick, 1000);
    return () => { active = false; window.clearInterval(timer); window.clearInterval(clock); };
  }, [callId, transportOnly, team]);

  async function acknowledge(id: string) {
    setAckPending(id);
    setReceiptError("");
    try {
      const { error } = await createBrowserSupabase().rpc("ack_samu_tracking", { p_incident: id, p_team: team });
      if (error) setReceiptError(error.message);
    } catch {
      setReceiptError("Accusé de réception indisponible.");
    } finally {
      setAckPending(null);
    }
  }

  if (!loaded) return <p className="text-sm text-muted">Chargement du suivi…</p>;
  return <div className="space-y-3 text-sm" data-samu-live>
    {connectionError && <p role="status" className="font-semibold text-danger">Actualisation indisponible · dernières données affichées.</p>}
    {receiptError && <p role="alert" className="font-semibold text-danger">{receiptError}</p>}
    {receipts.map(r => <div key={r.incident_id} id={`suivi-${r.call_id}-${r.kind}`} data-incident={r.kind} data-incident-call={r.call_id}
      className="space-y-1 rounded-lg border border-line p-3">
      <p className="font-semibold">Appel n° {r.call_number} · {r.kind === "gps" ? "Signal GPS perdu" : "Arrivée estimée dépassée"}</p>
      {r.escalated_at && <div className="space-y-1">
        <p className="font-semibold text-danger">Escalade envoyée à {timeFr(r.escalated_at)}.</p>
        <Link className="font-semibold text-primary" href={`/samu/escalades/${r.incident_id}?equipe=${team}`}>Voir le traitement de l’escalade</Link>
      </div>}
      {r.received_at ? <p>Réception confirmée à {timeFr(r.received_at)}.</p> : <>
        {r.reminded_at && <p className="font-semibold text-danger">Relance envoyée à {timeFr(r.reminded_at)}.</p>}
        {r.may_ack && <button type="button" disabled={ackPending !== null} className="rounded-lg border border-line px-3 py-2 font-semibold"
          onClick={() => void acknowledge(r.incident_id)}>Accuser réception</button>}
      </>}
    </div>)}
    {!missions.length && !connectionError && <p className="text-muted">Aucune intervention à suivre.</p>}
    {missions.map(m => {
      const since = m.tracking_from ? Date.parse(m.tracking_from) : now;
      const fix = m.position_at ? Date.parse(m.position_at) : null;
      const last = fix !== null && fix >= since ? fix : null;
      const stale = now - (last ?? since) >= SIGNAL_TIMEOUT;
      const delay = m.eta ? now - Date.parse(m.eta) : 0;
      return <article key={m.id} className="min-w-0 space-y-1 break-words rounded-lg border border-line p-3" data-live-call={m.id}>
        <p className="font-semibold">{callId ? m.vehicle : <Link href={`/samu/appel/${m.id}`} className="text-primary">Appel n° {m.number} · {m.vehicle}</Link>}</p>
        <p>{CALL_STATUS[m.status]?.label}</p>
        {last !== null && m.latitude !== null && m.longitude !== null
          ? <a className="text-primary underline" href={osm(m.latitude, m.longitude)} target="_blank" rel="noopener noreferrer">Position à {timeFr(m.position_at!)} · Carte</a>
          : <p className="text-muted">En attente de la première position de ce véhicule.</p>}
        {stale && <p role="status" className="font-semibold text-danger">Alerte GPS · aucune position récente depuis 90 secondes.</p>}
        {m.status === "transport" && <p>{m.eta ? `Arrivée estimée à ${timeFr(m.eta)} · ${m.eta_source === "prealerte" ? "préalerte" : "estimation de l’équipe"}` : "Arrivée estimée à renseigner."}</p>}
        {delay >= 1000 && <p role="status" className="font-semibold text-danger">Alerte retard · heure d’arrivée estimée dépassée.</p>}
      </article>;
    })}
  </div>;
}

export function SamuGpsSharing({ callId, vehicleId }: { callId: string; vehicleId: string }) {
  const [sharing, setSharing] = useState(false);
  const [status, setStatus] = useState("");
  useEffect(() => {
    if (!sharing) return;
    let active = true, running = false;
    const db = createBrowserSupabase();
    function send() {
      if (running || document.visibilityState !== "visible") return;
      if (!navigator.geolocation) {
        setStatus("Géolocalisation indisponible.");
        setSharing(false);
        return;
      }
      running = true;
      navigator.geolocation.getCurrentPosition(async ({ coords }) => {
        if (!active) return;
        try {
          const { error } = await db.rpc("publish_samu_live_position", {
            p_call: callId, p_vehicle: vehicleId,
            p_lat: Number(coords.latitude.toFixed(6)), p_lng: Number(coords.longitude.toFixed(6)),
          });
          if (active) setStatus(error ? "Position non transmise. Vérifiez la connexion et l’affectation." : "Position transmise.");
        } catch {
          if (active) setStatus("Position non transmise. Vérifiez la connexion.");
        } finally {
          running = false;
        }
      }, () => {
        running = false;
        if (active) setStatus("Position indisponible. Vérifiez l’autorisation et le signal.");
      }, { enableHighAccuracy: true, maximumAge: 0, timeout: 12_000 });
    }
    send();
    const timer = window.setInterval(send, 20_000);
    return () => { active = false; window.clearInterval(timer); };
  }, [sharing, callId, vehicleId]);

  return <div className="mt-3 space-y-2 text-sm">
    <button type="button" className="rounded-lg border border-line px-3 py-2 font-semibold" aria-pressed={sharing}
      onClick={() => { setSharing(!sharing); setStatus(sharing ? "Partage GPS arrêté." : "Recherche de la position…"); }}>
      {sharing ? "Arrêter le partage GPS" : "Démarrer le partage GPS"}
    </button>
    <p className="text-muted">Une position toutes les 20 secondes pendant que cet écran reste visible.</p>
    {status && <p role="status">{status}</p>}
  </div>;
}
