// Where a dialogue and a speaker are used, and the documents (levels, scenes, common events) texts are looked for in.

import { useEffect, useMemo, useState } from 'react'
import { commandsIn, placeLabel, type TextDocument } from '../../../shared/text/collect'
import { findSpeaker, type Dialogue, type Speaker } from '../../../shared/text/dialogues'
import type { CommonEvent } from '../../../shared/engine/common'
import { useSceneLibrary } from '@/lib/sceneLibrary'
import { runIpc } from '@/lib/opResult'
import { useViewActive } from '@/lib/viewActive'
import type { MapData } from '@/types/editor'

export interface TextUse {
  label: string
  /** Opens in the Map Editor. */
  scene?: string
  /** Opens in Database › Dialogues. */
  dialogue?: string
}

const unique = (uses: TextUse[]): TextUse[] => uses.filter((u, i) => uses.findIndex((o) => o.label === u.label) === i)

/** The events that play each dialogue, by its id. */
export function dialogueUses(documents: readonly TextDocument[]): Map<string, TextUse[]> {
  const out = new Map<string, TextUse[]>()
  for (const doc of documents) {
    for (const c of commandsIn(doc.data)) {
      if (c.type !== 'showDialogue' || typeof c.params.dialogue !== 'string' || !c.params.dialogue) continue
      const id = c.params.dialogue
      out.set(id, unique([...(out.get(id) ?? []), { label: placeLabel(doc.name, c.node), ...(doc.scene ? { scene: doc.scene } : {}) }]))
    }
  }
  return out
}

/** What names each speaker, by its id: dialogues first, then events. */
export function speakerUses(speakers: readonly Speaker[], dialogues: readonly Dialogue[], documents: readonly TextDocument[]): Map<string, TextUse[]> {
  const out = new Map<string, TextUse[]>()
  const add = (ref: unknown, use: TextUse) => {
    const s = typeof ref === 'string' ? findSpeaker(speakers, ref.trim()) : undefined
    if (s) out.set(s.id, unique([...(out.get(s.id) ?? []), use]))
  }
  for (const d of dialogues) for (const l of d.lines) add(l.speaker, { label: d.folder ? `${d.folder}/${d.name}` : d.name, dialogue: d.id })
  for (const doc of documents) for (const c of commandsIn(doc.data)) if (c.type === 'showText') add(c.params.speaker, { label: placeLabel(doc.name, c.node), ...(doc.scene ? { scene: doc.scene } : {}) })
  return out
}

/** Everything that holds events, as stored: the scenes and levels, the common events, and the maps not converted yet. */
export function useTextDocuments(mapFiles?: readonly MapData[]): TextDocument[] {
  const { entries } = useSceneLibrary()
  const [common, setCommon] = useState<readonly CommonEvent[]>([])
  // Common events have no store of their own: read again each time the view is shown.
  const active = useViewActive()
  useEffect(() => {
    if (!active) return
    let alive = true
    void runIpc(() => window.electronAPI?.getCommonEvents?.(), (r) => ({ events: r.events })).then((r) => {
      if (alive && r.ok && Array.isArray(r.events)) setCommon(r.events)
    })
    return () => {
      alive = false
    }
  }, [active])
  return useMemo(
    () => [
      ...entries.filter((e) => e.source !== 'builtin').map((e) => ({ name: e.name, data: e.file, scene: e.id })),
      ...(mapFiles ?? []).map((m) => ({ name: m.name, data: m })),
      ...common.map((e) => ({ name: `Common event ${e.name}`, data: e })),
    ],
    [entries, mapFiles, common],
  )
}
