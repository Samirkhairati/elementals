// The History panel (dock panel `history`, View menu › Panels): every step that can be taken back, the newest on top: what was done
// on the open map and what was changed in the project around it (lib/timeline.ts). A click goes to that step: what came after it is
// undone, what was undone before it is done again.

import { useMemo } from 'react'
import { FolderCog, Map as MapIcon } from 'lucide-react'
import { useTimelineItems, type TimelineItem } from '@/lib/timeline'
import { useEditorSelector, type EditorContextValue } from '../layout/EditorContext'
import { TreeLeafRow } from '../ui/tree'

const selectGoTo = (c: EditorContextValue) => c.goToStep
const clock = (at: number) => new Date(at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
/** More rows than anybody scrolls through; older steps are still undone one by one. */
const SHOWN = 250

export function HistoryPanel() {
  const items = useTimelineItems()
  const goTo = useEditorSelector(selectGoTo)
  const rows = useMemo(() => items.slice(-SHOWN).reverse(), [items])
  const current = items.findLast((i) => !i.undone && !i.blocked)?.key
  if (rows.length === 0) return <div className="ed-empty select-none">Nothing changed yet.</div>
  return (
    <div role="listbox" aria-label="History" className="flex flex-col gap-0.5" data-testid="history-list">
      {rows.map((item) => (
        <Step key={item.key} item={item} current={item.key === current} onGo={() => goTo(item.key)} />
      ))}
    </div>
  )
}

function Step({ item, current, onGo }: { item: TimelineItem; current: boolean; onGo: () => void }) {
  const label = item.label()
  const Icon = item.kind === 'map' ? MapIcon : FolderCog
  const where = item.kind === 'map' ? 'On this map' : 'In the project'
  return (
    <TreeLeafRow
      flat
      depth={0}
      role="option"
      aria-label={label}
      aria-selected={current}
      data-undone={item.undone || undefined}
      name={label}
      icon={<Icon className="ed-icon shrink-0 text-muted-foreground" />}
      trailing={<span className="text-ed-label tabular-nums text-muted-foreground">{item.at ? clock(item.at) : ''}</span>}
      title={item.blocked ? `${where}. It cannot be taken back any more: its files were changed since` : current ? `${where}. This is where you are` : `${where}. Click to ${item.undone ? 'do again up to here' : 'go back to here'}`}
      selected={current}
      dim={item.undone || item.blocked}
      onClick={() => !item.blocked && onGo()}
    />
  )
}
