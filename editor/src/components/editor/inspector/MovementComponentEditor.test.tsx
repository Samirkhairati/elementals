/* eslint-disable @typescript-eslint/no-explicit-any -- tests build partial editor contexts and entity props */
import React from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { MovementComponentEditor, PathEditor, WanderPreview } from './MovementComponentEditor'
import { resetPluginProjectForTests } from '@/plugins/pluginProject'
import { INSTALLED_PLUGINS, normalizePluginProject } from '../../../../../shared/plugins'

// The test-only plugin stands in for one that has every extension point (shared/plugins/testing).
vi.mock('../../../../../shared/plugins/installed', () => import('../../../../../shared/plugins/testing/installed'))

const mv = (over: Record<string, any> = {}) => ({ controller: 'none', speed: 100, canRun: true, wanderRadius: 3, wanderInterval: 4000, ...over })

function setup(value = mv()) {
  const onChange = vi.fn()
  render(<MovementComponentEditor entityId="e" value={value} components={{ Movement: value }} onChange={onChange} onChangeMany={vi.fn()} />)
  return { onChange }
}

/** Opens every info popover (the explanations are behind the "i" icons). */
const openInfo = () => screen.getAllByRole('button', { name: 'More info' }).forEach((b) => fireEvent.click(b))

describe('MovementComponentEditor', () => {
  it('explains each controller in one line (in its info popover)', () => {
    setup()
    openInfo()
    expect(screen.getByTestId('controller-description')).toHaveTextContent('Stays put')
    fireEvent.click(screen.getByRole('radio', { name: /Wander/ }))
  })

  it('switches the controller', () => {
    const { onChange } = setup()
    fireEvent.click(screen.getByRole('radio', { name: /Player/ }))
    expect(onChange).toHaveBeenCalledWith('controller', 'player')
    fireEvent.click(screen.getByRole('radio', { name: /Wander/ }))
    expect(onChange).toHaveBeenCalledWith('controller', 'wander')
  })

  it('shows only the fields that apply: none', () => {
    setup(mv({ controller: 'none' }))
    expect(screen.getByLabelText('Speed')).toBeInTheDocument()
    expect(screen.queryByLabelText('Can run')).toBeNull()
    expect(screen.queryByLabelText('Wander radius')).toBeNull()
    expect(screen.queryByTestId('wander-preview')).toBeNull()
  })

  it('shows only the fields that apply: player', () => {
    const { onChange } = setup(mv({ controller: 'player' }))
    openInfo()
    expect(screen.getByTestId('controller-description')).toHaveTextContent('input')
    expect(screen.getByLabelText('Speed')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('switch', { name: 'Can run' }))
    expect(onChange).toHaveBeenCalledWith('canRun', false)
    expect(screen.queryByLabelText('Wander radius')).toBeNull()
  })

  it('shows only the fields that apply: wander, with the radius ring preview', () => {
    const { onChange } = setup(mv({ controller: 'wander', wanderRadius: 4 }))
    expect(screen.queryByLabelText('Can run')).toBeNull()
    expect(screen.getByTestId('wander-preview')).toHaveAttribute('aria-label', expect.stringContaining('4 tiles'))
    const radius = screen.getByLabelText('Wander radius')
    fireEvent.change(radius, { target: { value: '6' } })
    fireEvent.keyDown(radius, { key: 'Enter' })
    expect(onChange).toHaveBeenCalledWith('wanderRadius', 6)
    const interval = screen.getByLabelText('Wander interval')
    fireEvent.change(interval, { target: { value: '9000' } })
    fireEvent.blur(interval)
    expect(onChange).toHaveBeenCalledWith('wanderInterval', 9000)
  })

  it('speed is edited with units and clamped', () => {
    const { onChange } = setup(mv({ controller: 'player' }))
    const speed = screen.getByLabelText('Speed')
    fireEvent.change(speed, { target: { value: '9999' } })
    fireEvent.blur(speed)
    expect(onChange).toHaveBeenCalledWith('speed', 500)
    expect(screen.getByText('px/s')).toBeInTheDocument()
  })

  it('says that tile-based vs free movement is a game setting', () => {
    setup(mv({ controller: 'player' }))
    openInfo()
    expect(screen.getByText(/setting of the game/)).toBeInTheDocument()
  })

  it('the wander preview draws the start tile smaller as the radius grows', () => {
    const startTile = () => {
      const rects = document.querySelectorAll('[data-testid="wander-preview"] rect')
      return Number(rects[rects.length - 1].getAttribute('width'))
    }
    const { rerender } = render(<WanderPreview radius={1} />)
    const small = startTile()
    rerender(<WanderPreview radius={5} />)
    expect(startTile()).toBeLessThan(small)
    expect(document.querySelector('[data-testid="wander-preview"] circle')).toBeInTheDocument()
  })
})

describe('Patrol and Follow', () => {
  it('Patrol: lists the path points, adds one beside the last, edits and removes them; mode and wait', () => {
    const { onChange } = setup(mv({ controller: 'patrol', path: [{ x: 2, y: 0 }], pathMode: 'loop', pathWait: 1000 }))
    expect(screen.getAllByTestId('path-point')).toHaveLength(1)
    expect(screen.getByTestId('path-preview')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Point/ }))
    expect(onChange).toHaveBeenCalledWith('path', [{ x: 2, y: 0 }, { x: 3, y: 0 }])
    fireEvent.click(screen.getByRole('button', { name: 'Remove point 1' }))
    expect(onChange).toHaveBeenCalledWith('path', [])
    fireEvent.click(screen.getByRole('radio', { name: /There and back/ }))
    expect(onChange).toHaveBeenCalledWith('pathMode', 'pingpong')
    expect(screen.getByLabelText('Wait at each point')).toBeInTheDocument()
    expect(screen.queryByLabelText('Follow target')).toBeNull()
  })

  it('PathEditor commits a typed coordinate', () => {
    const onChange = vi.fn()
    render(<PathEditor path={[{ x: 1, y: 1 }]} onChange={onChange} />)
    const y = screen.getByLabelText('Point 1 y')
    fireEvent.change(y, { target: { value: '-3' } })
    fireEvent.blur(y)
    expect(onChange).toHaveBeenCalledWith([{ x: 1, y: -3 }])
  })

  it('Follow: target (empty = the player) and distance', () => {
    const { onChange } = setup(mv({ controller: 'follow', followTarget: '', followDistance: 1 }))
    const target = screen.getByLabelText('Follow target')
    expect(target).toHaveAttribute('placeholder', 'the player')
    fireEvent.change(target, { target: { value: ' Leader ' } })
    fireEvent.blur(target)
    expect(onChange).toHaveBeenCalledWith('followTarget', 'Leader')
    expect(screen.getByLabelText('Follow distance')).toBeInTheDocument()
    expect(screen.queryByTestId('path-editor')).toBeNull()
  })
})

describe('plugin controllers (docs/phase6-plan.md A4)', () => {
  const withPlugins = (enabled: string[]) => resetPluginProjectForTests({ project: normalizePluginProject({ version: 1, enabled }, INSTALLED_PLUGINS) })
  afterEach(() => resetPluginProjectForTests())

  it("offers the enabled plugins' controllers and builds their fields from the manifest", () => {
    withPlugins(['testing'])
    const { onChange } = setup()
    fireEvent.click(screen.getByRole('radio', { name: /Runner/ }))
    expect(onChange).toHaveBeenCalledWith('controller', 'testing.runner')
  })

  it('edits a plugin controller\'s values into controllerProps', () => {
    withPlugins(['testing'])
    const { onChange } = setup(mv({ controller: 'testing.runner', controllerProps: { range: 4 } }))
    expect(screen.getByRole('radio', { name: /Runner/ })).toBeChecked()
    expect(screen.getByLabelText('Speed')).toBeInTheDocument()
    const runs = screen.getByRole('spinbutton', { name: /Runs/ })
    fireEvent.change(runs, { target: { value: '5' } })
    fireEvent.blur(runs)
    expect(onChange).toHaveBeenCalledWith('controllerProps', { range: 4, distance: 5, rest: 600 })
  })

  it('flags a controller of an off plugin and one no plugin has', () => {
    withPlugins([])
    setup(mv({ controller: 'testing.runner' }))
    expect(screen.getByTestId('controller-plugin-off')).toHaveTextContent('plugin-off')
    expect(screen.getByRole('radio', { name: /Runner/ })).toBeChecked()
  })

  it('names a controller no installed plugin has', () => {
    setup(mv({ controller: 'gone.walker' }))
    expect(screen.getByTestId('unknown-controller')).toHaveTextContent('unknown-controller')
  })
})
