import type { SoundProps, SoundZoneProps } from "@shared/engine/types.ts";

/** A sound that comes from the entity (the Sound component): `audio/WorldSounds` plays it. */
export class SoundComponent {
  public readonly props: Readonly<SoundProps>;
  /** Whether it plays now (Node Sound, `game.audio.node`). */
  public playing: boolean;
  /** Counts its starts: one that plays once does so for each. */
  public starts = 0;

  constructor(props: SoundProps) {
    this.props = props;
    this.playing = props.playing;
  }
}

/** How it sounds while the player is in the entity's Areas (the Sound Zone component). */
export class SoundZoneComponent {
  public readonly props: Readonly<SoundZoneProps>;

  constructor(props: SoundZoneProps) {
    this.props = props;
  }
}
