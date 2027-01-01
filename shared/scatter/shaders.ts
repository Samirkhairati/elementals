// The shaders of the plants (docs/scatter.md "How it is drawn"), the same in the game and the editor. The vertex shader finds how
// far a plant's top goes to the side (the wind, motion.ts `windShift`, and who walks through) and makes its box that much wider; the
// fragment shader moves the picture by its share, more the higher up: row by row in whole pixels of the picture, or smoothly, the edges
// of its pixels blended into each other over one pixel of the screen (anti-aliased).

import { PUSHES_MAX } from './motion.ts'

export const PLANT_VERT = `
precision highp float;
attribute vec2 aFoot;
/** Its size; a flipped one has a width below 0. */
attribute vec2 aSize;
/** Its part of the texture: x, y, width, height in texels. */
attribute vec4 aRect;
/** The corner (0 or 1, 0 or 1 = the top), its own number, the part that stands still. */
attribute vec4 aPlant;
/** Map pixels to clip space: x = dot(uX, (x, y, 1)). */
uniform vec3 uX;
uniform vec3 uY;
/** Where the swing is, how far it goes, swings later per pixel right and down. */
uniform vec4 uWind;
uniform float uOwn;
/** x, y, amount. */
uniform vec3 uPush[${PUSHES_MAX}];
uniform int uPushes;
/** How far they bend, how far around the feet. */
uniform vec2 uBend;
varying vec2 vAt;
varying vec3 vPlant;
varying vec4 vRect;
varying vec2 vStill;

void main() {
  vec2 size = vec2(abs(aSize.x), aSize.y);
  float swing = uWind.y * sin(6.2831853 * (uWind.x - aFoot.x * uWind.z - aFoot.y * uWind.w - aPlant.z * uOwn));
  float push = 0.0;
  float down = 0.0;
  for (int i = 0; i < ${PUSHES_MAX}; i++) {
    if (i >= uPushes) break;
    vec2 away = aFoot - uPush[i].xy;
    // A step reaches less far up and down the screen than to the sides: the ground is seen from above.
    float near = clamp(1.0 - length(vec2(away.x, away.y * 1.4)) / uBend.y, 0.0, 1.0);
    near = near * near * (3.0 - 2.0 * near);
    // To the side it already stands on; right under the feet its own number decides.
    float side = clamp(away.x / 4.0 + (aPlant.z - 0.5), -1.0, 1.0);
    push += side * near * uPush[i].z;
    down = max(down, near * uPush[i].z);
  }
  float shift = size.y * (swing * (1.0 - 0.7 * down) + uBend.x * clamp(push, -1.0, 1.0));
  float high = 1.0 - 0.3 * uBend.x * down;
  float room = abs(shift) + 1.0;
  vec2 at = vec2(mix(-room, size.x + room, aPlant.x), aPlant.y * size.y);
  vec3 place = vec3(aFoot.x - 0.5 * size.x + at.x, aFoot.y - at.y * high, 1.0);
  gl_Position = vec4(dot(uX, place), dot(uY, place), 0.0, 1.0);
  vAt = at;
  vPlant = vec3(size, shift);
  vRect = aRect;
  vStill = vec2(aPlant.w, aSize.x < 0.0 ? 1.0 : 0.0);
}
`

export const PLANT_FRAG = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
uniform sampler2D uPicture;
uniform vec2 uPictureSize;
uniform float uAlpha;
/** 1 = by whole pixels of the picture, 0 = smoothly (the texture is read with linear filtering then). */
uniform float uPixels;
/** Screen pixels per map pixel. */
uniform float uScale;
varying vec2 vAt;
varying vec3 vPlant;
varying vec4 vRect;
varying vec2 vStill;

/** The picture at p (its own pixels, from its upper left): flat inside a pixel, blended across its edge. The part is clear all around. */
vec4 soft(vec2 p, float sharp) {
  vec2 edge = floor(p + 0.5);
  vec2 at = edge + clamp((p - edge) * sharp, -0.5, 0.5);
  return texture2D(uPicture, (vRect.xy + clamp(at, vec2(-0.5), vRect.zw + 0.5)) / uPictureSize);
}

void smoothly() {
  float up = vAt.y / vPlant.y;
  float part = clamp((up - vStill.x) / (1.0 - vStill.x), 0.0, 1.0);
  float x = (vAt.x - vPlant.z * part * part) / vPlant.x;
  vec2 p = vec2(mix(x, 1.0 - x, vStill.y), 1.0 - up) * vRect.zw;
  // Screen pixels per pixel of the picture.
  float sharp = uScale * vPlant.x / vRect.z;
  vec4 c;
  if (sharp < 1.0) {
    // Drawn smaller than it is: several of its pixels fall on one of the screen.
    float d = 0.25 / sharp;
    c = 0.25 * (soft(p + vec2(-d, -d), 1.0) + soft(p + vec2(d, -d), 1.0) + soft(p + vec2(-d, d), 1.0) + soft(p + vec2(d, d), 1.0));
  } else c = soft(p, sharp);
  if (c.a < 0.004) discard;
  gl_FragColor = c * uAlpha;
}

void main() {
  if (uPixels < 0.5) {
    smoothly();
    return;
  }
  float row = clamp(floor(vAt.y / vPlant.y * vRect.w), 0.0, vRect.w - 1.0);
  float up = (row + 0.5) / vRect.w;
  float part = clamp((up - vStill.x) / (1.0 - vStill.x), 0.0, 1.0);
  float shift = vPlant.z * part * part;
  float pixel = vPlant.x / vRect.z;
  shift = floor(shift / pixel + 0.5) * pixel;
  float col = floor((vAt.x - shift) / pixel);
  if (col < 0.0 || col >= vRect.z) discard;
  col = mix(col, vRect.z - 1.0 - col, vStill.y);
  vec4 c = texture2D(uPicture, (vRect.xy + vec2(col, vRect.w - 1.0 - row) + 0.5) / uPictureSize);
  if (c.a < 0.004) discard;
  gl_FragColor = c * uAlpha;
}
`
