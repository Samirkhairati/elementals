/** A dashed square (the map's edge) with a small eye in its corner: show only what is inside the map. */
export function ClipToMapIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="3" y="3" width="15" height="15" strokeDasharray="3 3" />
      <path d="M11 17.5s2.2-3.5 6-3.5 6 3.5 6 3.5-2.2 3.5-6 3.5-6-3.5-6-3.5z" fill="var(--background, #111)" />
      <circle cx="17" cy="17.5" r="1.3" />
    </svg>
  )
}
