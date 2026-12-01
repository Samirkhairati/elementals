import { ArrowRight, Map as MapIcon } from 'lucide-react'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { InfoTip } from '../ui/controls'
import { ConfirmFooter } from './ConfirmParts'
import { describeConversion, type LevelConversion } from '../../../../../shared/levelConvert'

interface Props {
  /** What converting would write (the dry run); null keeps the dialog closed. */
  plan: LevelConversion[] | null
  onClose: () => void
  onConfirm: (plan: LevelConversion[]) => void
}

/**
 * The maps folder › Convert maps to scenes… (docs/scenes-and-maps-plan.md phase 4): the dry run, map by map, before anything is
 * written. Converting writes each level scene and removes the map file; the game ids stay, so the game is not touched.
 */
export function ConvertMapsDialog({ plan, onClose, onConfirm }: Props) {
  if (!plan) return <Dialog open={false} />
  const ok = plan.filter((p) => p.file).length
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-1.5">
            Convert maps to scenes
            <InfoTip>
              Each map of project/maps becomes a level scene in the maps folder of project/scenes (a scene that is a whole map, with its size,
              settings, look and variables), and its old file goes. The game id stays, so warps, saves and ?map= keep working and the game
              gets the same maps. It is one change you can undo with git.
            </InfoTip>
          </DialogTitle>
          <DialogDescription>{describeConversion(plan)}.</DialogDescription>
        </DialogHeader>
        <ul className="flex max-h-[50vh] flex-col gap-0.5 overflow-y-auto rounded-md border border-border p-1" aria-label="Maps to convert">
          {plan.map((p) => (
            <li key={p.from} className="ed-row h-auto min-h-row gap-1.5 py-1" data-skipped={p.problem ? 'true' : undefined}>
              <MapIcon className="h-3.5 w-3.5 shrink-0 text-emerald-400" aria-hidden />
              <span className="ed-row-label flex-initial" title={`maps/${p.from}`}>maps/{p.from}</span>
              <ArrowRight className="h-3 w-3 shrink-0 text-muted-foreground" aria-hidden />
              {p.file ? <span className="ed-row-label flex-initial" title={`scenes/${p.sceneId}.json`}>scenes/{p.sceneId}.json</span> : <span className="ed-row-label flex-initial text-[hsl(var(--solid))]">{p.problem}</span>}
              <span className="ml-auto shrink-0 font-mono text-ed-label text-muted-foreground" title="The game map id (unchanged)">{p.gameId}</span>
            </li>
          ))}
        </ul>
        <ConfirmFooter tone="primary" confirmLabel={`Convert ${ok} ${ok === 1 ? 'map' : 'maps'}`} disabled={ok === 0} onCancel={onClose} onConfirm={() => onConfirm(plan)} />
      </DialogContent>
    </Dialog>
  )
}
