/* eslint-disable @next/next/no-img-element */
type Clinic = { name: string; address: string | null; phone: string | null; email: string | null; logo_url: string | null };

export function PrintHeader({ clinic, title, right }: { clinic: Clinic; title: string; right?: React.ReactNode }) {
  return (
    <header className="mb-8 flex flex-col items-start justify-between gap-3 border-b-2 sm:flex-row print:flex-row border-primary pb-4">
      <div className="flex min-w-0 items-center gap-3">
        {clinic.logo_url && <img src={clinic.logo_url} alt="" className="h-14 w-14 shrink-0 object-contain" />}
        <div className="min-w-0 wrap-anywhere">
          <div className="text-lg font-bold text-primary-strong">{clinic.name}</div>
          <div className="text-xs leading-5 text-muted">
            {clinic.address && <div>{clinic.address}</div>}
            {[clinic.phone, clinic.email].filter(Boolean).join(" · ")}
          </div>
        </div>
      </div>
      <div className="min-w-0 wrap-anywhere sm:text-right print:text-right">
        <div className="text-xl font-black tracking-wide">{title}</div>
        {right}
      </div>
    </header>
  );
}
