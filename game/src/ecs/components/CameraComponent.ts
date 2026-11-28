import type { CameraProps } from "@shared/engine/types.ts";

/**
 * A camera on this entity (the Camera component): the Game scene's CameraController follows the first entity whose camera
 * is `current` (else the player). `current` changes at run time (Camera Follow, `game.camera.follow`); the rest is as authored.
 */
export class CameraComponent {
  public current: boolean;
  public readonly props: Readonly<CameraProps>;

  constructor(props: CameraProps) {
    this.props = props;
    this.current = props.current;
  }
}
