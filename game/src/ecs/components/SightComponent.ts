import type { SightProps } from "@shared/engine/index.ts";
import type { Entity } from "../Entity";

/**
 * What an entity sees (normalised props, see `shared/engine/sight.ts`). The TriggerSystem looks each frame and sends
 * `spotted` / `lost` per target (Other = that target); `seen` is who was in view at the last look.
 */
export class SightComponent {
  public readonly seen = new Set<Entity>();

  public props: SightProps;

  constructor(props: SightProps) {
    this.props = props;
  }

  /** Whether it saw anyone at the last look. */
  public get seeing(): boolean {
    return this.seen.size > 0;
  }
}
