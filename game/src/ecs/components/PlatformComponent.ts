import type { Entity } from "../Entity";

/**
 * A moving platform (the Platform movement node): it steps tile by tile like a character but through anything, and
 * carries the bodies standing on its Area (its riders) while it moves. With `opensTiles` the tiles of its Area can be
 * walked on while it stands still (a bridge over water, an elevator floor). PlatformSystem keeps the riders on it.
 */
export class PlatformComponent {
  public opensTiles: boolean;
  /**
   * Who it carries, each with where it stands on it (from the platform's anchor), while it moves. `tx`/`ty` is where it
   * settles: the middle of the tile it stands on (a rider that walks freely slides there; one on the grid is there).
   */
  public readonly riders = new Map<Entity, { dx: number; dy: number; tx: number; ty: number }>();

  constructor(opensTiles = true) {
    this.opensTiles = opensTiles;
  }
}

/** Marks a body a platform carries: it cannot walk until the platform stops. */
export class CarriedComponent {
  public readonly by: Entity;

  constructor(by: Entity) {
    this.by = by;
  }
}
