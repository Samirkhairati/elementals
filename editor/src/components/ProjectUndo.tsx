import { useLocation } from '@tanstack/react-router'
import { useShortcuts } from '@/hooks/useShortcuts'
import { stepProject, useProjectSteps } from '@/lib/projectHistory'

/** Ctrl/Cmd+Z and redo in every view but the Map Editor, which has the open map's steps in its timeline too. Renders nothing. */
export function ProjectUndo() {
  const pathname = useLocation({ select: (l) => l.pathname })
  useProjectSteps() // the history is followed from the start, whatever view is shown
  const step = (undo: boolean) => (e: KeyboardEvent) => {
    e.preventDefault()
    void stepProject(undo)
  }
  useShortcuts({ 'edit.undo': step(true), 'edit.redo': step(false) }, pathname !== '/editor')
  return null
}
