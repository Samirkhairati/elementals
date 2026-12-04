import { createRouter, createRoute, createHashHistory, redirect } from '@tanstack/react-router'
import { KeptView, rootRoute } from '@/routes/__root'

// The main views are drawn by the root, which keeps them alive while you switch (routes/__root.tsx KEPT_VIEWS).
const indexRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/',
  component: KeptView,
})

const editorRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/editor',
  component: KeptView,
})

// The Map Groups view (components/editor/mapGroups): `group` = the group shown.
const mapGroupsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/map-groups',
  component: KeptView,
  validateSearch: (s: Record<string, unknown>) => ({ group: typeof s.group === 'string' ? s.group : undefined }),
})

const databaseRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/database',
  component: KeptView,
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
  component: KeptView,
})

const gameSettingsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/game-settings',
  component: KeptView,
})

const pluginsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/plugins',
  component: KeptView,
})

const scriptsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/scripts',
  component: KeptView,
  validateSearch: (s: Record<string, unknown>) => {
    const line = typeof s.line === 'number' ? s.line : typeof s.line === 'string' ? Number(s.line) : NaN
    return { id: typeof s.id === 'string' ? s.id : undefined, line: Number.isInteger(line) && line > 0 ? line : undefined }
  },
})

const routeTree = rootRoute.addChildren([indexRoute, editorRoute, mapGroupsRoute, databaseRoute, gameSettingsRoute, pluginsRoute, scriptsRoute, assetsRoute, settingsRoute])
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
