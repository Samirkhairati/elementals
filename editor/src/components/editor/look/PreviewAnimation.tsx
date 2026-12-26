// Whether what moves by itself (shaders, god rays, clouds, mist, dust, flickering lamps) also moves on the editor's map. One switch for
// all of it, kept per browser (lookView.animate): the play button of the top toolbar, and beside whatever it is about.

import { Pause, Play } from 'lucide-react'
import { setLookView, useLookView } from '@/lib/look/lookView'
import { EdButton, Field, Toggle } from '../ui/controls'

const HELP = 'Moves shaders, god rays, clouds, mist, dust and flickering lamps on the map while you work. Only here: the game always plays them.'

export function PreviewButton() {
  const { animate } = useLookView()
  return (
    <EdButton size="sm" aria-label="Preview animation" aria-pressed={animate} title={HELP} onClick={() => setLookView({ animate: !animate })}>
      {animate ? <Pause /> : <Play />} {animate ? 'Pause' : 'Play'}
    </EdButton>
  )
}

export function PreviewAnimationField() {
  const { animate } = useLookView()
  return (
    <Field label="Preview" info={HELP}>
      <Toggle aria-label="Preview animation" checked={animate} onChange={(on) => setLookView({ animate: on })} />
    </Field>
  )
}
