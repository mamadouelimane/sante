export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="grid min-h-screen place-items-center bg-[radial-gradient(circle_at_20%_10%,#d7ece4,transparent_45%),radial-gradient(circle_at_90%_90%,#f4e3c9,transparent_40%)] px-4 py-10">
      <div className="w-full max-w-md">
        <div className="mb-6 text-center">
          <div className="mx-auto mb-3 grid h-12 w-12 place-items-center rounded-xl bg-primary text-xl font-black text-white">G</div>
          <div className="text-xl font-bold">Gravity Santé</div>
          <div className="text-sm text-muted">La gestion de votre clinique, simplement.</div>
        </div>
        {children}
      </div>
    </main>
  );
}
