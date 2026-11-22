import { createRouter, createRoute, createHashHistory, redirect } from '@tanstack/react-router'
import { rootRoute } from '@/routes/__root'
import { IndexPage } from '@/routes/index'
import { EditorPage } from '@/routes/editor'
import { DatabasePage } from '@/components/editor/database/DatabasePage'
import { SettingsPage } from '@/routes/settings'
import { GameSettingsPage } from '@/routes/game-settings'
import { PluginsPage } from '@/routes/plugins'

const indexRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/',
  component: IndexPage,
})

const editorRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/editor',
  component: EditorPage,
})

const databaseRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/database',
  component: DatabasePage,
  validateSearch: (s: Record<string, unknown>) => ({
    table: typeof s.table === 'string' ? s.table : undefined,
    id: typeof s.id === 'string' ? s.id : undefined,
    tab: typeof s.tab === 'string' ? s.tab : undefined,
  }),
})

// The old Asset Manager lives on as the Database page.
const assetsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/assets',
  beforeLoad: () => {
    throw redirect({ to: '/database', search: {} as never })
  },
})

const settingsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/settings',
  component: SettingsPage,
})

const gameSettingsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/game-settings',
  component: GameSettingsPage,
})

const pluginsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/plugins',
  component: PluginsPage,
})

const routeTree = rootRoute.addChildren([indexRoute, editorRoute, databaseRoute, gameSettingsRoute, pluginsRoute, assetsRoute, settingsRoute])
const hashHistory = createHashHistory()

export const router = createRouter({
  routeTree,
  history: hashHistory,
})

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router
  }
}
