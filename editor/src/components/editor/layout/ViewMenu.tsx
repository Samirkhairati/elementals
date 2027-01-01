// The top toolbar's View menu: what the canvas shows, by the kinds of nodes there are, then looks and light, then the marks of the
// editor itself. Only for looking (hooks/editor/canvas/canvasView.ts): the map, its eyes and the game stay as they are.

import { ChevronDown, Crosshair, Eye, Lightbulb, MoveUpRight, Palette, Puzzle, Sparkles, SunMoon, Type, Volume2, Zap } from 'lucide-react'
import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { DEFAULT_CANVAS_VIEW, setCanvasView, toggleCanvasView, useCanvasView, type CanvasViewToggle } from '@/hooks/editor/canvas/canvasView'
import { setLookView, useLookView } from '@/lib/look/lookView'
import { cn } from '@/lib/utils'
import { NodeTypeIcon } from '../panels/SceneTree'
import { ClipToMapIcon } from './ClipToMapIcon'

interface Entry {
  key: Exclude<CanvasViewToggle, 'lockImages'> | 'looks' | 'shaders'
  label: string
  title: string
  icon: React.ReactNode
}

const SECTIONS: { label: string; entries: Entry[] }[] = [
  {
    label: 'Nodes',
    entries: [
      { key: 'tiles', label: 'TileMaps', title: 'The painted tiles', icon: <NodeTypeIcon type="tile" /> },
      { key: 'pictures', label: 'Sprites', title: 'The pictures placed on the map, and their shadows', icon: <NodeTypeIcon type="picture" /> },
      { key: 'sprites', label: 'AnimatedSprites', title: 'The characters and objects; without them their anchors and areas stay', icon: <NodeTypeIcon type="animatedSprite" /> },
      { key: 'collision', label: 'StaticBodies', title: 'Collision: painted tiles, shapes and what makes an entity solid', icon: <NodeTypeIcon type="collision" /> },
      { key: 'areas', label: 'Areas', title: 'Where events trigger: painted tiles and shapes', icon: <NodeTypeIcon type="area" /> },
      { key: 'lightNodes', label: 'Lights', title: 'A mark on every Node with a Light (the light itself is Light and shadows)', icon: <Lightbulb className="text-amber-300" /> },
      { key: 'soundNodes', label: 'Sounds', title: 'A mark on every Node with a Sound or a Sound Zone (how far it is heard shows while it is selected)', icon: <Volume2 className="text-pink-400" /> },
      { key: 'plugins', label: 'Plugin layers and nodes', title: 'What plugins add to the map, such as Encounters', icon: <Puzzle /> },
    ],
  },
  {
    label: 'Look and light',
    entries: [
      { key: 'looks', label: 'Looks', title: 'The colours, masks and shaders of the Look nodes', icon: <Palette className="text-pink-400" /> },
      { key: 'shaders', label: 'Shaders', title: 'The shaders of the looks; without them their colours stay', icon: <Sparkles className="text-violet-400" /> },
      { key: 'light', label: 'Light and shadows', title: 'Shadows, lamps, god rays and how dark the map is, as in the game', icon: <SunMoon className="text-amber-300" /> },
    ],
  },
  {
    label: 'Marks',
    entries: [
      { key: 'movement', label: 'Movement', title: 'Which way the painted slopes, ledges and ladders go (a tile\'s Movement in its tileset), climbable walls and bridges', icon: <MoveUpRight className="text-emerald-400" /> },
      { key: 'anchors', label: 'Anchors', title: 'The cross where every Node stands', icon: <Crosshair /> },
      { key: 'labels', label: 'Names', title: 'The names of all entities when zoomed in', icon: <Type /> },
      { key: 'badges', label: 'Event badges', title: 'The lightning on entities with an Event', icon: <Zap /> },
    ],
  },
]

export function ViewMenu() {
  const view = useCanvasView()
  const look = useLookView()
  const isOn = (key: Entry['key']) => (key === 'looks' ? look.enabled : key === 'shaders' ? look.shaders : view[key])
  const toggle = (key: Entry['key']) => {
    if (key === 'looks') setLookView({ enabled: !look.enabled })
    else if (key === 'shaders') setLookView({ shaders: !look.shaders })
    else toggleCanvasView(key)
  }
  const hidden = SECTIONS.flatMap((s) => s.entries).filter((e) => !isOn(e.key))
  const showAll = () => {
    setCanvasView({ ...DEFAULT_CANVAS_VIEW, clip: view.clip, lockImages: view.lockImages })
    setLookView({ enabled: true, shaders: true })
  }
  const item = ({ key, label, title, icon }: Entry, disabled = false) => (
    <DropdownMenuCheckboxItem
      key={key}
      className="text-ed-body [&_svg]:size-3.5"
      title={title}
      checked={isOn(key)}
      disabled={disabled}
      onCheckedChange={() => toggle(key)}
      // It stays open: several are switched in one go.
      onSelect={(e) => e.preventDefault()}
    >
      <span className="mr-2 flex text-muted-foreground">{icon}</span>
      {label}
    </DropdownMenuCheckboxItem>
  )
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label="View"
          title={hidden.length > 0 ? `View: not shown are ${hidden.map((e) => e.label).join(', ')}` : 'View: what the map shows here (the map and the game stay as they are). What you have selected always shows.'}
          className={cn('flex h-6 items-center gap-1 rounded-sm px-1.5 text-ed-body text-foreground hover:bg-muted', hidden.length > 0 && 'bg-primary/20 text-primary')}
        >
          <Eye className="h-3.5 w-3.5" />
          <span>View</span>
          <ChevronDown className="h-3 w-3 opacity-60" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="min-w-56">
        {SECTIONS.map((section) => (
          <div key={section.label} role="group" aria-label={section.label}>
            <DropdownMenuLabel className="text-ed-label">{section.label}</DropdownMenuLabel>
            {section.entries.map((e) => item(e, e.key === 'shaders' && !look.enabled))}
          </div>
        ))}
        <DropdownMenuSeparator />
        {item({ key: 'clip', label: 'Clip to map', title: 'Hides everything drawn past the edge of the map', icon: <ClipToMapIcon /> })}
        <DropdownMenuItem className="text-ed-body" disabled={hidden.length === 0} onSelect={showAll}>
          Show everything
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
