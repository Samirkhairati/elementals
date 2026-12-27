// The top toolbar's time menu: which time profile the canvas shows and the panels edit (Default or a profile: every look and light
// switches together, like the game's clock and Set Time Profile), and opening the Look panel. What of looks is shown is in the View menu.

import { ChevronDown, SunMoon } from 'lucide-react'
import { useLookLibrary } from '@/lib/look/lookLibrary'
import { pickTimeProfile, useTimeProfile } from '@/lib/timeProfile'
import { hourLabel } from '../../../../../shared/sun'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { cn } from '@/lib/utils'

const DEFAULT = '__default__'

export function LookToolbarMenu({ disabled, onOpenPanel }: { disabled?: boolean; onOpenPanel: () => void }) {
  const lib = useLookLibrary()
  const profile = useTimeProfile()
  const name = profile ? (lib.file.profiles.find((p) => p.id === profile)?.name ?? profile) : 'Default'
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild disabled={disabled}>
        <button
          type="button"
          aria-label="Time profile"
          title="Time profile: the time of day the canvas shows, and the looks and lights you edit (Alt+G opens the Look panel)"
          className={cn('flex h-6 items-center gap-1 rounded-sm px-1.5 text-ed-body text-foreground hover:bg-muted', disabled && 'opacity-50')}
        >
          <SunMoon className="h-3.5 w-3.5" />
          <span className="max-w-24 truncate">{name}</span>
          <ChevronDown className="h-3 w-3 opacity-60" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="center" className="min-w-48">
        <DropdownMenuLabel className="text-ed-label">Time profile</DropdownMenuLabel>
        <DropdownMenuRadioGroup value={profile ?? DEFAULT} onValueChange={(v) => pickTimeProfile(v === DEFAULT ? null : v)}>
          <DropdownMenuRadioItem value={DEFAULT} className="text-ed-body">
            Default
          </DropdownMenuRadioItem>
          {lib.file.profiles.map((p) => (
            <DropdownMenuRadioItem key={p.id} value={p.id} className="text-ed-body">
              {p.name}
              {typeof p.begins === 'number' && <span className="ml-auto pl-4 text-ed-label text-muted-foreground">{hourLabel(p.begins)}</span>}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem className="text-ed-body" onSelect={onOpenPanel}>
          Open Look panel…
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
