import Image from "next/image";
import type { CSSProperties, ReactNode } from "react";

export function ServiceHospitalHero({ title, description, color, icon, breadcrumb, photo, children }: {
  title: string;
  description: string;
  color?: string;
  icon: ReactNode;
  breadcrumb: ReactNode;
  photo?: string;
  children?: ReactNode;
}) {
  return (
    <section className={photo ? "service-hero service-hero-photographic" : "service-hero"} style={{ "--service-color": color ?? "#318f9c" } as CSSProperties}>
      <div className="site-wrap">
        <nav aria-label="Fil d’Ariane" className="service-crumb">{breadcrumb}</nav>
        <div className="service-hero-grid">
          <div><h1>{title}</h1><p>{description}</p>{children}</div>
          {photo ? (
            <div className="service-hero-photo">
              <Image src={photo} alt="" fill unoptimized loading="eager" sizes="(max-width: 670px) 100vw, 45vw" />
            </div>
          ) : <div aria-hidden className="service-hero-icon">{icon}</div>}
        </div>
      </div>
    </section>
  );
}
