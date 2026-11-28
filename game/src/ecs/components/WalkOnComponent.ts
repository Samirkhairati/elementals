/**
 * Terrain kinds this entity may walk on although the map's collision blocks them (a surfing player on water, a ghost on
 * walls of a kind); set by scripts through `NodeRef.walkOn`. The SpatialSystem reads it.
 */
export class WalkOnComponent {
  public readonly kinds: ReadonlySet<string>;

  constructor(kinds: Iterable<string>) {
    this.kinds = new Set(kinds);
  }
}
