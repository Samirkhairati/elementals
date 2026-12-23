import { afterEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { defaultGameSettings, normalizeGameSettings } from '../../../../../../shared/gameSettings'
import { ComponentType } from '@/types/editor'
import { createDefaultComponent } from '../../../../../../shared/engine/components'
import { noteGameSettings, setSunPreviewHour, sunPreview } from '@/lib/gameView'
import { ComponentCard } from './ComponentCard'

afterEach(() => {
  setSunPreviewHour(null)
  noteGameSettings(defaultGameSettings())
})

describe('the Shadow Body card', () => {
  const card = (props = {}) => {
    const onUpdateProp = vi.fn()
    render(<ComponentCard type={'ShadowBody' as ComponentType} props={{ ...createDefaultComponent('ShadowBody', props) }} onUpdateProp={onUpdateProp} onRemove={() => {}} />)
    fireEvent.click(screen.getByText('Shadow Body'))
    return onUpdateProp
  }

  it('has the sizes; Rise only with a sloped roof', () => {
    card()
    for (const label of ['Width', 'Height', 'Depth', 'Roof']) expect(screen.getByText(label)).toBeInTheDocument()
    expect(screen.queryByText('Rise')).toBeNull()
  })

  it('shows Rise with a sloped roof', () => {
    card({ roof: 'slope' })
    expect(screen.getByText('Rise')).toBeInTheDocument()
  })

  it('the preview hour moves the shadows on the map, saves nothing and goes back to the settings', () => {
    noteGameSettings(normalizeGameSettings({ sun: { startHour: 9 } }))
    const onUpdateProp = card()
    expect(screen.getByText('Preview hour (09:00)')).toBeInTheDocument()
    fireEvent.keyDown(screen.getByRole('slider', { name: 'Preview hour slider' }), { key: 'ArrowRight' })
    expect(sunPreview()).toMatchObject({ hour: 9.25, previewing: true })
    expect(screen.getByText('Preview hour (09:15)')).toBeInTheDocument()
    expect(onUpdateProp).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: /preview hour/i }))
    expect(sunPreview()).toMatchObject({ hour: 9, previewing: false })
  })
})
