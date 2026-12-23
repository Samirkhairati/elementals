import React from 'react'
import { hourLabel } from '../../../../../../shared/sun'
import { setSunPreviewHour, useSunPreview } from '@/lib/gameView'
import { Field, ResetButton, SliderNumber } from '../../ui/controls'

/** Under the Shadow Body card: the hour the map shows the shadows for. Only in the editor, nothing is saved. */
export function ShadowPreviewHour() {
  const { hour, previewing } = useSunPreview()
  return (
    <Field
      stack
      label={`Preview hour (${hourLabel(hour)})`}
      info="The hour the map shows the shadows for while you work; it is not saved. The game starts at Game Settings > Sun and shadows > Hour of the day, and scripts move it (the clock autoload, game.sun.hour). The editor draws shadows on the ground only; in the game they climb other bodies' walls and roofs too."
    >
      <div className="flex items-center gap-1">
        <SliderNumber label="Preview hour" value={hour} min={0} max={23.75} step={0.25} unit="h" onCommit={setSunPreviewHour} />
        <ResetButton name="preview hour" disabled={!previewing} onReset={() => setSunPreviewHour(null)} />
      </div>
    </Field>
  )
}
