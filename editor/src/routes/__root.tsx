import { createRootRoute, Outlet, useRouterState } from '@tanstack/react-router'
import { SidebarProvider } from "@/components/ui/sidebar"
import { AppSidebar } from "@/components/app-sidebar"
import { ViewShortcuts } from "@/components/ViewShortcuts"
import { ProjectUndo } from "@/components/ProjectUndo"
import { NoticeBar } from "@/components/NoticeBar"
import { useThemeStore } from '@/store/themeStore'
import { Activity, Fragment, memo, useDeferredValue, useEffect, useState, type ComponentType, type CSSProperties, type ReactElement } from 'react'
import { IndexPage } from '@/routes/index'
import { EditorPage } from '@/routes/editor'
import { DatabasePage } from '@/components/editor/database/DatabasePage'
import { SettingsPage } from '@/routes/settings'
import { GameSettingsPage } from '@/routes/game-settings'
import { PluginsPage } from '@/routes/plugins'
import { MapGroupsPage } from '@/components/editor/mapGroups/MapGroupsPage'
import { ScriptsPage } from '@/components/editor/scripts/ScriptsPage'
import { loadScriptProject } from '@/scripts/scriptProject'
import { rememberViewSearch } from '@/lib/viewMemory'
import { ViewActiveContext } from '@/lib/viewActive'
import { ViewSkeleton } from '@/components/ViewSkeleton'

/**
 * The main views, kept alive once visited: switching from the Map Editor to the Database and back finds every view as
 * it was. The Map Editor is only hidden (it keeps its size and takes no clicks or focus: `inert`), so its dock, canvas
 * and panels stay exactly as they were; its window key handlers check `ViewActiveContext` (lib/viewActive) and it
 * reloads what another view may have changed when it is shown again. The other views are kept by React's <Activity>:
 * their state stays, their effects stop while hidden and run again (reloading their data) when shown.
 */
const KEPT_VIEWS: Record<string, ComponentType> = {
  '/': IndexPage,
  '/editor': EditorPage,
  '/map-groups': MapGroupsPage,
  '/database': DatabasePage,
  '/game-settings': GameSettingsPage,
  '/plugins': PluginsPage,
  '/scripts': ScriptsPage,
  '/settings': SettingsPage,
}

/** Views hidden by CSS only (their effects keep running): a dock layout would be rebuilt by <Activity>. */
const HIDDEN_BY_STYLE: ReadonlySet<string> = new Set(['/editor'])

/**
 * `visibility: hidden` alone is not enough: anything inside that sets `visibility: visible` (Dockview's sashes, the
 * canvas zoom bar...) would still show through the view on top. `opacity: 0` hides the whole subtree whatever it sets,
 * and z-index -1 keeps it under the shown view.
 */
const HIDDEN_STYLE: CSSProperties = { visibility: 'hidden', opacity: 0, zIndex: -1, position: 'absolute', inset: 0, pointerEvents: 'none' }

/** Each view's element, made once: a view draws itself again for its own reasons, never because the address changed. */
const VIEW_ELEMENTS: Record<string, ReactElement> = Object.fromEntries(Object.entries(KEPT_VIEWS).map(([path, View]) => [path, <View key={path} />]))

const ViewSlot = memo(function ViewSlot({ path, shown }: { path: string; shown: boolean }) {
  return (
    <ViewActiveContext.Provider value={shown}>
      <div className="flex-1 overflow-hidden flex flex-col relative" style={shown ? undefined : HIDDEN_STYLE} inert={!shown} aria-hidden={!shown || undefined}>
        {VIEW_ELEMENTS[path]}
      </div>
    </ViewActiveContext.Provider>
  )
})

/** The route component of a kept view: the root draws the view itself (see KEPT_VIEWS). */
export const KeptView = () => null

function KeptViews() {
  const { pathname, search } = useRouterState({ select: (s) => ({ pathname: s.location.pathname, search: s.location.search }), structuralSharing: true })
  // The sidebar highlights the picked view at once; the view itself is drawn right after, in a render that lets the browser
  // paint in between. A view opened for the first time shows its outline (ViewSkeleton) until it is there.
  const drawn = useDeferredValue(pathname)
  const [visited, setVisited] = useState<readonly string[]>(() => [pathname])
  if (KEPT_VIEWS[drawn] && !visited.includes(drawn)) setVisited([...visited, drawn])
  useEffect(() => {
    rememberViewSearch(pathname, search as Record<string, unknown>)
  }, [pathname, search])
  return (
    <>
      {visited.map((path) => {
        const shown = path === drawn
        const body = <ViewSlot path={path} shown={shown} />
        return HIDDEN_BY_STYLE.has(path) ? (
          <Fragment key={path}>{body}</Fragment>
        ) : (
          <Activity key={path} mode={shown ? 'visible' : 'hidden'}>
            {body}
          </Activity>
        )
      })}
      {KEPT_VIEWS[pathname] && !visited.includes(pathname) && <ViewSkeleton />}
    </>
  )
}

export function RootComponent() {
  const mode = useThemeStore(state => state.mode)
  const accentColor = useThemeStore(state => state.accentColor)

  // The scripts' graph nodes, conditions and resource tables reach the palette, the condition menu and the Database from the start.
  useEffect(() => {
    void loadScriptProject()
  }, [])

  useEffect(() => {
    if (mode === 'dark') {
      document.documentElement.classList.add('dark')
    } else {
      document.documentElement.classList.remove('dark')
    }
  }, [mode])

  useEffect(() => {
    const root = document.documentElement
    if (accentColor === 'red') {
      root.style.setProperty('--primary', '0 84.2% 60.2%')
      root.style.setProperty('--primary-foreground', '0 100% 97%')
    } else if (accentColor === 'green') {
      root.style.setProperty('--primary', '142 71% 45%')
      root.style.setProperty('--primary-foreground', '142 100% 97%')
    } else if (accentColor === 'orange') {
      root.style.setProperty('--primary', '24.6 95% 53.1%')
      root.style.setProperty('--primary-foreground', '24.6 100% 97%')
    } else {
      root.style.setProperty('--primary', '250 65% 60%')
      root.style.setProperty('--primary-foreground', '250 100% 96%')
    }
  }, [accentColor])

  return (
    <SidebarProvider defaultOpen={false}>
      <div className="flex h-screen w-full bg-background text-foreground font-sans">
        <AppSidebar />
        <ViewShortcuts />
        <ProjectUndo />
        <main className="flex-1 flex flex-col relative overflow-hidden">
          <KeptViews />
          <Outlet />
          <NoticeBar />
        </main>
      </div>
    </SidebarProvider>
  )
}

export const rootRoute = createRootRoute({ component: RootComponent })
