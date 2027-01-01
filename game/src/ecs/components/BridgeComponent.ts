import type { BridgeProps, ClimbWallProps } from "@shared/engine/types.ts";
import type { Entity } from "../Entity";

/** A bridge walked over and under (docs/engine-design.md "Bridges"); ecs/bridges.ts reads it. */
export class BridgeComponent {
  public readonly props: Readonly<BridgeProps>;
  /** The depth of the lowest thing drawn of the deck (the Game scene sets it when the map's layers are made). */
  public deckDepth: number | null = null;

  constructor(props: BridgeProps) {
    this.props = props;
  }
}

/** Which bridge a character is on (null = the ground, also under one). Kept by the BridgeSystem, never set by hand. */
export class LevelComponent {
  public bridge: Entity | null;
  /** Where it stood when that was last looked at. */
  public lastX: number;
  public lastY: number;

  constructor(bridge: Entity | null, x: number, y: number) {
    this.bridge = bridge;
    this.lastX = x;
    this.lastY = y;
  }
}

/** A wall climbed in one go (docs/engine-design.md "Climbable walls"); the MovementSystem climbs it. */
export class ClimbWallComponent {
  public readonly props: Readonly<ClimbWallProps>;

  constructor(props: ClimbWallProps) {
    this.props = props;
  }
}
