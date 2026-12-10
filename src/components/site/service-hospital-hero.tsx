import type { CSSProperties, ReactNode } from "react";

export function ServiceHospitalHero({ title, description, color, icon, breadcrumb, children }: {
  title: string;
  description: string;
  color?: string;
  icon: ReactNode;
  breadcrumb: ReactNode;
  children?: ReactNode;
}) {
  return (
    <section className="service-hero" style={{ "--service-color": color ?? "#318f9c" } as CSSProperties}>
      <div className="site-wrap">
        <nav aria-label="Fil d’Ariane" className="service-crumb">{breadcrumb}</nav>
        <div className="service-hero-grid">
          <div><h1>{title}</h1><p>{description}</p>{children}</div>
          <div aria-hidden className="service-hero-icon">{icon}</div>
        </div>
      </div>
    </section>
  );
}
