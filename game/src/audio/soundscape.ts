// Which music, ambience and echo there is now (docs/audio.md "Music and ambience"). What an event or a script asked for goes
// first, then the Sound Zone the player is in, then the map as the time profile has it. A map that says nothing about its
// music keeps what plays.

import { soundscapeIn, type EchoKind, type MapAudio } from "@shared/audio.ts";
import type { SoundZoneProps } from "@shared/engine/types.ts";

export interface SoundscapeNow {
  music: string;
  ambience: string;
  echo: EchoKind;
  echoAmount: number;
  muffle: number;
}

export class Soundscape {
  private map: MapAudio | undefined;
  private askedMusic: string | undefined;
  private askedAmbience: string | undefined;
  /** The music without the zones: what a map without music of its own goes on with. */
  private carried = "";

  /** The next map: what the last one's events asked for is over, but its music plays on unless this map has its own. */
  enterMap(audio: MapAudio | undefined): void {
    this.map = audio;
    this.askedMusic = undefined;
    this.askedAmbience = undefined;
  }

  /** '' = silence, undefined = the map's again. */
  askMusic(track: string | undefined): void {
    this.askedMusic = track;
  }

  askAmbience(sound: string | undefined): void {
    this.askedAmbience = sound;
  }

  /** `zones`: the ones the player is in; the last says what the others leave open. */
  now(profile: string | null, zones: readonly Readonly<SoundZoneProps>[]): SoundscapeNow {
    const map = soundscapeIn(this.map, profile);
    this.carried = this.askedMusic ?? map.music ?? this.carried;
    const zone = zones[zones.length - 1];
    const own = (key: "music" | "ambience") => zones.findLast((z) => z[key] !== "")?.[key];
    return {
      music: this.askedMusic ?? own("music") ?? this.carried,
      ambience: this.askedAmbience ?? own("ambience") ?? map.ambience ?? "",
      echo: zone ? zone.echo : (this.map?.echo ?? "none"),
      echoAmount: zone ? zone.echoAmount : (this.map?.echoAmount ?? 0),
      muffle: zones.reduce((most, z) => Math.max(most, z.muffle), 0),
    };
  }
}
