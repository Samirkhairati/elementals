import type { ShadowBodyProps } from "@shared/engine/types.ts";

/** The invisible block this entity stands for when the sun shines (the Shadow Body component): `lighting/SunShadows` draws its shadow. */
export class ShadowBodyComponent {
  public readonly props: Readonly<ShadowBodyProps>;

  constructor(props: ShadowBodyProps) {
    this.props = props;
  }
}
