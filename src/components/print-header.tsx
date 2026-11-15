/* eslint-disable @next/next/no-img-element */
type Clinic = { name: string; address: string | null; phone: string | null; email: string | null; logo_url: string | null };

export function PrintHeader({ clinic, title, right }: { clinic: Clinic; title: string; right?: React.ReactNode }) {
  return (
    <header className="mb-8 flex items-start justify-between border-b-2 border-primary pb-4">
      <div className="flex items-center gap-3">
        {clinic.logo_url && <img src={clinic.logo_url} alt="" className="h-14 w-14 object-contain" />}
        <div>
          <div className="text-lg font-bold text-primary-strong">{clinic.name}</div>
          <div className="text-xs leading-5 text-muted">
            {clinic.address && <div>{clinic.address}</div>}
            {[clinic.phone, clinic.email].filter(Boolean).join(" · ")}
          </div>
        </div>
      </div>
      <div className="text-right">
        <div className="text-xl font-black tracking-wide">{title}</div>
        {right}
      </div>
    </header>
  );
}
