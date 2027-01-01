// The top toolbar's View menu: the dock's panels (closed ones come back from here), and what the canvas shows, by the kinds of nodes there are, then looks and light, then the marks of the
// editor itself. What the open map has none of is grey. Only for looking (hooks/editor/canvas/canvasView.ts): the map, its eyes and the game stay as they are.

import { ChevronDown, Crosshair, Eye, Lightbulb, MoveUpRight, Palette, Puzzle, Sparkles, SunMoon, Type, Volume2, Zap } from 'lucide-react'
import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { DEFAULT_CANVAS_VIEW, setCanvasView, toggleCanvasView, useCanvasView } from '@/hooks/editor/canvas/canvasView'
import { setLookView, useLookView } from '@/lib/look/lookView'
import { cn } from '@/lib/utils'
import { viewPartsOf, type ViewPart } from '@/lib/viewParts'
import { NodeTypeIcon } from '../panels/SceneTree'
import { paintSidebar, usePaintProperties } from '@/lib/paintSidebar'
import { useEditorSelector, type EditorContextValue } from './EditorContext'
import { ALL_PANELS, type PanelInfo } from './dockview/types'
import { ClipToMapIcon } from './ClipToMapIcon'

interface Entry {
  key: ViewPart
  label: string
  title: string
  icon: React.ReactNode
}

const SECTIONS: { label: string; entries: Entry[] }[] = [
  {
    label: 'Nodes',
    entries: [
      { key: 'tiles', label: 'TileMaps', title: 'The painted tiles', icon: <NodeTypeIcon type="tile" /> },
      { key: 'scatter', label: 'Scatter', title: 'The plants of the Scatter nodes', icon: <NodeTypeIcon type="scatter" /> },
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

const selectPanels = (c: EditorContextValue) => ({ openPanels: c.openPanels, togglePanel: c.togglePanel, openPanel: c.openPanel, rightShown: c.rightShown, resetLayout: c.resetLayout })
const PANELS = ALL_PANELS.filter((p) => p.id !== 'canvas')

/** The dock's panels: checked = open. One that has no place with what is selected now is grey and says what to select. */
function PanelsSection() {
  const { openPanels, togglePanel, openPanel, rightShown, resetLayout } = useEditorSelector(selectPanels)
  const paintProperties = usePaintProperties()
  const open = (id: string) => !!openPanels?.includes(id)
  // While tiles are painted the Properties panel is there only when it is kept above the paint panels.
  const painting = !!rightShown && !rightShown.includes('images') && !rightShown.includes('collision') && rightShown.length > 1
  const shown = (p: PanelInfo) => open(p.id) && (p.id !== 'inspector' || !painting || paintProperties)
  const toggle = (p: PanelInfo) => {
    if (p.id !== 'inspector' || !painting) return togglePanel(p.id)
    paintSidebar.setPropertiesShown(!shown(p))
    if (!open(p.id)) openPanel(p.id)
  }
  return (
    <div role="group" aria-label="Panels" className="min-w-44 border-r border-border pr-1">
      <DropdownMenuLabel className="text-ed-label">Panels</DropdownMenuLabel>
      {PANELS.map((p) => {
        const fits = !p.needs || !!rightShown?.includes(p.id)
        return (
          <DropdownMenuCheckboxItem
            key={p.id}
            className="text-ed-body"
            title={fits ? `${shown(p) ? 'Close' : 'Show'} the ${p.title} panel${p.shortcut ? ` (${p.shortcut})` : ''}` : `${p.needs} to see it`}
            checked={fits && shown(p)}
            disabled={!fits}
            onCheckedChange={() => toggle(p)}
            onSelect={(e) => e.preventDefault()}
          >
            {p.title}
          </DropdownMenuCheckboxItem>
        )
      })}
      <DropdownMenuSeparator />
      <DropdownMenuItem className="text-ed-body" title="Every panel back where it is at first, in its first size" onSelect={() => resetLayout()}>
        Reset panels
      </DropdownMenuItem>
    </div>
  )
}

const selectNodes = (c: EditorContextValue) => c.activeMap?.nodes

export function ViewMenu() {
  const nodes = useEditorSelector(selectNodes)
  const there = viewPartsOf(nodes)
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
  const missing = ({ key, label }: Entry): string | null => {
    if (!nodes) return 'Open a map first'
    if (!there.has(key)) return `This map has ${key === 'badges' ? 'no entity with an Event' : key === 'lightNodes' ? 'no Node with a Light' : key === 'labels' ? 'no entities' : `no ${label}`}`
    return key === 'shaders' && !look.enabled ? 'Looks are not shown, and shaders are part of them' : null
  }
  const item = (entry: Entry) => {
    const { key, label, title, icon } = entry
    const why = missing(entry)
    return (
    <DropdownMenuCheckboxItem
      key={key}
      className="text-ed-body [&_svg]:size-3.5"
      title={why ?? title}
      checked={isOn(key)}
      disabled={why !== null}
      onCheckedChange={() => toggle(key)}
      // It stays open: several are switched in one go.
      onSelect={(e) => e.preventDefault()}
    >
      <span className="mr-2 flex text-muted-foreground">{icon}</span>
      {label}
    </DropdownMenuCheckboxItem>
    )
  }
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label="View"
          title={hidden.length > 0 ? `View: not shown are ${hidden.map((e) => e.label).join(', ')}` : 'View: the panels, and what the map shows here (the map and the game stay as they are). What you have selected always shows.'}
          className={cn('flex h-6 items-center gap-1 rounded-sm px-1.5 text-ed-body text-foreground hover:bg-muted', hidden.length > 0 && 'bg-primary/20 text-primary')}
        >
          <Eye className="h-3.5 w-3.5" />
          <span>View</span>
          <ChevronDown className="h-3 w-3 opacity-60" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="flex max-h-[85vh] overflow-y-auto">
        <PanelsSection />
        <div className="min-w-52 pl-1">
        {SECTIONS.map((section) => (
          <div key={section.label} role="group" aria-label={section.label}>
            <DropdownMenuLabel className="text-ed-label">{section.label}</DropdownMenuLabel>
            {section.entries.map(item)}
          </div>
        ))}
        <DropdownMenuSeparator />
        {item({ key: 'clip', label: 'Clip to map', title: 'Hides everything drawn past the edge of the map', icon: <ClipToMapIcon /> })}
        <DropdownMenuItem className="text-ed-body" disabled={hidden.length === 0} onSelect={showAll}>
          Show everything
        </DropdownMenuItem>
        </div>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
