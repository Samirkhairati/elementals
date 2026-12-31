// The choices of a `pick` setting (shared/gameSettings.ts PickSetting): the project's scenes, its scripts (only those
// implementing the setting's hook when it names one), its time profiles or its UI themes, after "None". A value that is not among them any more stays
// listed, marked missing, so the field never shows something it does not hold. Pure.

import type { PickSetting } from '../../../shared/gameSettings'
import type { ScriptMeta } from '../../../shared/script/types'
import { CLASSIC_THEME } from '../../../shared/uiTheme'

export interface PickOption {
  value: string
  label: string
  disabled?: boolean
}

export interface PickSources {
  /** Scene ids with their names. */
  scenes: readonly { id: string; name: string }[]
  /** Script ids with their metadata (null = not read yet or broken). */
  scripts: Readonly<Record<string, { meta: ScriptMeta | null }>>
  /** The time profiles (project/looks.json). */
  lookProfiles?: readonly { id: string; name: string }[]
  /** The project's own UI themes (Game Settings › Windows). */
  uiThemes?: readonly { id: string; name: string }[]
}

export function pickSettingOptions(field: PickSetting, value: string, sources: PickSources): PickOption[] {
  // (Classic is a theme by its own id, not the lack of one)
  const out: PickOption[] = [{ value: field.pick === 'uiTheme' ? CLASSIC_THEME.id : '', label: field.none ?? 'None' }]
  if (field.pick === 'scene') {
    for (const s of [...sources.scenes].sort((a, b) => a.id.localeCompare(b.id))) out.push({ value: s.id, label: s.id === s.name ? s.id : `${s.name} (${s.id})` })
  } else if (field.pick === 'lookProfile') {
    for (const p of sources.lookProfiles ?? []) out.push({ value: p.id, label: p.name || p.id })
  } else if (field.pick === 'uiTheme') {
    for (const t of sources.uiThemes ?? []) out.push({ value: t.id, label: t.name })
  } else {
    for (const [id, info] of Object.entries(sources.scripts).sort(([a], [b]) => a.localeCompare(b))) {
      if (!info.meta?.script) continue
      if (field.hook && !(info.meta.hooks ?? []).includes(field.hook)) continue
      out.push({ value: id, label: id })
    }
  }
  if (value !== '' && !out.some((o) => o.value === value)) out.push({ value, label: `${value} (missing)` })
  return out
}
