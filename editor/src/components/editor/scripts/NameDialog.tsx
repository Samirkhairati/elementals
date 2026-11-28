// A small dialog that asks for one name or path (New script, New folder, Rename / Move): the confirm button is the one marked
// `data-dialog-confirm`, a typed value the page refuses shows why under the field.

import { useState } from 'react'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'

export interface NameDialogProps {
  open: boolean
  title: string
  description?: React.ReactNode
  label: string
  initial: string
  confirmLabel: string
  /** What is wrong with the typed value, or null. */
  problem: (value: string) => string | null
  onConfirm: (value: string) => void
  onClose: () => void
  /** More fields under the name (New script: the template). */
  extra?: React.ReactNode
}

export function NameDialog({ open, ...rest }: NameDialogProps) {
  return (
    <Dialog open={open} onOpenChange={(o) => !o && rest.onClose()}>
      <DialogContent>{open && <NameForm {...rest} />}</DialogContent>
    </Dialog>
  )
}

function NameForm({ title, description, label, initial, confirmLabel, problem, onConfirm, onClose, extra }: Omit<NameDialogProps, 'open'>) {
  const [value, setValue] = useState(initial)
  const clean = value.trim()
  const issue = clean ? problem(clean) : null
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        if (clean && !issue) onConfirm(clean)
      }}
    >
      <DialogHeader>
        <DialogTitle>{title}</DialogTitle>
        {description && <DialogDescription>{description}</DialogDescription>}
      </DialogHeader>
      <div className="flex flex-col gap-1.5 py-3">
        <label className="ed-label" htmlFor="script-name-field">{label}</label>
        <Input id="script-name-field" value={value} onChange={(e) => setValue(e.target.value)} autoFocus onFocus={(e) => e.currentTarget.select()} spellCheck={false} />
        {issue && <p role="alert" className="text-ed-label text-destructive">{issue}</p>}
        {extra}
      </div>
      <DialogFooter className="gap-2 sm:space-x-0">
        <button type="button" onClick={onClose} className="ed-btn">Cancel</button>
        <button type="submit" className="ed-btn" data-variant="primary" data-dialog-confirm disabled={!clean || !!issue}>{confirmLabel}</button>
      </DialogFooter>
    </form>
  )
}
