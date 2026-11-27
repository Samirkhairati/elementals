export interface AIFollowInit {
  target?: string;
  distance?: number;
  speed?: number;
}

/** Walks after the player ('' target) or a node (its editor id or name), keeping `distance` tiles between them. */
export class AIFollowComponent {
  public target: string;
  public distance: number;
  public speed: number;
  /** ms left before it looks for a way again after it found none. */
  public timer = 0;

  constructor(init?: AIFollowInit) {
    this.target = init?.target ?? "";
    this.distance = Math.max(1, Math.round(init?.distance ?? 1));
    this.speed = init?.speed ?? 60;
  }
}
