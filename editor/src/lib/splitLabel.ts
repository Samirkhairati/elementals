/** "Shaft width (map px)" -> the short label, and what stands in the brackets at its end (for an info icon). */
export function splitLabel(label: string): { label: string; note?: string } {
  const m = /^(.*\S)\s*\(([^()]+)\)$/.exec(label.trim())
  return m ? { label: m[1], note: m[2] } : { label }
}
