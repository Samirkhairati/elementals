/** Opens a record of a Database table, the table itself without one (hash routing: works from anywhere, no router hook needed). */
export function openDatabaseRecord(table: string, id: string): void {
  // the router reads a value that looks like a number as one: such an id goes in quotes
  const value = /^[a-z]/i.test(id) && !/^(true|false|null)$/.test(id) ? id : JSON.stringify(id)
  window.location.hash = `#/database?table=${encodeURIComponent(table)}${id ? `&id=${encodeURIComponent(value)}` : ''}`
}
