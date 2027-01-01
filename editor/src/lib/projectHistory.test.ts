import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { asOneStep, getProjectSteps, refreshProjectHistory, reloadOnRestore, resetProjectHistoryForTests, stepProject } from './projectHistory'
import { createSaveQueue } from './saveQueue'

const calls: string[] = []
let steps: { id: number; at: number; label: string; undone: boolean }[] = []
let fail: number | null = null

beforeEach(() => {
  calls.length = 0
  fail = null
  steps = [1, 2].map((id) => ({ id, at: id, label: `step ${id}`, undone: false }))
  const move = (undone: boolean) => async (id?: number) => {
    calls.push(`${undone ? 'undo' : 'redo'} ${id}`)
    if (id === fail) return { success: false, error: 'changed since' }
    steps = steps.map((s) => (s.id === id ? { ...s, undone } : s))
    return { success: true, step: { id, label: `step ${id}` }, paths: ['looks.json'] }
  }
  window.electronAPI = {
    getHistory: async () => ({ success: true, steps }),
    undoChange: move(true),
    redoChange: move(false),
    beginStep: async (label: string) => (calls.push(`begin ${label}`), { success: true }),
    endStep: async () => (calls.push('end'), { success: true }),
  } as never
  resetProjectHistoryForTests()
})
afterEach(() => {
  window.electronAPI = undefined as never
  resetProjectHistoryForTests()
})

describe('undo of the project', () => {
  it('takes the latest step back, then the one before, and tells who holds the files', async () => {
    const looks = vi.fn()
    const other = vi.fn()
    const off = [reloadOnRestore(['looks.json'], looks), reloadOnRestore(['scenes'], other)]
    await refreshProjectHistory()
    void stepProject(true)
    await stepProject(true)
    await stepProject(false)
    expect(calls).toEqual(['undo 2', 'undo 1', 'redo 1'])
    expect(looks).toHaveBeenCalledTimes(3)
    expect(other).not.toHaveBeenCalled()
    off.forEach((f) => f())
  })

  it('writes what waits to be saved first', async () => {
    const queue = createSaveQueue({ delayMs: 60_000 })
    queue.schedule('x', async () => {
      calls.push('saved')
      steps = [...steps, { id: 3, at: 3, label: 'step 3', undone: false }]
    })
    await stepProject(true)
    expect(calls).toEqual(['saved', 'undo 3'])
  })

  it('passes over a step that cannot be taken back any more', async () => {
    fail = 2
    await refreshProjectHistory()
    expect(await stepProject(true)).toBe(false)
    expect(getProjectSteps()[1].blocked).toBe(true)
    expect(await stepProject(true)).toBe(true)
    expect(calls).toEqual(['undo 2', 'undo 1'])
  })

  it('an action of several writes is one step, closed also when it fails', async () => {
    await expect(asOneStep('Rename', async () => Promise.reject(new Error('no')))).rejects.toThrow('no')
    expect(calls).toEqual(['begin Rename', 'end'])
  })
})
