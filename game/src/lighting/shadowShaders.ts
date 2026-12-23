// The shaders of the shadow pass (docs/lighting.md). Heights are kept in two bytes (red x 8 + green / 32 pixels), blue marks what a
// pixel belongs to: 1 = a front wall, 0.5 = an upright picture. Every pass draws with y growing downward in its texture, so a texel's row is a map row.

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

/** An upright picture: where it is drawn with its heights (`uCast` 0), or its shadow on the ground (`uCast` 1). */
export const PICTURE_VERT = `${HEADER}
attribute vec4 aBody;
uniform vec4 uRegion;
uniform vec2 uSun;
uniform float uFoot;
uniform float uCast;
varying vec2 vUv;
varying float vHeight;
void main () {
  vUv = aBody.zw;
  vHeight = uFoot - aBody.y;
  vec2 at = mix(aBody.xy, vec2(aBody.x, uFoot) + uSun * vHeight, uCast);
  gl_Position = vec4((at - uRegion.xy) / uRegion.zw * 2.0 - 1.0, 0.0, 1.0);
}
`;

export const PICTURE_FRAG = `${HEADER}
uniform sampler2D uPicture;
uniform float uCast;
// the height that is 1 in the shadow's texture
uniform float uTallest;
varying vec2 vUv;
varying float vHeight;
void main () {
  // the soft spot painted under a thing's foot is not part of it
  if (texture2D(uPicture, vUv).a < 0.75 || (uCast > 0.5 && vHeight < 0.0)) discard;
  float h = max(vHeight, 0.0);
  if (uCast > 0.5) gl_FragColor = vec4(h / uTallest, 0.0, 0.0, 1.0);
  else {
    float q = floor(min(h, ${HEIGHT_MAX}.0) * 32.0 + 0.5);
    gl_FragColor = vec4(floor(q / 256.0) / 255.0, mod(q, 256.0) / 255.0, 0.5, 1.0);
  }
}
`;

/** Samples around a pixel's place for the soft edge of an outline's shadow. */
export const SOFT_TAPS = 28;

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
// the pictures' shadows on the ground, as the height of what throws them
uniform sampler2D uCasts;
uniform vec4 uCastRegion;
uniform vec2 uCastUsed;
uniform float uTallest;
uniform float uSoftness;
float castAt (vec2 ground) {
  vec2 g = (ground - uCastRegion.xy) / uCastRegion.zw;
  if (g.x < 0.0 || g.y < 0.0 || g.x >= 1.0 || g.y >= 1.0) return 0.0;
  return texture2D(uCasts, g * uCastUsed).r * uTallest;
}
// How far point i of a disc lies from its middle: a sunflower spiral, even everywhere.
vec2 spiral (float i) {
  float a = i * 2.39996323;
  return vec2(cos(a), sin(a)) * sqrt((i + 0.5) / ${SOFT_TAPS}.0);
}
float softShadow (vec2 foot, float z, float upright) {
  vec2 q = foot + uSun * z;
  // What is thrown from higher up is softer: look for it first.
  float reach = 2.0 + 7.0 * uSoftness;
  float sum = 0.0;
  float found = 0.0;
  // a picture does not shade itself: its own plane, seen from a place next to this one, is as much higher as the sun is low
  float slope = abs(uSun.y) > 0.05 ? 1.0 / uSun.y : 0.0;
  for (int i = 0; i < ${SOFT_TAPS}; i += 2) {
    vec2 d = spiral(float(i)) * reach;
    float h = castAt(q + d);
    if (h > z + max(0.0, upright * d.y * slope) + 2.0) { sum += h - z; found += 1.0; }
  }
  if (found < 0.5) return 0.0;
  float radius = clamp(sum / found * 0.055 * uSoftness, 0.6, reach);
  float dark = 0.0;
  for (int i = 0; i < ${SOFT_TAPS}; i++) {
    vec2 d = spiral(float(i)) * radius;
    dark += step(z + max(0.0, upright * d.y * slope) + 2.0, castAt(q + d));
  }
  return dark / ${SOFT_TAPS}.0;
}
float heightOf (vec4 c) { return floor(c.r * 255.0 + 0.5) * 8.0 + floor(c.g * 255.0 + 0.5) / 32.0; }
void main () {
  vec4 face = texture2D(uFaces, gl_FragCoord.xy / uFacesSize);
  float z = heightOf(face);
  // The ground under what this pixel shows: a point z above it is drawn z further up. A wall stands just before its body.
  float wall = step(0.75, face.b);
  float upright = step(0.25, face.b) - wall;
  vec2 at = uShade.xy + gl_FragCoord.xy * uShade.z + vec2(0.0, z + wall * 0.5);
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
  if (dark < 0.5 && uTallest > 0.0) dark = softShadow(at, z, upright);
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
