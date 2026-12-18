type ContentSkeletonProps = {
  label: string;
  count?: number;
  columns?: 2 | 3;
};

/** État de chargement discret pour les grilles de contenu. */
export function ContentSkeleton({ label, count = 6, columns = 3 }: ContentSkeletonProps) {
  return (
    <div role="status" aria-live="polite">
      <span className="sr-only">{label}</span>
      <div
        aria-hidden="true"
        className={
          columns === 2 ? "grid gap-5 sm:grid-cols-2" : "grid gap-5 sm:grid-cols-2 lg:grid-cols-3"
        }
      >
        {Array.from({ length: count }, (_, index) => (
          <div
            key={index}
            className="border-line/70 bg-surface/30 rounded-2xl border p-5 motion-safe:animate-pulse"
          >
            <div className="bg-surface-elevated h-5 w-24 rounded-full" />
            <div className="bg-surface-elevated mt-4 h-6 w-4/5 rounded-md" />
            <div className="bg-surface-elevated mt-3 h-4 w-full rounded-md" />
            <div className="bg-surface-elevated mt-2 h-4 w-2/3 rounded-md" />
          </div>
        ))}
      </div>
    </div>
  );
}
