// The Look panel (dock panel `look`): the project's profiles, the look's masks with Global on top, and below them what the
// picked one does: its colours (from a preset or by hand) and its shaders. It edits the look of the selected node (a Node, a TileMap or a Sprite:
// its Look child; the map's own look while the Scene panel's root row is selected), plus its drop shadow. The profile picked here is what the panel edits and what the canvas shows (the top
// toolbar's Look menu is the same switch). See docs/looks.md.

import { Clipboard, Copy, Globe, Map as MapIcon, MoreHorizontal, RotateCcw, SquareDashed, Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { applyPreset, applyPresetToMask } from '../../../../../shared/look/presets'
import { lookId, resolveLook } from '../../../../../shared/look/schema'
import type { Look, LookMask } from '../../../../../shared/look/types'
import { editLookSet, findPicture, lookInView, selectedSubject } from '@/lib/look/lookEdit'
import { updateLooksFile, useLookLibrary } from '@/lib/look/lookLibrary'
import { currentLook, useLookDraft } from '@/lib/look/lookDraft'
import { getLookSet, ownLook, subjectExists, withProfileLook } from '@/lib/look/lookSubjects'
import { getCanvasViewRect, setLookView, subjectKey, useLookView, type LookSubjectRef } from '@/lib/look/lookView'
import { readsPicture, thumbScene } from '@/lib/look/maskThumbs'
import { resolveImageItem } from '@/lib/imageItems'
import { useTilesetImages } from '@/hooks/editor/useTilesetImages'
import { mapPixelSize } from '../../../../../shared/mapSize'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { cn } from '@/lib/utils'
import { useEditorSelector, type EditorContextValue } from '../layout/EditorContext'
import { Badge, Card, EyeButton, IconButton } from '../ui/controls'
import { RenameInput } from '../ui/RenameInput'
import { sceneIndex } from '@/lib/sceneIndex'
import { NODE_TYPES, ownLook as ownLookOf } from '../../../../../shared/sceneTree'
import { NodeTypeIcon } from '../panels/SceneTree'
import { LookGradeEditor, type Grade } from './LookGradeEditor'
import { LookMaskList, LookMaskShape } from './LookMasksEditor'
import { TimeProfileList } from './TimeProfileList'
import { LookShadersEditor } from './LookShadersEditor'
import { LookShadowEditor } from './LookShadowEditor'

const selectLook = (c: EditorContextValue) => ({
  activeMap: c.activeMap,
  nodes: c.activeMap?.nodes,
  activeLayerId: c.activeLayerId,
  selectedImageId: c.selectedImageId,
  spriteAssets: c.spriteAssets,
  tilesets: c.tilesets,
  setLook: c.setLook,
})

const NO_TILESETS: never[] = []

/** The look copied with "Copy look" (pasted onto any subject / profile). */
let copiedLook: Look | null = null

/** Without a field: the rest of the look. */
function without<K extends keyof Look>(look: Look, key: K): Omit<Look, K> {
  const { [key]: _drop, ...rest } = look
  return rest
}

const withoutShaders = (mask: LookMask): LookMask => {
  const { shaders: _drop, ...rest } = mask
  return rest
}

/** Only the parts of a grade that are set. */
const definedOf = (g: Grade): Grade => ({ ...(g.adjust ? { adjust: g.adjust } : {}), ...(g.vignette ? { vignette: g.vignette } : {}), ...(g.grain ? { grain: g.grain } : {}) })

const clearGrade = (look: Look): Look => {
  const { adjust: _a, vignette: _v, grain: _g, preset: _p, ...rest } = look
  return rest
}

/** The canvas edits a mask only while a panel shows that mask's subject: picking another node, or leaving the panel, puts its handles away. */
function MaskFollowsSubject({ subject }: { subject: string | null }) {
  const mask = useLookView().mask
  useEffect(() => {
    if (mask && mask.subject !== subject) setLookView({ mask: null })
  }, [mask, subject])
  useEffect(() => () => setLookView({ mask: null }), [])
  return null
}

/** `subject`: whose look to edit (the Properties panel passes the owner of the selected Look node); default: the selection's. */
export function LookPanel({ subject: given }: { subject?: LookSubjectRef } = {}) {
  const ctx = useEditorSelector(selectLook)
  const view = useLookView()
  const lib = useLookLibrary()
  useLookDraft()
  const [savingPreset, setSavingPreset] = useState(false)
  const images = useTilesetImages(ctx.tilesets ?? NO_TILESETS)
  const map = ctx.activeMap
  if (!map) return <div className="ed-empty">No map open</div>

  const nodes = ctx.nodes ?? []
  const followed = selectedSubject(nodes, ctx.activeLayerId, ctx.selectedImageId)
  const active = ctx.activeLayerId ? sceneIndex(nodes).byId.get(ctx.activeLayerId)?.node : undefined
  if (!given && !view.pinned && active && followed.kind === 'map') {
    return (
      <div className="ed-empty">
        <MaskFollowsSubject subject={null} />A {NODE_TYPES[active.type].label} has no look. Select a Node, TileMap or Sprite, or the map (the Scene panel&apos;s top row).
      </div>
    )
  }
  const ref: LookSubjectRef = given ?? (view.pinned && subjectExists(nodes, view.pinned) ? view.pinned : followed)
  const subject = subjectKey(ref)
  const layer = ref.kind !== 'map' ? sceneIndex(nodes).byId.get(ref.layerId)?.node : undefined
  const picture = findPicture(nodes, ref)
  const set = currentLook(getLookSet(nodes, ref))
  const profile = view.profile !== null && lib.file.profiles.some((p) => p.id === view.profile) ? view.profile : null
  const { look, inherited } = lookInView(set, profile)
  const shown: Look = look ?? {}
  const profileName = profile ? lib.file.profiles.find((p) => p.id === profile)?.name : 'Default'

  const edit = (change: (l: Look) => Look | undefined, done: boolean) => ctx.setLook(ref, editLookSet(set, profile, change), done)
  const setMasks = (masks: LookMask[], done: boolean) => edit((l) => (masks.length ? { ...without(l, 'masks'), masks } : without(l, 'masks')), done)
  const masks = shown.masks ?? []
  // what is being edited below the list: a mask, or Global
  const mask = view.mask?.subject === subject ? masks.find((m) => m.id === view.mask!.maskId) : undefined
  const part = mask?.components.find((c) => c.id === view.mask!.componentId)
  const setMask = (next: LookMask, done: boolean) => setMasks(masks.map((m) => (m.id === next.id ? next : m)), done)
  /** A change of what a mask does: its red overlay goes away, so the result shows. */
  const tuneMask = (next: LookMask, done: boolean) => {
    if (!view.tuning) setLookView({ tuning: true })
    setMask(next, done)
  }

  // the mask space: a picture's own pixels, else the part of the map in view
  const px = mapPixelSize(map)
  const resolved = picture ? resolveImageItem(picture, ctx.spriteAssets) : null
  const box = resolved ? { x: 0, y: 0, w: resolved.src.w, h: resolved.src.h } : (getCanvasViewRect() ?? { x: 0, y: 0, w: px.width, h: px.height })

  const subjectNode = ref.kind === 'picture' ? sceneIndex(nodes).byId.get(ref.imageId)?.node : layer
  const subjectType = subjectNode ? NODE_TYPES[subjectNode.type].label : 'Map'
  const subjectName = ref.kind === 'map' ? map.name || map.fileName : ref.kind === 'layer' ? (layer?.name ?? 'Layer') : picture?.name || picture?.graphicId?.split('/').pop() || picture?.assetId || 'Picture'
  const hasOwn = (p: string) => !!ownLook(set, p)
  const enabled = shown.enabled !== false
  // a picture without its own shadow gets its layer's
  const layerShadow = ref.kind === 'picture' ? (resolveLook(ownLookOf(layer), profile)?.shadow ?? undefined) : undefined

  return (
    <div className="flex w-full flex-col gap-3 text-left" data-testid="look-panel">
      <MaskFollowsSubject subject={subject} />
      <Card
        caps
        icon={subjectNode ? <NodeTypeIcon type={subjectNode.type} /> : <MapIcon style={{ color: '#93c5fd' }} />}
        title={<span title={`${subjectType}: ${subjectName}`}>Look · {subjectName}</span>}
        actions={
          <>
            {inherited ? <Badge title={`No ${profileName} look yet: showing Default. Any change makes one.`}>= Default</Badge> : null}
            <EyeButton name="this look" visible={enabled} disabled={!look} onToggle={() => edit((l) => ({ ...l, enabled: enabled ? false : undefined }), true)} />
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <IconButton aria-label="Look menu" title="More">
                  <MoreHorizontal />
                </IconButton>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem disabled={!look} onSelect={() => (copiedLook = structuredClone(shown))}>
                  <Copy /> Copy look
                </DropdownMenuItem>
                <DropdownMenuItem disabled={!copiedLook} onSelect={() => copiedLook && edit(() => structuredClone(copiedLook!), true)}>
                  <Clipboard /> Paste look
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                {profile !== null ? (
                  <DropdownMenuItem disabled={!ownLook(set, profile)} onSelect={() => ctx.setLook(ref, withProfileLook(set, profile, undefined), true)}>
                    <RotateCcw /> Use Default for {profileName}
                  </DropdownMenuItem>
                ) : null}
                <DropdownMenuItem destructive disabled={!look} onSelect={() => ctx.setLook(ref, withProfileLook(set, profile, profile === null ? undefined : {}), true)}>
                  <Trash2 /> Reset {profileName} look
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </>
        }
      />
      <TimeProfileList profile={profile} hasOwn={hasOwn} what="a look" />
      <LookMaskList masks={masks} subject={subject} scope={ref.kind} globalUsed={!!(shown.adjust || shown.vignette || shown.grain || shown.shaders?.length || shown.shadow)} box={box} scene={() => thumbScene(map, nodes, ref, ctx.spriteAssets, images, readsPicture(masks))} onChange={setMasks} />

      <div className={cn('flex flex-col gap-3', !enabled && 'opacity-60')} data-testid="look-entry">
        <div className="flex items-center gap-1.5 border-b border-border pb-1.5 pt-1 text-ed-body font-medium">
          {mask ? <SquareDashed className="size-3.5 text-muted-foreground" /> : <Globe className="size-3.5 text-sky-400" />}
          <span className="truncate">{mask ? mask.name : 'Global'}</span>
        </div>
        {mask ? (
          <>
            <LookMaskShape
              mask={mask}
              part={part}
              subject={subject}
              spaceLabel={ref.kind === 'picture' ? "the picture's own pixels (before scaling and flipping)" : 'map pixels'}
              onChange={setMask}
            />
            <LookGradeEditor
              mask
              grade={{ adjust: mask.adjust }}
              onChange={(g, done) => tuneMask({ ...mask, adjust: g.adjust ?? {} }, done)}
              onPreset={(p) => tuneMask(p ? applyPresetToMask(mask, p) : { ...mask, adjust: {} }, true)}
            />
            <LookShadersEditor key={mask.id} shaders={mask.shaders ?? []} onChange={(shaders, done) => tuneMask(shaders.length ? { ...mask, shaders } : withoutShaders(mask), done)} />
          </>
        ) : (
          <>
            <LookGradeEditor
              grade={{ adjust: shown.adjust, vignette: shown.vignette, grain: shown.grain }}
              from={shown.preset}
              onChange={(g, done) =>
                edit((l) => {
                  // (the preset it was started from is kept: undoing the change by hand shows its name again)
                  const { adjust: _a, vignette: _v, grain: _g, ...rest } = l
                  return { ...rest, ...definedOf(g) }
                }, done)
              }
              onPreset={(p) => edit((l) => (p ? applyPreset(l, p) : clearGrade(l)), true)}
              onSavePreset={() => setSavingPreset(true)}
            />
            {savingPreset ? (
              <RenameInput
                initial={`${subjectName} ${profileName}`}
                label="Preset name"
                className="flex-none"
                onRename={(name) => {
                  // a preset is a grade: masks, shaders and the shadow belong to the subject
                  const { masks: _m, shaders: _s, shadow: _sh, preset: _p, enabled: _e, ...rest } = shown
                  updateLooksFile((f) => ({ ...f, presets: [...(f.presets ?? []), { id: lookId('preset'), name, look: rest }] }))
                }}
                onClose={() => setSavingPreset(false)}
              />
            ) : null}
            <LookShadersEditor key="global" shaders={shown.shaders ?? []} onChange={(shaders, done) => edit((l) => (shaders.length ? { ...without(l, 'shaders'), shaders } : without(l, 'shaders')), done)} />
            {ref.kind !== 'map' ? (
              <LookShadowEditor
                shadow={shown.shadow}
                inherited={layerShadow}
                onChange={(shadow, done) => edit((l) => (shadow ? { ...without(l, 'shadow'), shadow } : without(l, 'shadow')), done)}
              />
            ) : null}
          </>
        )}
      </div>
    </div>
  )
}
