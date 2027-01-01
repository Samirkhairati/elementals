// The shaders of the light renderer (docs/lighting.md "How it is drawn"). Every pass draws with y growing downward in its texture,
// so a texel's row is a map row. Two kinds of maps carry it all:
//   faces   what each map pixel shows: its height above its own ground in two bytes (red x 8 + green / 32 px), blue = what it belongs
//           to (1 = a front wall, 0.5 = an upright picture, 0 = ground or a roof);
//   casts   for one light, on the ground: how high the highest thing on the light ray that lands there is (red, 1 = `uTallest`). A
//           point is in shadow when something higher than itself is on its ray, wherever that is.

import { CUT_MAX } from '../engine/shadowBody.ts';
import { BRIDGE_RISE } from './bridgeShadow.ts';

/** The highest a face map holds. */
export const HEIGHT_MAX = 2047;

const HEADER = 'precision highp float;\n';

/** Samples around a pixel's place for a soft edge. */
export const SOFT_TAPS = 28;
export const LAMP_TAPS = 20;
/** Samples of the air above a pixel. */
export const AIR_STEPS = 20;
/** The air of the god rays is a third as thick this part of their height further up. */
export const AIR_THINS = 0.3;
/**
 * What stands in the way of a ray is not as thin as its picture: it holds back the light before it too, as far (map pixels of height) as
 * it is tall, at least and at most this much, and this much in front of a thing itself.
 */
export const HOLD_MIN = 14;
export const HOLD_MAX = 120;
export const HOLD_OWN = 90;
/** Samples of the way a ray has come from. */
export const HOLD_STEPS = 16;
/** How far up (map pixels) things with their back to a lamp get what the ground throws back. */
export const BOUNCE = 48;
/**
 * God rays are by far the heaviest pass and soft: they are worked out for one texel in so many across (not down as well, their edges get
 * lumpy), and SMOOTH_FRAG fills in the others from those of the same thing, so outlines stay as sharp as they are drawn.
 */
export const BEAM_SHRINK = 2;
/** Samples of the bloom to each side. */
export const BLOOM_TAPS = 9;

/**
 * Corner -> where the light through it lands: `uSun` along a direction, or away from a lamp (`uLamp` x, y, reach; w = 1: by the lamp's
 * height, 2: by the distance from it alone).
 */
const LAND = `
uniform vec4 uRegion;
uniform vec2 uSun;
uniform vec4 uLamp;
vec4 land (vec2 ground, float h) {
  float w = 1.0;
  vec2 at = ground + uSun * h;
  if (uLamp.w > 1.5) at = ground + (ground - uLamp.xy) * h / uLamp.z;
  else if (uLamp.w > 0.5) {
    // the shadow of a point is height / lamp height nearer to the edge of the world: a perspective, so w does the division
    w = 1.0 - h / uLamp.z;
    at = uLamp.xy * w + (ground - uLamp.xy);
  }
  return vec4((at - uRegion.xy * w) / uRegion.zw * 2.0 - w, 0.0, w);
}
`;

/** What the bridges leave of a thing (`ShadowCut`), by the map place of the texel: `uCut` 0 = all of it, `uTexel` = map pixels per texel. */
const CUT = `
uniform vec4 uRegion;
uniform float uTexel;
uniform float uCut;
uniform vec4 uOut[${CUT_MAX}];
uniform vec4 uIn;
bool cutAway () {
  if (uCut < 0.5) return false;
  vec2 at = uRegion.xy + gl_FragCoord.xy * uTexel;
  if (at.x < uIn.x || at.y < uIn.y || at.x > uIn.z || at.y > uIn.w) return true;
  for (int i = 0; i < ${CUT_MAX}; i++) {
    vec4 b = uOut[i];
    if (at.x > b.x && at.y > b.y && at.x < b.z && at.y < b.w) return true;
  }
  return false;
}
`;

/** Bodies: their faces as drawn (aBody = x, y, height, kind). */
export const BODY_VERT = `${HEADER}
attribute vec4 aBody;
uniform vec4 uRegion;
varying vec2 vBody;
void main () {
  vBody = aBody.zw;
  gl_Position = vec4((aBody.xy - uRegion.xy) / uRegion.zw * 2.0 - 1.0, 0.0, 1.0);
}
`;

const ENCODE = `
vec2 encodeHeight (float h) {
  float q = floor(clamp(h, 0.0, ${HEIGHT_MAX}.0) * 32.0 + 0.5);
  return vec2(floor(q / 256.0) / 255.0, mod(q, 256.0) / 255.0);
}
`;

export const BODY_FRAG = `${HEADER}
varying vec2 vBody;
${ENCODE}
void main () {
  gl_FragColor = vec4(encodeHeight(vBody.x), vBody.y, 1.0);
}
`;

/** Bodies: the shadow of their solid outside (aBody = x, y on the ground, height). */
export const SOLID_VERT = `${HEADER}
attribute vec4 aBody;
${LAND}
varying float vHeight;
void main () {
  vHeight = aBody.z;
  gl_Position = land(aBody.xy, aBody.z);
}
`;

export const SOLID_FRAG = `${HEADER}
uniform float uTallest;
varying float vHeight;
${CUT}
void main () {
  if (cutAway()) discard;
  gl_FragColor = vec4(vHeight / uTallest, 0.0, 0.0, 1.0);
}
`;

/** An upright picture: where it is drawn with its heights (`uCast` 0), or its shadow on the ground (`uCast` 1). */
export const PICTURE_VERT = `${HEADER}
attribute vec4 aBody;
// its foot, its middle, and the way its width runs over the ground when it throws a shadow (pictureTurn)
attribute vec4 aStand;
${LAND}
uniform float uCast;
varying vec2 vUv;
varying float vHeight;
void main () {
  vUv = aBody.zw;
  vHeight = aStand.x - aBody.y;
  gl_Position = uCast > 0.5 ? land(aStand.yx + aStand.zw * (aBody.x - aStand.y), vHeight) : vec4((aBody.xy - uRegion.xy) / uRegion.zw * 2.0 - 1.0, 0.0, 1.0);
}
`;

export const PICTURE_FRAG = `${HEADER}
uniform sampler2D uPicture;
uniform float uCast;
uniform float uTallest;
varying vec2 vUv;
varying float vHeight;
${ENCODE}
${CUT}
void main () {
  if (cutAway()) discard;
  // the soft spot painted under a thing's foot is not part of it
  if (texture2D(uPicture, vUv).a < 0.75 || (uCast > 0.5 && vHeight < 0.0)) discard;
  float h = max(vHeight, 0.0);
  gl_FragColor = uCast > 0.5 ? vec4(h / uTallest, 0.0, 0.0, 1.0) : vec4(encodeHeight(h), 0.5, 1.0);
}
`;

export const QUAD_VERT = `${HEADER}
attribute vec4 aBody;
void main () {
  gl_Position = vec4(aBody.xy, 0.0, 1.0);
}
`;

/** What the pixel under way shows (`readFace`), and the lookup of a cast map. */
const FACE = `
uniform sampler2D uFaces;
uniform vec2 uFacesSize;
// map pixels: x, y of the region, and the map pixels per texel
uniform vec3 uShade;
uniform sampler2D uCasts;
uniform vec4 uCastRegion;
uniform vec2 uCastUsed;
uniform float uTallest;
uniform float uBias;
// the pixel on the map, the ground its thing stands on, its height, and 1 when it is part of something upright
vec2 px;
vec2 foot;
float z;
float upright;
float kind;
// how much higher than the pixel something must be to shade it: next to nothing on the ground, so a shadow begins at the foot
float bias;
float heightOf (vec4 c) { return floor(c.r * 255.0 + 0.5) * 8.0 + floor(c.g * 255.0 + 0.5) / 32.0; }
// the texel of the faces a pass works out
#ifndef HERE
#define HERE gl_FragCoord.xy
#endif
void readFace () {
  vec4 face = texture2D(uFaces, HERE / uFacesSize);
  z = heightOf(face);
  kind = face.b;
  upright = step(0.25, kind);
  px = uShade.xy + HERE * uShade.z;
  // a point z above the ground is drawn z further up
  foot = px + vec2(0.0, z);
  bias = upright < 0.5 && z < 0.5 ? min(uBias, 0.4 + uTallest / 255.0) : uBias;
}
float castAt (vec2 ground) {
  vec2 g = (ground - uCastRegion.xy) / uCastRegion.zw;
  // (multiplied away beside the map: these are the innermost lines of every loop, where a branch costs more than the lookup)
  vec2 inside = step(abs(g - 0.5), vec2(0.5));
  return texture2D(uCasts, g * uCastUsed).r * uTallest * inside.x * inside.y;
}
// How far point i of a disc lies from its middle: a sunflower spiral, even everywhere.
vec2 spiral (float i, float n) {
  float a = i * 2.39996323;
  return vec2(cos(a), sin(a)) * sqrt((i + 0.5) / n);
}
`;

/** Along a direction: the height the pixel's own upright thing has where the ground point q is lit. */
const OWN_SUN = `
uniform vec2 uSun;
float own (vec2 q) { return upright > 0.5 && abs(uSun.y) > 0.05 ? max(z, (q.y - foot.y) / uSun.y) : z; }
`;

/**
 * What a texel belongs to, in one byte (0 = nothing): its kind, and the row it stands on (something upright) or its height (ground and
 * roofs), in steps of 3 map pixels. They repeat after 252, much further than texels that are compared lie apart.
 */
const THING = `
float thingOf (float kind, float at) { return (floor(kind * 2.0 + 0.5) * 84.0 + mod(floor(at / 3.0), 84.0) + 1.0) / 255.0; }
// 1 when two texels are of one thing
float sameThing (float a, float b) {
  float ka = floor((a * 255.0 - 0.5) / 84.0);
  float apart = abs(a - b) * 255.0;
  return step(abs(ka - floor((b * 255.0 - 0.5) / 84.0)), 0.5) * step(min(apart, 84.0 - apart), 2.5);
}
`;

const NOISE = `
float hash2 (vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise2 (vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash2(i), hash2(i + vec2(1.0, 0.0)), f.x), mix(hash2(i + vec2(0.0, 1.0)), hash2(i + 1.0), f.x), f.y);
}
`;

/** How much of the sun a cloud takes away from the light that lands at a ground point. */
const CLOUDS = `
// cover (0 = none), softness, size, how dark
uniform vec4 uClouds;
uniform vec2 uDrift;
uniform vec2 uOrigin;
float cloudAt (vec2 ground) {
  if (uClouds.x <= 0.0) return 0.0;
  vec2 c = (ground + uOrigin - uDrift) / uClouds.z * vec2(1.0, 1.35);
  float n = noise2(c) * 0.55 + noise2(c * 2.17 + uDrift / uClouds.z * 0.3 + 7.0) * 0.29 + noise2(c * 4.7 + 3.0) * 0.16;
  float at = mix(0.78, 0.24, uClouds.x);
  float soft = 0.015 + 0.17 * uClouds.y;
  return smoothstep(at - soft, at + soft, n);
}
`;

/** How near a pixel of something upright is to its edge toward the light (`toward` on the picture), 1 at the edge. */
const RIM = `
float rimAt (vec2 toward, float wide) {
  if (upright < 0.5) return 0.0;
  for (int i = 1; i <= 8; i++) {
    float n = float(i);
    if (n > wide + 0.5) break;
    vec4 next = texture2D(uFaces, (gl_FragCoord.xy + toward * n / uShade.z) / uFacesSize);
    // ground, or something further back, begins there
    if (next.b < 0.25 || px.y + toward.y * n + heightOf(next) < foot.y - 5.0) return 1.0 - (n - 1.0) / max(wide, 1.0);
  }
  return 0.0;
}
`;

/** The light map: red = in the sun's shadow, green = god rays, blue = height, alpha = lamp light. */
export const SHADE_FRAG = `${HEADER}
${FACE}
${OWN_SUN}
${NOISE}
${CLOUDS}
uniform float uSoftness;
uniform float uHeightMax;
uniform sampler2D uBeams;
uniform sampler2D uLamps;
// 1 when there are rays, lamps
uniform vec2 uHas;
float shadow () {
  if (uTallest <= 0.0) return 0.0;
  vec2 q = foot + uSun * z;
  if (uSoftness <= 0.0) return step(z + bias, castAt(q));
  // What is thrown from higher up is softer: look for it first.
  float reach = 2.0 + 7.0 * uSoftness;
  float sum = 0.0;
  float found = 0.0;
  for (int i = 1; i < ${SOFT_TAPS}; i += 3) {
    vec2 g = q + spiral(float(i), ${SOFT_TAPS}.0) * reach;
    float h = castAt(g);
    if (h > own(g) + bias) { sum += h - z; found += 1.0; }
  }
  if (found < 0.5) return 0.0;
  if (found > 8.5) return 1.0;
  float radius = clamp(sum / found * 0.055 * uSoftness, 0.6, reach);
  float dark = 0.0;
  for (int i = 0; i < ${SOFT_TAPS}; i++) {
    vec2 g = q + spiral(float(i), ${SOFT_TAPS}.0) * radius;
    dark += step(own(g) + bias, castAt(g));
  }
  return dark / ${SOFT_TAPS}.0;
}
void main () {
  readFace();
  vec2 uv = gl_FragCoord.xy / uFacesSize;
  float rays = uHas.x > 0.5 ? texture2D(uBeams, uv).r : 0.0;
  vec3 lamps = uHas.y > 0.5 ? texture2D(uLamps, uv).rgb * 2.0 : vec3(0.0);
  float dark = shadow();
  dark = 1.0 - (1.0 - dark) * (1.0 - cloudAt(foot + uSun * z) * uClouds.w);
  gl_FragColor = vec4(dark, rays, z / uHeightMax, min(1.0, dot(lamps, vec3(0.299, 0.587, 0.114))));
}
`;

/**
 * God rays: for every pixel the air between what it shows and the viewer. Red = the rays in it, green = the light on the thing itself,
 * blue = the glow around the rays, alpha = what the pixel belongs to (THING). The air is thickest near the ground, so the foot of a tree is veiled by the rays before it and its
 * top stands dark out of them; what stands in their way leaves a gap behind it, along the ray.
 */
export const BEAMS_FRAG = `${HEADER}
#define HERE (floor(gl_FragCoord.xy) * vec2(${BEAM_SHRINK}.0, 1.0) + 0.5)
${FACE}
${THING}
${NOISE}
${CLOUDS}
uniform vec2 uSun;
// how far the rays are moved over the map
uniform vec2 uShift;
uniform float uTime;
// the way from one ray to the next, thickness (times that), softness, height
uniform vec4 uRays;
uniform float uBreaks;
vec2 along;
// Of the four rays around a pixel, each in a component (an array in the loops below costs several times as much on many cards): how
// bright their shafts and the glow around them are, their length on the ground, where along it the pieces begin, how open the leaves are.
vec4 edges;
vec4 glows;
vec4 lengths;
vec4 starts;
vec4 opens;
// How much of the ray is held back at the height last asked for, how far that lasts, and that height.
float held;
float lasts;
float asked;
void ask (vec2 rise, float up) {
  float h = castAt(px + rise * up);
  held -= max(0.0, up - asked) / lasts;
  asked = up;
  float hit = smoothstep(0.0, 6.0, h - max(up, 0.0) - uBias);
  if (hit > held) { held = hit; lasts = clamp(h * 1.3, ${HOLD_MIN}.0, ${HOLD_MAX}.0); }
}
// Along the rays: where a shaft is and where the leaves hold it back.
vec4 shafts (float t) {
  vec4 at = abs(fract(t / lengths + starts) * 2.0 - 1.0);
  return 1.0 - smoothstep(opens - 0.3, opens + 0.1, at);
}
vec4 hash4 (vec4 n) { return fract(sin(n * 127.1 + 11.7) * 43758.5453); }
void main () {
  readFace();
  // Seen from above a ray's way is a line, and it keeps its place across it all the way up.
  vec2 rise = vec2(0.0, 1.0) + uSun;
  along = normalize(rise + vec2(0.0, 0.001));
  float s = dot(px + uOrigin - uShift, vec2(along.y, -along.x));
  // the two to each side of it: no ray reaches further
  vec4 c = floor(s / uRays.x + 0.5) + vec4(-2.0, -1.0, 0.0, 1.0);
  vec4 sway = 0.16 * sin(uTime * (0.13 + 0.2 * hash4(c + 2.2)) + 6.283 * hash4(c + 4.4));
  vec4 from = abs(s - (c + 0.5 + 0.5 * (hash4(c) - 0.5) + sway) * uRays.x);
  vec4 wide = 0.5 * uRays.x * uRays.y * (0.55 + 0.9 * hash4(c + 17.3));
  vec4 beat = 0.82 + 0.18 * sin(uTime * (0.3 + 0.5 * hash4(c + 5.1)) + 6.283 * hash4(c + 9.7));
  vec4 own = (0.45 + 0.55 * hash4(c + 31.9)) * beat;
  float soft = max(uRays.z, 0.03);
  edges = own * (1.0 - smoothstep(1.0 - soft, 1.0 + 0.6 * soft, from / wide));
  // a haze that reaches a little past the ray, whatever its width
  glows = max(vec4(0.0), 1.0 - from / (wide * 1.6 + 18.0));
  glows *= own * glows;
  lengths = 230.0 + 330.0 * hash4(c + 3.3);
  starts = hash4(c + 8.8) * 13.0;
  opens = mix(vec4(1.3), 0.12 + 0.3 * hash4(c + 1.7), uBreaks);
  float near = dot(edges + glows, vec4(1.0));
  float air = 0.0;
  float glow = 0.0;
  float pool = 0.0;
  float top = uRays.w;
  float t0 = dot(px + uOrigin - uShift, along);
  float climb = dot(rise, along);
  // each pixel of a square of 4 x 4 starts elsewhere in its first step; SMOOTH_FRAG makes one of them
  vec2 cell = mod(floor(gl_FragCoord.xy), 4.0);
  float jitter = (mod(cell.x * 4.0 + cell.y * 5.0, 16.0) + 0.5) / 16.0;
  // The ray comes from behind and above: what it meets on its way to this pixel holds it back. A thing itself does.
  held = upright;
  lasts = ${HOLD_OWN}.0;
  asked = z;
  if (near > 0.0 && upright < 0.5) {
    asked = z - ${HOLD_MAX}.0;
    for (int i = 0; i < ${HOLD_STEPS}; i++) ask(rise, z - ${HOLD_MAX}.0 * (1.0 - (float(i) + jitter) / ${HOLD_STEPS}.0));
  }
  float before = clamp(held - (z - asked) / lasts, 0.0, 1.0);
  if (near > 0.0 && z < top) {
    // the steps lie closer together where the air is thicker, each holds as much of it
    float thin = top * ${AIR_THINS};
    float here = exp(-z / thin);
    float above = exp(-top / thin);
    // clouds are wide and soft: looked up at both ends of the way
    float low = 1.0 - cloudAt(px + rise * z);
    float high = 1.0 - cloudAt(px + rise * mix(z, top, 0.8));
    float free = 0.0;
    float all = 0.0;
    for (int i = 0; i < ${AIR_STEPS}; i++) {
      float up = -thin * log(mix(here, above, (float(i) + jitter) / ${AIR_STEPS}.0));
      // they come out of nothing where they begin
      float seen = (1.0 - smoothstep(0.55, 1.0, up / top)) * mix(low, high, up / top);
      all += seen;
      ask(rise, up);
      seen *= 1.0 - smoothstep(0.0, 0.7, held);
      if (seen <= 0.0) continue;
      free += seen;
      vec4 open = seen * shafts(t0 + climb * up);
      air += dot(edges, open);
      glow += dot(glows, open);
    }
    // a gap is as dark as the eye expects it: darker than the part of the air that is cut off
    float cut = all > 0.0 ? mix(0.35, 1.0, free / all) : 1.0;
    float part = (here - above) / (1.0 - above) / ${AIR_STEPS}.0;
    air *= part * 1.15 * cut;
    glow *= part * 1.15 * cut;
  }
  vec2 q = foot + uSun * z;
  float lit = 1.0 - smoothstep(0.0, 3.0, castAt(q) - z - uBias);
  if (lit > 0.0 && near > 0.0) {
    pool = min(dot(edges, shafts(dot(q + uOrigin - uShift, along))), 1.0) * lit * (1.0 - cloudAt(q)) * (1.0 - (1.0 - upright) * 0.85 * smoothstep(0.0, 0.7, before));
  }
  gl_FragColor = vec4(min(1.0, air), pool, min(1.0, glow), thingOf(kind, upright > 0.5 ? foot.y : z));
}
`;

/** The rays for every texel and without the grain of their steps: those worked out around each, of the same thing only. */
export const SMOOTH_FRAG = `${HEADER}
uniform sampler2D uFrom;
uniform sampler2D uFaces;
uniform vec2 uFromSize;
uniform vec2 uFacesSize;
uniform vec3 uShade;
${THING}
void main () {
  vec4 face = texture2D(uFaces, gl_FragCoord.xy / uFacesSize);
  float z = floor(face.r * 255.0 + 0.5) * 8.0 + floor(face.g * 255.0 + 0.5) / 32.0;
  float own = thingOf(face.b, face.b > 0.25 ? uShade.y + gl_FragCoord.y * uShade.z + z : z);
  vec3 sum = vec3(0.0);
  vec3 any = vec3(0.0);
  float all = 0.0;
  float drawn = 0.0;
  // where this texel lies among those worked out
  vec2 at = (gl_FragCoord.xy - 0.5) / vec2(${BEAM_SHRINK}.0, 1.0);
  vec2 first = floor(at - 1.5);
  for (int y = 0; y < 5; y++) for (int x = 0; x < 5; x++) {
    vec2 cell = first + vec2(float(x), float(y));
    // (nothing is drawn past the part in use: alpha 0)
    vec4 c = texture2D(uFrom, (cell + 0.5) / uFromSize);
    float there = step(0.002, c.a);
    // the outer ones fade in and out, so there are no steps between texels; each of the 4 x 4 starts still counts the same
    vec2 near = clamp(2.5 - abs(cell - at), 0.0, 1.0);
    float w = near.x * near.y * there * sameThing(c.a, own);
    any += c.rgb;
    drawn += there;
    sum += c.rgb * w;
    all += w;
  }
  // a thing too thin to have one of its own
  gl_FragColor = vec4(all > 0.5 ? sum / all : any / max(drawn, 1.0), 1.0);
}
`;

/** Where a pixel lies in a lamp's light: `readLamp` fills `light` (0..1, without shadows) and `landing`. */
const LAMP = `
uniform vec4 uLamp;
uniform float uBulb;
uniform float uRadius;
// direction, cosine of half the opening, 1 = a cone
uniform vec4 uCone;
uniform float uSoftness;
vec2 way;
vec2 landing;
float far;
float light;
bool readLamp () {
  way = foot - uLamp.xy;
  float over = max(0.0, z - uBulb);
  far = sqrt(dot(way, way) + over * over) / uRadius;
  if (far >= 1.0) return false;
  light = 1.0 - far * far;
  light *= light;
  if (uCone.w > 0.5) light *= smoothstep(uCone.z - 0.06, uCone.z + 0.1 * (1.0 - uCone.z) + 0.02, dot(normalize(way + vec2(0.0001)), uCone.xy));
  landing = uLamp.w > 1.5 ? foot + way * z / uLamp.z : uLamp.xy + way * uLamp.z / (uLamp.z - min(z, uLamp.z * 0.94));
  return true;
}
// the height the pixel's own upright thing has where the ground point g is lit
float ownFromLamp (vec2 g) {
  float deep = foot.y - uLamp.y;
  if (upright < 0.5) return z;
  if (uLamp.w > 1.5) return abs(deep) < 1.0 ? z : max(z, (g.y - foot.y) * uLamp.z / deep);
  float beyond = g.y - uLamp.y;
  return abs(beyond) < 1.0 ? z : max(z, uLamp.z * (1.0 - deep / beyond));
}
float shaded () {
  if (uTallest <= 0.0) return 0.0;
  float radius = uSoftness * (1.0 + far * uRadius * 0.035);
  // a thing turns toward the lamp to throw its shadow (pictureTurn), so parts of it stand a little before its own pixels
  float more = upright > 0.5 ? min(40.0, 1.5 + 24.0 * abs(uBulb - z) / max(length(way), 1.0)) : bias < uBias ? 0.0 : 1.5;
  float dark = 0.0;
  for (int i = 0; i < ${LAMP_TAPS}; i++) {
    vec2 g = landing + spiral(float(i), ${LAMP_TAPS}.0) * radius;
    dark += step(ownFromLamp(g) + bias + more, castAt(g));
  }
  return dark / ${LAMP_TAPS}.0;
}
`;

/** One lamp's light on what each pixel shows, half as bright (2 = full); alpha = how much it leaves in the dark. Added to those before it. */
export const LAMP_FRAG = `${HEADER}
${FACE}
${LAMP}
uniform vec3 uColor;
uniform float uDark;
// 0..1: how much its shadows take of the light that is not its own
uniform float uOver;
uniform float uBacklight;
void main () {
  readFace();
  if (!readLamp()) discard;
  // what stands faces the viewer: of a lamp behind it, it gets what the bright ground at its foot throws back, less the higher up. It is
  // never darker than without the lamp.
  float behind = upright * (1.0 - smoothstep(-14.0, 4.0, uLamp.y - foot.y));
  float gloom = 0.0;
  light *= 1.0 - behind * mix(0.5, 0.96, uBacklight) * mix(0.4, 1.0, smoothstep(0.0, ${BOUNCE}.0, z));
  if (uDark > 0.0 && light > 0.0) {
    float dark = uDark * shaded();
    // toward the edge of its light the shadow goes with it
    gloom = dark * uOver * min(1.0, light * 2.5) * (1.0 - behind);
    light *= 1.0 - dark;
  }
  gl_FragColor = vec4(uColor * light * 0.5, gloom);
}
`;

/** Bright edges toward a light: the sun (`uLamp.w` 0) or a lamp. Added up in one map; alpha = how much of it blooms. */
export const RIM_FRAG = `${HEADER}
${FACE}
${OWN_SUN}
${NOISE}
${CLOUDS}
${LAMP}
${RIM}
uniform vec3 uColor;
uniform float uRimWidth;
uniform float uBloom;
uniform sampler2D uBeams;
// 1 when there are god rays: the edges they touch are brighter than the others
uniform float uHasBeams;
void main () {
  readFace();
  if (upright < 0.5) discard;
  float bright;
  if (uLamp.w < 0.5) {
    float rim = rimAt(-normalize(uSun + vec2(0.0, 1.0) + vec2(0.0, 0.001)), uRimWidth);
    if (rim <= 0.0) discard;
    vec2 q = foot + uSun * z;
    bright = rim * (1.0 - smoothstep(0.0, 3.0, castAt(q) - own(q) - uBias)) * (1.0 - cloudAt(q));
    if (uHasBeams > 0.5) bright *= 0.45 + 0.9 * texture2D(uBeams, gl_FragCoord.xy / uFacesSize).g;
  } else {
    if (!readLamp()) discard;
    float rim = rimAt(normalize(uLamp.xy - vec2(0.0, uBulb) - px + vec2(0.0001)), uRimWidth);
    if (rim <= 0.0) discard;
    bright = rim * sqrt(light) * (1.0 - shaded());
  }
  gl_FragColor = vec4(uColor, max(uColor.r, max(uColor.g, uColor.b)) * uBloom) * bright;
}
`;

/** The bloom of the bright edges, one way at a time: `uStep` = one step in uv, `uMax` = the last texel in use. The first pass takes what blooms out of the edges. */
export const BLUR_FRAG = `${HEADER}
uniform sampler2D uFrom;
uniform vec2 uFromSize;
uniform vec2 uStep;
uniform vec2 uMax;
// how many texels of the map read are one of the map drawn
uniform float uShrink;
uniform float uFirst;
uniform float uGain;
vec3 at (vec2 uv) {
  vec4 c = texture2D(uFrom, min(uv, uMax));
  return uFirst > 0.5 ? c.rgb / max(max(c.r, max(c.g, c.b)), 0.004) * c.a : c.rgb;
}
void main () {
  vec2 uv = gl_FragCoord.xy * uShrink / uFromSize;
  vec3 sum = at(uv);
  float all = 1.0;
  for (int i = 1; i <= ${BLOOM_TAPS}; i++) {
    float d = float(i) / ${BLOOM_TAPS}.0;
    // a bright middle with a wide skirt
    float w = 0.55 * exp(-d * d * 14.0) + 0.45 * exp(-d * d * 3.2);
    sum += (at(uv + uStep * float(i)) + at(max(uv - uStep * float(i), vec2(0.0)))) * w;
    all += 2.0 * w;
  }
  gl_FragColor = vec4(sum / all * uGain, 0.0);
}
`;

/** One map into another of the same place. */
export const COPY_FRAG = `${HEADER}
uniform sampler2D uFrom;
uniform vec2 uFromSize;
void main () {
  gl_FragColor = vec4(texture2D(uFrom, gl_FragCoord.xy / uFromSize).rgb, 0.0);
}
`;

/** The passes over the finished picture: `vUv` in the maps, `vWorld` in map pixels. */
export const DRAW_VERT = `${HEADER}
attribute vec4 aBody;
uniform vec4 uWorld;
varying vec2 vUv;
varying vec2 vWorld;
void main () {
  vUv = aBody.zw;
  vWorld = uWorld.xy + aBody.zw * uWorld.zw;
  gl_Position = vec4(aBody.xy, 0.0, 1.0);
}
`;

export const DRAW_SHADOW_FRAG = `${HEADER}
uniform sampler2D uMap;
uniform vec4 uColor;
varying vec2 vUv;
void main () {
  vec4 at = texture2D(uMap, vUv);
  // lamp light fills the sun's shadows: near a lamp nothing is left of them
  gl_FragColor = uColor * at.r * exp(-4.5 * at.a);
}
`;

/**
 * The shadow of a bridge's deck on one level, screened onto the red of the light map. The deck is drawn where one walks on it, so the
 * ground below it is `height` further down the picture; a pixel `z` up is dark when the light to it comes through the deck.
 */
export const DECK_FRAG = `${HEADER}
${FACE}
uniform vec2 uSun;
uniform float uSoftness;
uniform vec4 uBox;
// left, top, right, bottom: 1 = an End
uniform vec4 uEnds;
uniform float uHeight;
uniform vec4 uOn;
uniform vec4 uOut[${CUT_MAX}];
bool within (vec2 p, vec4 b) { return p.x > b.x && p.y > b.y && p.x < b.z && p.y < b.w; }
void main () {
  readFace();
  if (!within(foot, uOn)) discard;
  for (int i = 0; i < ${CUT_MAX}; i++) if (within(foot, uOut[i])) discard;
  vec4 from = mix(vec4(1.0), vec4(foot - uBox.xy, uBox.zw - foot) / ${BRIDGE_RISE}.0, uEnds);
  float deck = uHeight * clamp(min(min(from.x, from.y), min(from.z, from.w)), 0.0, 1.0);
  float up = deck - z;
  if (up < 0.5) discard;
  vec2 p = foot - vec2(0.0, deck) - uSun * up;
  float soft = 0.75 + 0.12 * uSoftness * up;
  vec4 inside = smoothstep(-soft, soft, vec4(p - uBox.xy, uBox.zw - p));
  gl_FragColor = vec4(inside.x * inside.y * inside.z * inside.w, 0.0, 0.0, 0.0);
}
`;

/** A soft spot under a thing: `vUv` -1..1 around it, `vWorld` where that is. Only on the ground, not on the thing that stands there. */
export const DRAW_OVAL_FRAG = `${HEADER}
uniform sampler2D uFaces;
uniform vec2 uFacesSize;
uniform vec3 uShade;
uniform vec4 uColor;
uniform float uSoftness;
varying vec2 vUv;
varying vec2 vWorld;
void main () {
  float d = length(vUv);
  if (d >= 1.0) discard;
  vec4 face = texture2D(uFaces, (vWorld - uShade.xy) / uShade.z / uFacesSize);
  if (face.b > 0.25 || face.r + face.g > 0.02) discard;
  gl_FragColor = uColor * (1.0 - smoothstep(min(1.0 - uSoftness, 0.98), 1.0, d));
}
`;

/** Multiplies the picture by the light (drawn with 2 x multiply: 0.5 = as painted). */
export const DRAW_LIGHT_FRAG = `${HEADER}
uniform sampler2D uMap;
uniform sampler2D uLamps;
uniform sampler2D uBeams;
uniform vec3 uLevel;
// where a ray lands, where the sun comes through the clouds
uniform vec3 uPool;
uniform vec3 uPatch;
// 1 when there are rays, lamps
uniform vec2 uHas;
uniform sampler2D uFaces;
// 0..1: how much the sun stands behind what is upright; the light low things get on top, and how far up that reaches
uniform float uBacklight;
uniform vec3 uLow;
uniform float uLowHeight;
varying vec2 vUv;
void main () {
  // Light is only ever added to the light level. What stands with its back to the sun gets less of it the higher up; what is near
  // the ground also gets what the bright ground throws back.
  vec4 face = texture2D(uFaces, vUv);
  float stands = step(0.25, face.b);
  float back = uBacklight * stands;
  float z = floor(face.r * 255.0 + 0.5) * 8.0 + floor(face.g * 255.0 + 0.5) / 32.0;
  float low = exp(-z / uLowHeight);
  float sunny = 1.0 - texture2D(uMap, vUv).r;
  vec3 light = uLevel + uLow * stands * low * sunny;
  float front = mix(1.0, low, back);
  if (uHas.y > 0.5) {
    vec4 lamps = texture2D(uLamps, vUv);
    float left = 1.0 - 0.85 * min(lamps.a, 1.0);
    light = light * left + lamps.rgb * 2.0;
    front *= left;
  }
  if (uHas.x > 0.5) light += uPool * texture2D(uBeams, vUv).g * front;
  light += uPatch * sunny * front;
  gl_FragColor = vec4(min(light * 0.5, 1.0), 1.0);
}
`;

/** What the air shows: the rays, the glow around them, bright edges, mist and dust. */
export const DRAW_AIR_FRAG = `${HEADER}
${NOISE}
uniform sampler2D uMap;
uniform sampler2D uBeams;
uniform sampler2D uRims;
uniform sampler2D uLamps;
uniform vec3 uColor;
// 1 when there are rays, rims, lamps
uniform vec3 uHas;
// the rays, their glow
uniform vec2 uRays;
// colour times amount, and its height
uniform vec4 uMist;
uniform float uMistTime;
// amount, size, seconds, how bright in plain sunlight
uniform vec4 uDust;
uniform float uHeightMax;
// the middle of the view: what floats near the viewer moves past faster
uniform vec2 uEye;
uniform vec2 uOrigin;
varying vec2 vUv;
varying vec2 vWorld;
float specks (vec2 w, float cell, float size, float soft, float seed) {
  vec2 p = w / cell;
  vec2 id = floor(p);
  float r = hash2(id + seed);
  if (r > uDust.x * 0.85) return 0.0;
  float t = uDust.z;
  float r2 = hash2(id + seed + 5.5);
  vec2 at = 0.3 + 0.4 * vec2(hash2(id + seed + 3.1), hash2(id + seed + 7.7));
  at += 0.16 * vec2(sin(t * (0.4 + r2) + r2 * 40.0), cos(t * (0.3 + r2) + r2 * 70.0));
  float d = length(fract(p) - at) * cell;
  float own = min(size * uDust.y * (0.6 + 0.8 * r2), cell * 0.12 + size);
  float glint = 0.55 + 0.45 * sin(t * (0.8 + 1.6 * r2) + r2 * 90.0);
  return (1.0 - smoothstep(own * (1.0 - soft), own, d)) * glint;
}
void main () {
  vec4 map = texture2D(uMap, vUv);
  vec4 lamps = uHas.z > 0.5 ? texture2D(uLamps, vUv) : vec4(0.0);
  vec3 b = uHas.x > 0.5 ? texture2D(uBeams, vUv).rgb : vec3(0.0);
  vec3 sum = uColor * (b.r * uRays.x + b.b * uRays.y);
  if (uHas.y > 0.5) sum += texture2D(uRims, vUv).rgb;
  float sunny = 1.0 - map.r;
  vec2 at0 = vWorld + uOrigin;
  if (uMist.w > 0.0) {
    // it lies on the ground: a pixel high up on a tree stands out of it
    float high = map.b * uHeightMax;
    vec2 at = (at0 + vec2(0.0, high)) / vec2(150.0, 84.0);
    float n = noise2(at + vec2(uMistTime * 0.05, uMistTime * 0.012)) * 0.6 + noise2(at * 2.3 - vec2(uMistTime * 0.035, 0.0) + 9.0) * 0.4;
    float thick = smoothstep(0.42, 0.78, n) * exp(-high / uMist.w);
    sum += thick * (uMist.rgb * (0.35 + 0.65 * sunny) + lamps.rgb * 0.7 + uColor * b.r * 0.25);
  }
  if (uDust.x > 0.0) {
    float lit = min(1.4, b.r * 2.4 + sunny * uDust.w) ;
    vec3 shine = uColor * lit + lamps.rgb * 1.6;
    float t = uDust.z;
    float dust = specks(at0 + vec2(5.0, -3.0) * t, 22.0, 1.1, 0.7, 1.0);
    dust += specks(at0 + uEye * 0.12 + vec2(8.0, -4.0) * t, 47.0, 1.9, 0.7, 23.0);
    dust += specks(at0 + uEye * 0.4 + vec2(15.0, -7.0) * t, 150.0, 8.0, 0.4, 57.0) * 0.3;
    sum += shine * dust;
  }
  gl_FragColor = vec4(min(sum, 1.0), 1.0);
}
`;

/** The glow around a bulb: `vUv` -1..1 around it. */
export const DRAW_HALO_FRAG = `${HEADER}
uniform vec3 uColor;
varying vec2 vUv;
void main () {
  float d = length(vUv);
  float g = max(0.0, 1.0 - d);
  gl_FragColor = vec4(min(uColor * (g * g * 0.55 + pow(g, 9.0)), 1.0), 1.0);
}
`;
