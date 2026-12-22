import { render, screen } from '@testing-library/react'
import { expect, it } from 'vitest'
import { Tree, TreeFolder, TreeItem } from './tree'

it('a row knows how deep it is, for its indent guides, and a folder shows its arrow alone', () => {
  render(
    <Tree label="Things">
      <TreeFolder name="Outer" depth={0} open onToggle={() => {}}>
        <TreeFolder name="Inner" depth={1} open onToggle={() => {}}>
          <TreeItem name="Leaf" depth={2} onClick={() => {}} />
        </TreeFolder>
      </TreeFolder>
    </Tree>
  )
  const depth = (name: string) => screen.getByText(name).closest<HTMLElement>('.ed-row')!.style.getPropertyValue('--tree-depth')
  expect([depth('Outer'), depth('Inner'), depth('Leaf')]).toEqual(['0', '1', '2'])
  expect(screen.getByRole('button', { name: 'Outer' }).querySelectorAll('svg')).toHaveLength(1)
})

it('a closed folder draws none of its rows', () => {
  render(
    <Tree>
      <TreeFolder name="Outer" depth={0} open={false} onToggle={() => {}}>
        <TreeItem name="Leaf" depth={1} onClick={() => {}} />
      </TreeFolder>
    </Tree>
  )
  expect(screen.queryByText('Leaf')).toBeNull()
})
