import { describe, expect, it } from 'vitest'
import {
  NEW_SCRIPT_TEMPLATE,
  ancestorFolders,
  autoloadNameProblem,
  autoloadsAfterRename,
  autoloadsWithout,
  buildScriptTree,
  defaultAutoloadName,
  isValidScriptId,
  joinScriptPath,
  renamedAutoload,
  scriptFolderOf,
  scriptIdFromName,
  scriptIdProblem,
  uniqueScriptId,
  withAutoload,
} from './scriptEdit'

describe('script ids', () => {
  it('accepts paths of letters, digits, - and _ and refuses the rest', () => {
    for (const ok of ['a', 'demo/elevator', 'Puzzle_1/boulder-2', 'demo/elevator.test']) expect(isValidScriptId(ok), ok).toBe(true)
    for (const bad of ['', '/a', 'a/', 'a//b', '../a', 'a b', '.x', 'a.ts', 'a.test/b', 'a.test.test', '.test']) expect(isValidScriptId(bad), bad).toBe(false)
  })

  it('says what is wrong with a typed id', () => {
    expect(scriptIdProblem('', [])).toMatch(/name/)
    expect(scriptIdProblem('a b', [])).toMatch(/letters/)
    expect(scriptIdProblem('a', ['a'])).toMatch(/already exists/)
    expect(scriptIdProblem('a', ['a'], 'a')).toBeNull()
    expect(scriptIdProblem('b', ['a'])).toBeNull()
  })

  it('makes free ids, paths and ids from node names', () => {
    expect(uniqueScriptId('x', ['x', 'x-2'])).toBe('x-3')
    expect(joinScriptPath('a/b', 'c')).toBe('a/b/c')
    expect(joinScriptPath('', 'c')).toBe('c')
    expect(scriptFolderOf('a/b/c')).toBe('a/b')
    expect(scriptFolderOf('c')).toBe('')
    expect(scriptIdFromName('  Lift #2 ')).toBe('Lift-2')
    expect(scriptIdFromName('???')).toBe('new-script')
  })

  it('the template shows a property, a signal, ready, process and a method', () => {
    for (const part of ['defineScript', 'prop.', 'signals:', 'ready()', 'process(dt)', 'methods:']) expect(NEW_SCRIPT_TEMPLATE).toContain(part)
  })
})

describe('buildScriptTree', () => {
  const scripts = ['demo/elevator', 'demo/boulder', 'top', 'autoload/clock']
  it('nests folders first, sorted, and keeps empty folders', () => {
    const tree = buildScriptTree(scripts, ['demo', 'autoload', 'empty/inner'])
    expect(tree.children.map((c) => `${c.kind}:${c.path}`)).toEqual(['folder:autoload', 'folder:demo', 'folder:empty', 'file:top'])
    expect(tree.children[1].children.map((c) => c.path)).toEqual(['demo/boulder', 'demo/elevator'])
    expect(tree.children[2].children[0].path).toBe('empty/inner')
  })

  it('a search keeps only matching scripts and their folders', () => {
    const tree = buildScriptTree(scripts, ['empty'], 'ELEV')
    expect(tree.children).toHaveLength(1)
    expect(tree.children[0].children.map((c) => c.path)).toEqual(['demo/elevator'])
  })

  it('lists the folders above a path', () => {
    expect(ancestorFolders('a/b/c')).toEqual(['a', 'a/b'])
    expect(ancestorFolders('c')).toEqual([])
  })
})

describe('autoload list', () => {
  it('names autoloads after their script and keeps names free', () => {
    expect(defaultAutoloadName('autoload/clock', [])).toBe('clock')
    expect(defaultAutoloadName('autoload/clock', ['clock'])).toBe('clock2')
    expect(defaultAutoloadName('a/3d-map', [])).toBe('_3d_map')
    expect(autoloadNameProblem('', [])).toMatch(/name/)
    expect(autoloadNameProblem('1a', [])).toMatch(/digits/)
    expect(autoloadNameProblem('clock', ['clock'])).toMatch(/another/)
    expect(autoloadNameProblem('clock', [])).toBeNull()
  })

  it('switches, renames and follows scripts', () => {
    const on = withAutoload([], 'autoload/clock', true)
    expect(on).toEqual([{ name: 'clock', script: 'autoload/clock' }])
    expect(withAutoload(on, 'autoload/clock', false)).toEqual([])
    expect(renamedAutoload(on, 'autoload/clock', 'time')[0].name).toBe('time')
    expect(autoloadsAfterRename(on, 'autoload/clock', 'x/clock')[0].script).toBe('x/clock')
    expect(autoloadsWithout(on, (s) => s.startsWith('autoload/'))).toEqual([])
  })
})
