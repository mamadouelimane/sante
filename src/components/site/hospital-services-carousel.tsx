"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";

export type HospitalServiceCard = {
  slug: string;
  name: string;
  image: string;
  poleKey: string;
  poleName: string;
};

function searchText(value: string) {
  return value.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase("fr");
}

export function HospitalServicesCarousel({ services }: { services: HospitalServiceCard[] }) {
  const list = useRef<HTMLUListElement>(null);
  const listId = useId();
  const filterId = useId();
  const searchId = useId();
  const [pole, setPole] = useState("");
  const [query, setQuery] = useState("");
  const [edges, setEdges] = useState({ start: true, end: false });
  const groups = Array.from(new Map(services.map(({ poleKey, poleName }) => [poleKey, poleName])));
  const terms = searchText(query).trim().split(/\s+/).filter(Boolean);
  const shown = services.filter(({ name, poleKey, poleName }) => {
    const label = searchText(`${name} ${poleName}`);
    return (!pole || poleKey === pole) && terms.every((term) => label.includes(term));
  });

  useEffect(() => {
    const element = list.current;
    if (!element) return;
    element.scrollLeft = 0;
    const sync = () => {
      const start = element.scrollLeft <= 2;
      const end = element.scrollLeft + element.clientWidth >= element.scrollWidth - 2;
      setEdges((old) => old.start === start && old.end === end ? old : { start, end });
    };
    sync();
    element.addEventListener("scroll", sync, { passive: true });
    const resize = new ResizeObserver(sync);
    resize.observe(element);
    return () => {
      element.removeEventListener("scroll", sync);
      resize.disconnect();
    };
  }, [pole, query]);

  function scroll(direction: number) {
    const element = list.current;
    if (!element) return;
    const cards = element.children;
    const first = cards[0] as HTMLElement | undefined;
    const second = cards[1] as HTMLElement | undefined;
    const distance = first && second ? second.offsetLeft - first.offsetLeft : element.clientWidth;
    const steps = Math.max(1, Math.floor(element.clientWidth / distance));
    element.scrollBy({
      left: direction * distance * steps,
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
    });
  }

  return <>
    <div className="hospital-carousel-controls">
      <div className="hospital-carousel-filter">
        <label htmlFor={searchId}>Rechercher un service</label>
        <input id={searchId} type="search" value={query} aria-controls={listId}
          className="rounded border px-3 py-2"
          onChange={(event) => setQuery(event.currentTarget.value)} />
        <label htmlFor={filterId}>Pôle</label>
        <select id={filterId} value={pole} onChange={(event) => setPole(event.currentTarget.value)}>
          <option value="">Tous les pôles</option>
          {groups.map(([key, name]) => <option value={key} key={key}>{name}</option>)}
        </select>
        <span role="status">{shown.length} service{shown.length === 1 ? "" : "s"}</span>
      </div>
      <div className="hospital-carousel-buttons">
        <button type="button" aria-label="Services précédents" aria-controls={listId} disabled={edges.start} onClick={() => scroll(-1)}>←</button>
        <button type="button" aria-label="Services suivants" aria-controls={listId} disabled={edges.end} onClick={() => scroll(1)}>→</button>
      </div>
    </div>
    {shown.length === 0 && <p className="my-3">Aucun service trouvé. Modifiez la recherche ou choisissez un autre pôle.</p>}
    <ul ref={list} id={listId} className="hospital-featured-grid" aria-label="Services de l’hôpital">
      {shown.map(({ slug, name, image, poleName }) => (
        <li key={slug}>
          <Link href={`/bienvenue/services/${slug}`} className="hospital-featured-link" prefetch={false}>
            <div className="hospital-featured-image">
              <Image src={image} alt="" fill unoptimized sizes="(max-width: 660px) 85vw, (max-width: 980px) 40vw, 290px" />
            </div>
            <div className="hospital-carousel-card-body">
              <small>{poleName}</small>
              <span>{name}<span aria-hidden>→</span></span>
            </div>
          </Link>
        </li>
      ))}
    </ul>
  </>;
}
