export default function NavetteLoading() {
  return (
    <div className="space-y-4 pt-3" aria-busy="true" aria-label="Chargement">
      <div className="h-10 w-40 animate-pulse rounded-2xl bg-black/5" />
      <div className="h-52 animate-pulse rounded-3xl bg-ink/90" />
      <div className="flex gap-2">
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-9 w-24 animate-pulse rounded-full bg-black/5" />
        ))}
      </div>
      {[0, 1, 2].map((i) => (
        <div key={i} className="h-20 animate-pulse rounded-3xl bg-white ring-1 ring-black/5" />
      ))}
    </div>
  );
}
