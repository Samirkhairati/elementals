// Where each main view was left: the views stay mounted while you switch (routes/__root.tsx keeps them alive with
// React's <Activity>), and their URL search (the Database's table and record, say) is remembered here so the sidebar
// and the view shortcuts bring you back to the same place instead of the view's front page.

const lastSearch = new Map<string, Record<string, unknown>>()

/** Records the search the view at `pathname` is showing. */
export function rememberViewSearch(pathname: string, search: Record<string, unknown>): void {
  lastSearch.set(pathname, search)
}

/** The search the view at `pathname` was last shown with (none yet: empty). */
export function viewSearch(pathname: string): Record<string, unknown> {
  return lastSearch.get(pathname) ?? {}
}
