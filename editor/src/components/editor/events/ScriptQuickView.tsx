// A quick look at a script from the event editor: the node inspector of Call Script (and of a script's own command) has a
// "View script" button that shows the script's source read-only, scrolled to the method it calls, with a button that opens
// it in the Scripts page to edit it (the event editor comes back when the map editor is shown again).

import { useEffect, useMemo, useRef, useState } from 'react'
import { ExternalLink, FileCode } from 'lucide-react'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { useScriptProject } from '@/scripts/scriptProject'
import { cn } from '@/lib/utils'
import { SmallButton } from './primitives'

/** Opens the Scripts page on a script (hash routing: works from anywhere, no router hook needed). */
export function openScriptPage(id: string): void {
  window.location.hash = `#/scripts?id=${encodeURIComponent(id)}`
}

/** The 0-based line where `method` is declared in a script's source (`name(`, `name:`, `async name(`), else -1. */
export function methodLine(source: string, method: string | undefined): number {
  if (!method) return -1
  const name = method.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const decl = new RegExp(`^\\s*(async\\s+)?${name}\\s*(\\(|:|<)`)
  return source.split('\n').findIndex((line) => decl.test(line))
}

export function ScriptQuickView({ scriptId, method }: { scriptId: string; method?: string }) {
  const [open, setOpen] = useState(false)
  const project = useScriptProject()
  const source = project.scripts.find((s) => s.id === scriptId)?.source
  const lines = useMemo(() => (source ?? '').split('\n'), [source])
  const at = useMemo(() => (source ? methodLine(source, method) : -1), [source, method])
  const marked = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (open) requestAnimationFrame(() => marked.current?.scrollIntoView?.({ block: 'center' }))
  }, [open, at])

  return (
    <>
      <SmallButton onClick={() => setOpen(true)} title={`Show the source of ${scriptId}`} disabled={source === undefined}>
        <FileCode className="h-3 w-3" aria-hidden />
        View script
      </SmallButton>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="flex h-[70vh] w-[min(860px,90vw)] max-w-none flex-col gap-0 overflow-hidden p-0" data-testid="script-quick-view">
          <header className="flex shrink-0 items-center gap-2 border-b border-border px-4 py-2.5 pr-12">
            <FileCode className="h-4 w-4 shrink-0 text-primary" aria-hidden />
            <DialogTitle className="min-w-0 truncate font-mono text-sm">{scriptId}.ts</DialogTitle>
            <DialogDescription className="sr-only">The script's source, read-only{method ? `, at ${method}` : ''}.</DialogDescription>
            <SmallButton
              className="ml-auto"
              data-dialog-confirm
              onClick={() => {
                setOpen(false)
                openScriptPage(scriptId)
              }}
            >
              <ExternalLink className="h-3 w-3" aria-hidden />
              Open in Scripts
            </SmallButton>
          </header>
          <div className="min-h-0 flex-1 overflow-auto bg-background/60 py-2 font-mono text-[12px] leading-5">
            {lines.map((line, i) => (
              <div key={i} ref={i === at ? marked : undefined} className={cn('flex whitespace-pre px-2', i === at && 'bg-primary/15')} data-line={i + 1}>
                <span className="w-10 shrink-0 select-none pr-3 text-right text-muted-foreground/50">{i + 1}</span>
                <span className="min-w-0">{line || ' '}</span>
              </div>
            ))}
          </div>
        </DialogContent>
      </Dialog>
    </>
  )
}
