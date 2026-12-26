// The project's look profiles as a list: Default, then the author's (time of day, weather, ...). The picked one is what the
// canvas shows and what the Look panel edits.

import { Check, MoreHorizontal, Pencil, Play, Plus, SunMoon, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { lookId } from '../../../../../shared/look/schema'
import { updateLooksFile, useLookLibrary } from '@/lib/look/lookLibrary'
import { setLookView } from '@/lib/look/lookView'
import { setRememberedOpen } from '@/lib/openState'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Card, IconButton } from '../ui/controls'
import { RenameInput } from '../ui/RenameInput'
import { TreeLeafRow } from '../ui/tree'

const OPEN_KEY = 'look.profiles'

export function LookProfileList({ profile, hasOwn }: { profile: string | null; hasOwn: (p: string) => boolean }) {
  const lib = useLookLibrary()
  const [renaming, setRenaming] = useState<string | null>(null)
  const profiles = lib.file.profiles
  const start = lib.file.start ?? profiles[0]?.id
  const add = () => {
    const id = lookId('p')
    updateLooksFile((f) => ({ ...f, profiles: [...f.profiles, { id, name: `Profile ${f.profiles.length + 1}` }] }))
    setLookView({ profile: id })
    setRenaming(id)
    setRememberedOpen(OPEN_KEY, true)
  }
  const remove = (id: string) => {
    updateLooksFile((f) => ({ ...f, profiles: f.profiles.filter((x) => x.id !== id), ...(f.start === id ? { start: undefined } : {}) }))
    if (profile === id) setLookView({ profile: null })
  }
  const icon = <SunMoon className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />

  return (
    <Card
      caps
      collapsible
      defaultOpen
      openKey={OPEN_KEY}
      title="Profile"
      summary={profile === null ? 'Default' : profiles.find((p) => p.id === profile)?.name}
      info="Profiles are the project's lighting states (time of day, weather...). Every map, layer and picture can have a look per profile; without one it uses its Default look (a dot marks the profiles this one has its own look in). The game switches profile with the Set Look Profile event command and starts in the one marked with an arrow."
      actions={
        <IconButton aria-label="New profile" title="New profile" onClick={add}>
          <Plus />
        </IconButton>
      }
    >
      <div role="listbox" aria-label="Look profile" className="flex max-h-56 flex-col gap-0.5 overflow-y-auto">
        <TreeLeafRow flat depth={0} role="option" aria-label="Default" aria-selected={profile === null} icon={icon} name="Default" selected={profile === null} onClick={() => setLookView({ profile: null })} />
        {profiles.map((p) =>
          renaming === p.id ? (
            <RenameInput key={p.id} initial={p.name} label="Profile name" className="shrink-0 flex-none" onRename={(name) => updateLooksFile((f) => ({ ...f, profiles: f.profiles.map((x) => (x.id === p.id ? { ...x, name } : x)) }))} onClose={() => setRenaming(null)} />
          ) : (
            <TreeLeafRow
              key={p.id}
              flat
              depth={0}
              role="option"
              aria-label={p.name}
              aria-selected={profile === p.id}
              title={hasOwn(p.id) ? `${p.name}: its own look here` : `${p.name}: the same as Default here`}
              icon={icon}
              name={p.name}
              badges={start === p.id ? <Play className="size-2.5 shrink-0 fill-current text-muted-foreground" aria-label="The game starts here" /> : null}
              trailing={hasOwn(p.id) ? <span className="size-1.5 rounded-full bg-primary" /> : undefined}
              selected={profile === p.id}
              onClick={() => setLookView({ profile: p.id })}
              onDoubleClick={() => setRenaming(p.id)}
              actions={
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <IconButton aria-label={`${p.name} menu`} title="More">
                      <MoreHorizontal />
                    </IconButton>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem onSelect={() => setRenaming(p.id)}>
                      <Pencil /> Rename
                    </DropdownMenuItem>
                    <DropdownMenuItem disabled={start === p.id} onSelect={() => updateLooksFile((f) => ({ ...f, start: p.id }))}>
                      <Check /> The game starts here
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem destructive onSelect={() => remove(p.id)}>
                      <Trash2 /> Delete
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              }
            />
          )
        )}
      </div>
    </Card>
  )
}
