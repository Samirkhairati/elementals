import React from 'react'
import { hourLabel } from '../../../../../../shared/sun'
import { useSunPreview } from '@/lib/gameView'
import { previewHour } from '@/lib/timeProfile'
import { Field, ResetButton, SliderNumber } from '../../ui/controls'

/** Under the Shadow Body card and the Sun's: the hour the map shows the shadows for. Only in the editor, nothing is saved. */
export function ShadowPreviewHour() {
  const { hour, previewing } = useSunPreview()
  return (
    <Field
      stack
      label={`Preview hour (${hourLabel(hour)})`}
      info="The hour the map shows while you work; it is not saved. While a time profile is in view, it moves on to the one of that hour. The game starts at Game Settings > Sun and shadows > Hour of the day, and scripts move it (the clock autoload, game.sun.hour)."
    >
      <div className="flex items-center gap-1">
        <SliderNumber label="Preview hour" value={hour} min={0} max={23.75} step={0.25} unit="h" onCommit={previewHour} />
        <ResetButton name="preview hour" disabled={!previewing} onReset={() => previewHour(null)} />
      </div>
    </Field>
  )
}
