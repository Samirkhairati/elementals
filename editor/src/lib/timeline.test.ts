import { describe, expect, it } from 'vitest'
import { nextSide, timelineOf } from './timeline'
import type { MapStep } from './history'
import type { ProjectStep } from './projectHistory'

const map = (at: number, undone = false): MapStep => ({ key: at, at, undone, label: () => `map ${at}` })
const project = (at: number, undone = false, blocked = false): ProjectStep => ({ id: at, at, undone, blocked, label: `project ${at}` })

describe('the timeline', () => {
  it('takes back the latest of both histories, and does again the earliest undone', () => {
    expect(nextSide(true, [map(1), map(3)], [project(2)])).toBe('map')
    expect(nextSide(true, [map(1), map(3, true)], [project(2)])).toBe('project')
    expect(nextSide(false, [map(1, true), map(3, true)], [project(2, true)])).toBe('map')
    expect(nextSide(false, [map(1), map(3, true)], [project(2, true)])).toBe('project')
    expect(nextSide(true, [map(1, true)], [])).toBeNull()
  })
  it('passes over a step that cannot be taken back', () => {
    expect(nextSide(true, [map(1)], [project(2, false, true)])).toBe('map')
    expect(nextSide(true, [], [project(2, false, true)])).toBeNull()
  })
  it('lists both by time', () => {
    expect(timelineOf([map(1), map(3)], [project(2, true)]).map((i) => [i.label(), i.undone])).toEqual([['map 1', false], ['project 2', true], ['map 3', false]])
  })
})
