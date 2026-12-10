"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";

const clip = "/hopital/accueil-hopital.mp4";
const poster = "/hopital/accueil.webp";

function playVideo(element: HTMLVideoElement) {
  if (!element.getAttribute("src")) element.src = clip;
  element.muted = true;
  void element.play().catch(() => {
    // Le bouton reste disponible si le navigateur refuse la lecture automatique.
  });
}

export function HospitalHeroMedia() {
  const video = useRef<HTMLVideoElement>(null);
  const preference = useRef<"automatique" | "lecture" | "pause">("automatique");
  const [playing, setPlaying] = useState(false);
  const [failed, setFailed] = useState(false);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const element = video.current;
    if (!element || failed) return;
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
    let visible = false;
    const sync = () => {
      if (!visible || document.hidden || preference.current === "pause"
        || (preference.current === "automatique" && (motion.matches || connection?.saveData))) {
        element.pause();
      } else {
        playVideo(element);
      }
    };
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      sync();
    }, { threshold: 0.05 });
    observer.observe(element);
    motion.addEventListener("change", sync);
    document.addEventListener("visibilitychange", sync);
    return () => {
      observer.disconnect();
      motion.removeEventListener("change", sync);
      document.removeEventListener("visibilitychange", sync);
      element.pause();
    };
  }, [failed]);

  return <>
    <div className="hero-photo-backdrop" aria-hidden>
      <Image src={poster} alt="" fill unoptimized loading="eager" sizes="100vw" />
      {!failed && <video ref={video} muted playsInline loop preload="none" data-ready={ready}
        onLoadedData={() => setReady(true)}
        onPlaying={() => setPlaying(true)} onPause={() => setPlaying(false)}
        onError={() => { setFailed(true); setPlaying(false); }} />}
    </div>
    {!failed && <button type="button" className="hero-video-toggle" onClick={() => {
      if (playing) {
        preference.current = "pause";
        video.current?.pause();
      } else {
        preference.current = "lecture";
        if (video.current) playVideo(video.current);
      }
    }}>{playing ? "Mettre la vidéo en pause" : "Lire la vidéo"}</button>}
  </>;
}
