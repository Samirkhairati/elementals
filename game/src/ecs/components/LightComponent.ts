import type { LightProps } from "@shared/engine/types.ts";

/** The sun of the map or a lamp (the Light component): `lighting/MapLighting` draws what it does. */
export class LightComponent {
  public readonly props: Readonly<LightProps>;

  constructor(props: LightProps) {
    this.props = props;
  }
}
