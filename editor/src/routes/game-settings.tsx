import { SoundPicker } from '@/components/editor/audio/SoundPicker'
import { useGameSettings } from '@/hooks/useGameSettings'
import { EdButton, Field, NumberField, Section, TextField, Toggle } from '@/components/editor/ui/controls'
import { Select } from '@/components/editor/ui/fields'
import { useSceneLibrary } from '@/lib/sceneLibrary'
import { pickSettingOptions } from '@/lib/pickSettingOptions'
import { useLookLibrary } from '@/lib/look/lookLibrary'
import { useScriptProject } from '@/scripts/scriptProject'
import { InputMapEditor } from '@/components/settings/InputMapEditor'
import { GAME_SETTINGS_SCHEMA, viewSizeForTiles, type GameSettingValue, type PickSetting, type SettingField, type SettingValue } from '../../../shared/gameSettings'
import type { Language } from '../../../shared/text/languages'
import { ThemesEditor } from '@/components/settings/ThemesEditor'
import { LanguagesEditor } from '@/components/settings/LanguagesEditor'
import type { UiTheme } from '../../../shared/uiTheme'
import type { InputAction } from '../../../shared/inputMap'
import { KeepScroll } from '@/components/editor/ui/KeepScroll'

/** The game's own settings (view size, camera, movement), grouped by category; the schema in shared/gameSettings.ts drives the form. */
export function GameSettingsPage() {
  const { settings, loading, error, dirty, syncNote, set, reset } = useGameSettings()

  const status = error
    ? { text: error, tone: 'text-destructive' }
    : dirty
      ? { text: 'Saving…', tone: 'text-muted-foreground' }
      : syncNote
        ? { text: `Saved in the project. Not copied to the game: ${syncNote}`, tone: 'text-muted-foreground' }
        : { text: 'Saved. The game uses it the next time it loads.', tone: 'text-muted-foreground' }

  const view = settings ? viewSizeForTiles(settings.display.visibleTilesX) : null

  return (
    <div className="mx-auto h-full w-full max-w-2xl overflow-y-auto overscroll-contain p-12 pt-14 text-xs" data-testid="game-settings">
      <KeepScroll />
      <div className="mb-6 flex items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Game Settings</h1>
          <p className="text-muted-foreground">How the game looks and plays.</p>
        </div>
        <EdButton onClick={reset} disabled={!settings} title="Put every setting back to its default">
          Reset to defaults
        </EdButton>
      </div>

      {loading ? <p className="text-muted-foreground">Loading…</p> : null}

      {settings ? (
        <div className="space-y-4" style={{ ['--label-w' as string]: '14rem' }}>
          {GAME_SETTINGS_SCHEMA.map((category) => (
            <Section key={category.id} openKey={`gameSettings.${category.id}`} title={category.label} info={category.description}>
              <div className="space-y-1">
                {category.fields.map((field) => {
                  const value = (settings[category.id] as unknown as Record<string, GameSettingValue>)[field.key]
                  return field.kind === 'inputMap' ? (
                    <InputMapEditor key={field.key} info={field.info} actions={value as InputAction[]} onChange={(next) => set(category.id, field.key, next)} />
                  ) : field.kind === 'languages' ? (
                    <LanguagesEditor key={field.key} info={field.info} languages={value as Language[]} onChange={(next) => set(category.id, field.key, next)} />
                  ) : field.kind === 'uiThemes' ? (
                    <ThemesEditor key={field.key} info={field.info} themes={value as UiTheme[]} used={settings.ui.theme} onChange={(next) => set(category.id, field.key, next)} onUse={(id) => set('ui', 'theme', id)} />
                  ) : (
                    <SettingRow key={field.key} field={field} value={value as SettingValue} uiThemes={settings.ui.themes} onChange={(next) => set(category.id, field.key, next)} />
                  )
                })}
                {category.id === 'display' && view ? (
                  <p className="pt-1 text-muted-foreground" data-testid="view-size">
                    Shows {settings.display.visibleTilesX} × {Math.round((view.height / 32) * 10) / 10} tiles ({view.width} × {view.height} px)
                  </p>
                ) : null}
              </div>
            </Section>
          ))}
        </div>
      ) : null}

      <p className={`mt-4 ${status.tone}`} role="status" data-testid="settings-status">
        {status.text}
      </p>
    </div>
  )
}

export function SettingRow({ field, value, uiThemes, onChange }: { field: SettingField; value: SettingValue; /** What a theme pick offers. */ uiThemes?: readonly UiTheme[]; onChange: (value: SettingValue) => void }) {
  const id = `setting-${field.key}`
  return (
    <Field label={field.label} info={field.info} htmlFor={id}>
      {field.kind === 'pick' ? (
        <PickSettingSelect id={id} field={field} value={typeof value === 'string' ? value : field.default} uiThemes={uiThemes} onChange={onChange} />
      ) : field.kind === 'toggle' ? (
        <Toggle id={id} aria-label={field.label} checked={value === true} onChange={onChange} />
      ) : field.kind === 'text' ? (
        <TextField id={id} aria-label={field.label} className="w-48" placeholder={field.placeholder ?? field.default} value={typeof value === 'string' ? value : field.default} onCommit={(text) => onChange(text.trim().slice(0, field.maxLength))} />
      ) : (
        <NumberField
          id={id}
          aria-label={field.label}
          size="sm"
          value={typeof value === 'number' ? value : field.default}
          min={field.min}
          max={field.max}
          step={field.step}
          unit={field.unit}
          onCommit={onChange}
        />
      )}
    </Field>
  )
}

/** A scene, a script (with the field's hook only), a time profile, a UI theme or a sound of the project, or None. */
function PickSettingSelect({ id, field, value, uiThemes, onChange }: { id: string; field: PickSetting; value: string; uiThemes?: readonly UiTheme[]; onChange: (value: string) => void }) {
  const scenes = useSceneLibrary()
  const scripts = useScriptProject()
  const looks = useLookLibrary()
  if (field.pick === 'sound') return <SoundPicker id={id} label={field.label} value={value} onChange={onChange} clearLabel={field.none ?? 'None'} />
  const options = pickSettingOptions(field, value, { scenes: scenes.entries, scripts: scripts.info, lookProfiles: looks.file.profiles, uiThemes })
  return <Select id={id} aria-label={field.label} value={value} options={options} onChange={onChange} />
}
