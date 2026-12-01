// Names in a list that must not read the same twice (pickers, menus). Pure.

/** Items whose name repeats get " #2", " #3"... (the first keeps its name), so a list never shows two the same. */
export function numberRepeats<T>(items: readonly T[], nameOf: (item: T) => string, rename: (item: T, name: string) => T): T[] {
  const total = new Map<string, number>()
  for (const item of items) total.set(nameOf(item), (total.get(nameOf(item)) ?? 0) + 1)
  const seen = new Map<string, number>()
  return items.map((item) => {
    const name = nameOf(item)
    if ((total.get(name) ?? 0) < 2) return item
    const n = (seen.get(name) ?? 0) + 1
    seen.set(name, n)
    return n === 1 ? item : rename(item, `${name} #${n}`)
  })
}
