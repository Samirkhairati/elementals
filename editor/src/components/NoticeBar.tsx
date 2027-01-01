import { cn } from '@/lib/utils'
import { showNotice, useNotice } from '@/lib/notice'

/** The message at the bottom right (lib/notice.ts); a click takes it away. */
export function NoticeBar() {
  const notice = useNotice()
  if (!notice) return null
  return (
    <div
      role={notice.kind === 'error' ? 'alert' : 'status'}
      className={cn(
        'fixed bottom-4 right-4 z-[60] max-w-sm cursor-pointer rounded-md border px-3 py-2 text-xs shadow-lg',
        notice.kind === 'error' ? 'border-red-500/50 bg-red-950 text-red-200' : 'border-border bg-popover text-popover-foreground',
      )}
      onClick={() => showNotice(null)}
    >
      {notice.text}
    </div>
  )
}
