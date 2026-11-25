import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import type { ReactNode } from 'react'
import { PrefabMenuItems, type PrefabMenuParts } from './PrefabMenuItems'
import type { NodePrefab } from '../../../../../shared/prefabs'

// Plain stand-ins for the menu parts: every folder shows its content at once.
const parts: PrefabMenuParts = {
  Item: ({ children, onClick, disabled, ...rest }) => (
    <button type="button" disabled={disabled} onClick={onClick} data-testid={rest['data-testid']}>
      {children}
    </button>
  ),
  Sub: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
  SubTrigger: ({ children, ...rest }) => <div data-testid={rest['data-testid']}>{children}</div>,
  SubContent: ({ children }) => <div>{children}</div>,
  Separator: () => <hr />,
}

const prefab = (id: string, folder?: string): NodePrefab => ({ id, name: id, ...(folder ? { folder } : {}), node: { id, type: 'group', name: id, children: [] } })
const list = [prefab('sign', 'Entities'), prefab('gym', 'Buildings/Poke'), prefab('house a', 'Buildings/Town'), prefab('lamp')]

describe('PrefabMenuItems', () => {
  it('lists folders with their prefab count, then the top-level prefabs', () => {
    render(<PrefabMenuItems prefabs={list} parts={parts} onPick={() => {}} />)
    expect(screen.getByTestId('prefab-folder-Buildings')).toHaveTextContent('Buildings2')
    expect(screen.getByTestId('prefab-folder-Buildings/Poke')).toBeInTheDocument()
    expect(screen.getByTestId('prefab-lamp')).toBeInTheDocument()
  })

  it('searches every folder and picks a hit', () => {
    const onPick = vi.fn()
    render(<PrefabMenuItems prefabs={list} parts={parts} onPick={onPick} />)
    fireEvent.change(screen.getByLabelText('Search prefabs'), { target: { value: 'gym' } })
    expect(screen.queryByTestId('prefab-folder-Buildings')).toBeNull()
    expect(screen.getByTestId('prefab-gym')).toHaveTextContent('Buildings/Poke')
    fireEvent.click(screen.getByTestId('prefab-gym'))
    expect(onPick).toHaveBeenCalledWith(list[1])
    fireEvent.change(screen.getByLabelText('Search prefabs'), { target: { value: 'nothing' } })
    expect(screen.getByText('No prefab matches')).toBeInTheDocument()
  })
})
