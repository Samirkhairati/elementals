// The project's time profiles as a list: Default, then the author's (morning, night, rain, ...). The picked one is what the canvas
// shows and what the panel around the list edits: the looks in the Look panel, a light on its card.

import { Check, MoreHorizontal, Pencil, Play, Plus, SunMoon, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { lookId } from '../../../../../shared/look/schema'
import { hourLabel } from '../../../../../shared/sun'
import { PROFILE_FADE, timedProfiles } from '../../../../../shared/timeProfiles'
import type { LookProfile } from '../../../../../shared/look/types'
import { updateLooksFile, useLookLibrary } from '@/lib/look/lookLibrary'
import { pickTimeProfile } from '@/lib/timeProfile'
import { setRememberedOpen } from '@/lib/openState'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Card, Field, IconButton, Segmented, SliderNumber } from '../ui/controls'
import { RenameInput } from '../ui/RenameInput'
import { useAskDelete } from '../ui/InlineConfirm'
import { TreeLeafRow } from '../ui/tree'

const OPEN_KEY = 'look.profiles'

/** `hasOwn`: what is edited here has something of its own in a profile (a dot marks it); `what`: how to call that. */
export function TimeProfileList({ profile, hasOwn, what }: { profile: string | null; hasOwn: (p: string) => boolean; what: string }) {
  const lib = useLookLibrary()
  const [renaming, setRenaming] = useState<string | null>(null)
  const { ask, box } = useAskDelete()
  const profiles = lib.file.profiles
  const timed = timedProfiles(profiles)
  // Without an hour anywhere the game starts in one and stays in it.
  const start = timed.length > 0 ? undefined : (lib.file.start ?? profiles[0]?.id)
  const picked = profiles.find((p) => p.id === profile)
  const change = (id: string, patch: Partial<LookProfile>) => updateLooksFile((f) => ({ ...f, profiles: f.profiles.map((x) => (x.id === id ? { ...x, ...patch } : x)) }))
  const add = () => {
    const id = lookId('p')
    updateLooksFile((f) => ({ ...f, profiles: [...f.profiles, { id, name: `Profile ${f.profiles.length + 1}`, begins: null }] }))
    pickTimeProfile(id)
    setRenaming(id)
    setRememberedOpen(OPEN_KEY, true)
  }
  const remove = (id: string) => {
    updateLooksFile((f) => ({ ...f, profiles: f.profiles.filter((x) => x.id !== id), ...(f.start === id ? { start: undefined } : {}) }))
    if (profile === id) pickTimeProfile(null)
  }
  const icon = <SunMoon className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />

  return (
    <Card
      caps
      collapsible
      defaultOpen
      openKey={OPEN_KEY}
      title="Time profile"
      summary={profile === null ? 'Default' : profiles.find((p) => p.id === profile)?.name}
      info="The times of day (and weathers) of the project, shared by all looks and lights. Pick one, then change a look or a light: that change belongs to it, and a dot marks where something has its own. What has none stays as in Default. The game goes from one to the next by its clock, at the hour each begins; one without an hour comes on with the event command Set Time Profile or game.look.setProfile."
      actions={
        <IconButton aria-label="New profile" title="New profile" onClick={add}>
          <Plus />
        </IconButton>
      }
    >
      <div role="listbox" aria-label="Time profile" className="flex max-h-56 flex-col gap-0.5 overflow-y-auto">
        <TreeLeafRow flat depth={0} role="option" aria-label="Default" aria-selected={profile === null} icon={icon} name="Default" selected={profile === null} onClick={() => pickTimeProfile(null)} />
        {profiles.map((p) =>
          renaming === p.id ? (
            <RenameInput key={p.id} initial={p.name} label="Profile name" className="shrink-0 flex-none" onRename={(name) => change(p.id, { name })} onClose={() => setRenaming(null)} />
          ) : (
            <TreeLeafRow
              key={p.id}
              flat
              depth={0}
              role="option"
              aria-label={p.name}
              aria-selected={profile === p.id}
              title={`${p.name}: ${hasOwn(p.id) ? `${what} of its own here` : 'the same as Default here'}`}
              icon={icon}
              name={p.name}
              badges={start === p.id ? <Play className="size-2.5 shrink-0 fill-current text-muted-foreground" aria-label="The game starts here" /> : null}
              trailing={
                <span className="flex items-center gap-1.5 text-ed-label text-muted-foreground">
                  {hasOwn(p.id) && <span className="size-1.5 rounded-full bg-primary" />}
                  {typeof p.begins === 'number' && hourLabel(p.begins)}
                </span>
              }
              selected={profile === p.id}
              onClick={() => pickTimeProfile(p.id)}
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
                    {timed.length === 0 && (
                      <DropdownMenuItem disabled={start === p.id} onSelect={() => updateLooksFile((f) => ({ ...f, start: p.id }))}>
                        <Check /> The game starts here
                      </DropdownMenuItem>
                    )}
                    <DropdownMenuSeparator />
                    <DropdownMenuItem destructive onSelect={() => ask({ name: p.name, text: 'Looks and lights with values of their own in it use Default there.', confirm: () => remove(p.id) })}>
                      <Trash2 /> Delete
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              }
            />
          )
        )}
      </div>
      {box}
      {picked && <ProfileTime profile={picked} onChange={(patch) => change(picked.id, patch)} />}
    </Card>
  )
}

/** When a profile comes on. */
function ProfileTime({ profile, onChange }: { profile: LookProfile; onChange: (patch: Partial<LookProfile>) => void }) {
  const { begins, fade = PROFILE_FADE } = profile
  const timed = typeof begins === 'number'
  return (
    <>
      <Field label="Comes on">
        <Segmented
          aria-label="When the profile comes on"
          value={timed ? 'hour' : 'event'}
          options={[
            { value: 'hour', label: 'By hour' },
            { value: 'event', label: 'By event' },
          ]}
          onChange={(v) => onChange({ begins: v === 'hour' ? (begins ?? 12) : null })}
        />
      </Field>
      {timed && (
        <>
          <Field label={`From ${hourLabel(begins)}`} info="The hour it begins at. It lasts until the next one begins.">
            <SliderNumber label="Begins at" value={begins} min={0} max={23.75} step={0.25} unit="h" onCommit={(v) => onChange({ begins: v })} />
          </Field>
          <Field label="Fades in" info="How many hours of the day it takes to come in over the one before it. 0: at once.">
            <SliderNumber label="Fades in over" value={fade} min={0} max={6} step={0.25} unit="h" onCommit={(v) => onChange({ fade: v })} />
          </Field>
        </>
      )}
    </>
  )
}
