// Every text of the project a player reads, as the Translations page lists them, gathered from the editor's stores.

import { useMemo } from 'react'
import { collectionKey } from '../../../shared/plugins'
import { collectTexts, type TextEntry } from '../../../shared/text/collect'
import type { Translations } from '../../../shared/text/languages'
import { enabledManifests, usePluginProject } from '@/plugins/pluginProject'
import { useSceneLibrary } from '@/lib/sceneLibrary'
import { useTexts } from '@/lib/textProject'
import { useTextDocuments } from '@/lib/textUses'
import type { MapData } from '@/types/editor'

/** `ready`: everything was read, so a text that is not here is not in the project. */
export function useTextEntries(mapFiles: readonly MapData[]): { entries: TextEntry[]; ready: boolean } {
  const { dialogues, speakers, loaded } = useTexts()
  const plugins = usePluginProject()
  const library = useSceneLibrary()
  const documents = useTextDocuments(mapFiles)
  const entries = useMemo(() => {
    const manifests = enabledManifests(plugins.project, plugins.resourceManifests)
    return collectTexts({
      dialogues,
      speakers,
      documents,
      collections: manifests.flatMap((m) =>
        (m.collections ?? []).map((c) => ({ key: collectionKey(m.id, c.id), label: c.label, fields: c.fields, namesShown: c.namesShown, records: plugins.records[collectionKey(m.id, c.id)] ?? [] })),
      ),
      pluginTexts: manifests.flatMap((m) => (m.texts ? [{ id: m.id, name: m.name, texts: m.texts }] : [])),
    })
  }, [dialogues, speakers, documents, plugins.project, plugins.resourceManifests, plugins.records])
  return { entries, ready: loaded && plugins.loaded && library.loaded }
}

/** Translations of texts the project does not have (any more). */
export function unusedKeys(translations: Translations | undefined, entries: readonly TextEntry[]): string[] {
  const used = new Set(entries.map((e) => e.key))
  return Object.keys(translations ?? {}).filter((k) => !used.has(k))
}
