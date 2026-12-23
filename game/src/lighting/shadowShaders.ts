// The shaders of the shadow pass (docs/lighting.md). Heights are kept in two bytes (red x 8 + green / 32 pixels), blue marks a
// front wall. Every pass draws with y growing downward in its texture, so a texel's row is a map row.

export const HEIGHT_MAX = 2047;

const HEADER = "precision highp float;\n";

export const BODY_VERT = `${HEADER}
attribute vec4 aBody;
uniform vec4 uRegion;
varying vec2 vBody;
void main () {
  vBody = aBody.zw;
  gl_Position = vec4((aBody.xy - uRegion.xy) / uRegion.zw * 2.0 - 1.0, 0.0, 1.0);
}
`;

export const BODY_FRAG = `${HEADER}
varying vec2 vBody;
void main () {
  float q = floor(clamp(vBody.x, 0.0, ${HEIGHT_MAX}.0) * 32.0 + 0.5);
  gl_FragColor = vec4(floor(q / 256.0) / 255.0, mod(q, 256.0) / 255.0, vBody.y, 1.0);
}
`;

/** Samples along the way to the sun at most. */
export const MARCH_STEPS = 160;

export const QUAD_VERT = `${HEADER}
attribute vec4 aBody;
void main () {
  gl_Position = vec4(aBody.xy, 0.0, 1.0);
}
`;

export const SHADE_FRAG = `${HEADER}
uniform sampler2D uFaces;
uniform sampler2D uGround;
// map pixels: x, y of the region, and the map pixels per texel
uniform vec3 uShade;
uniform vec4 uGroundRegion;
uniform vec2 uFacesSize;
// the part of the ground texture in use
uniform vec2 uGroundUsed;
uniform vec2 uSun;
uniform float uTop;
uniform float uBias;
uniform float uStep;
float heightOf (vec4 c) { return floor(c.r * 255.0 + 0.5) * 8.0 + floor(c.g * 255.0 + 0.5) / 32.0; }
void main () {
  vec4 face = texture2D(uFaces, gl_FragCoord.xy / uFacesSize);
  float z = heightOf(face);
  // The ground under what this pixel shows: a point z above it is drawn z further up. A wall stands just before its body.
  vec2 at = uShade.xy + gl_FragCoord.xy * uShade.z + vec2(0.0, z + face.b * 0.5);
  float dark = 0.0;
  for (int i = 0; i < ${MARCH_STEPS}; i++) {
    float up = (float(i) + 0.5) * uStep;
    if (z + up > uTop) break;
    vec2 g = (at - uSun * up - uGroundRegion.xy) / uGroundRegion.zw;
    if (g.x >= 0.0 && g.y >= 0.0 && g.x < 1.0 && g.y < 1.0 && heightOf(texture2D(uGround, g * uGroundUsed)) > z + up + uBias) {
      dark = 1.0;
      break;
    }
  }
  gl_FragColor = vec4(dark);
}
`;

export const DRAW_VERT = `${HEADER}
attribute vec4 aBody;
varying vec2 vUv;
void main () {
  vUv = aBody.zw;
  gl_Position = vec4(aBody.xy, 0.0, 1.0);
}
`;

export const DRAW_FRAG = `${HEADER}
uniform sampler2D uShadeMap;
uniform vec4 uColor;
varying vec2 vUv;
void main () {
  gl_FragColor = uColor * texture2D(uShadeMap, vUv).a;
}
`;
