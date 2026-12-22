import { Skeleton } from '@/components/ui/skeleton'

/** The outline of a main view (a list beside a page), over the old view while a view is drawn for the first time. */
export function ViewSkeleton() {
  return (
    <div className="absolute inset-0 z-40 flex bg-background" aria-busy="true" aria-label="Loading" data-testid="view-skeleton">
      <div className="flex w-72 shrink-0 flex-col gap-2 border-r border-sidebar-border bg-sidebar p-3">
        {[70, 55, 80, 60, 45, 75].map((w) => (
          <Skeleton key={w} className="h-5" style={{ width: `${w}%` }} />
        ))}
      </div>
      <DetailSkeleton />
    </div>
  )
}

/** The outline of a detail page: its title, then a block. */
export function DetailSkeleton() {
  return (
    <div className="flex min-w-0 flex-1 flex-col gap-4 p-4" aria-busy="true" data-testid="detail-skeleton">
      <Skeleton className="h-6 w-48" />
      <Skeleton className="h-64 w-full max-w-3xl" />
    </div>
  )
}
