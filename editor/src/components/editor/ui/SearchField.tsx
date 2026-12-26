// The search field on top of a list (the Scene panel, Scripts, the Database): a magnifier, the field, and a button that clears it.
// Esc clears it too, and leaves the field when it is empty; Enter does what `onEnter` says (pick the first match).
import { Search, X } from 'lucide-react'
import { cn } from '@/lib/utils'

interface Props {
  value: string
  onChange: (query: string) => void
  placeholder: string
  /** The accessible name (default: the placeholder without its dots). */
  label?: string
  onEnter?: () => void
  className?: string
}

export function SearchField({ value, onChange, placeholder, label = placeholder.replace(/…$/, ''), onEnter, className }: Props) {
  return (
    <div className={cn('relative min-w-0', className)}>
      <Search aria-hidden className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
      <input
        className="ed-input w-full pl-7 pr-7"
        aria-label={label}
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && onEnter) {
            e.preventDefault()
            onEnter()
          } else if (e.key === 'Escape') {
            e.preventDefault()
            if (value) onChange('')
            else e.currentTarget.blur()
          }
        }}
      />
      {value !== '' && (
        <button type="button" className="ed-iconbtn absolute right-1 top-1/2 h-6 w-6 -translate-y-1/2" title="Clear the search" aria-label="Clear search" onClick={() => onChange('')}>
          <X />
        </button>
      )}
    </div>
  )
}
