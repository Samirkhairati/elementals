// The shaders of the light renderer (docs/lighting.md "How it is drawn"). Every pass draws with y growing downward in its texture,
// so a texel's row is a map row. Two kinds of maps carry it all:
//   faces   what each map pixel shows: its height above its own ground in two bytes (red x 8 + green / 32 px), blue = what it belongs
//           to (1 = a front wall, 0.5 = an upright picture, 0 = ground or a roof);
//   casts   for one light, on the ground: how high the highest thing on the light ray that lands there is (red, 1 = `uTallest`). A
//           point is in shadow when something higher than itself is on its ray, wherever that is.

export const HEIGHT_MAX = 2047;

const HEADER = 'precision highp float;\n';

/** Samples around a pixel's place for a soft edge. */
export const SOFT_TAPS = 28;
export const LAMP_TAPS = 12;
/** Samples of the air above a pixel. */
export const AIR_STEPS = 20;

/** Corner -> where the light through it lands: `uSun` along a direction, or away from a lamp (`uLamp` x, y, height, 1). */
const LAND = `
uniform vec4 uRegion;
uniform vec2 uSun;
uniform vec4 uLamp;
vec4 land (vec2 ground, float h) {
  // from a lamp the shadow of a point z up is z / height nearer to the edge of the world: a perspective, so w does the division
  float w = uLamp.w > 0.5 ? 1.0 - h / uLamp.z : 1.0;
  vec2 at = uLamp.w > 0.5 ? uLamp.xy * w + (ground - uLamp.xy) : ground + uSun * h;
  return vec4((at - uRegion.xy * w) / uRegion.zw * 2.0 - w, 0.0, w);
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
void main () {
  gl_FragColor = vec4(vHeight / uTallest, 0.0, 0.0, 1.0);
}
`;

/** An upright picture: where it is drawn with its heights (`uCast` 0), or its shadow on the ground (`uCast` 1). */
export const PICTURE_VERT = `${HEADER}
attribute vec4 aBody;
${LAND}
uniform float uFoot;
uniform float uCast;
varying vec2 vUv;
varying float vHeight;
void main () {
  vUv = aBody.zw;
  vHeight = uFoot - aBody.y;
  gl_Position = uCast > 0.5 ? land(vec2(aBody.x, uFoot), vHeight) : vec4((aBody.xy - uRegion.xy) / uRegion.zw * 2.0 - 1.0, 0.0, 1.0);
}
`;

export const PICTURE_FRAG = `${HEADER}
uniform sampler2D uPicture;
uniform float uCast;
uniform float uTallest;
varying vec2 vUv;
varying float vHeight;
${ENCODE}
void main () {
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
float heightOf (vec4 c) { return floor(c.r * 255.0 + 0.5) * 8.0 + floor(c.g * 255.0 + 0.5) / 32.0; }
void readFace () {
  vec4 face = texture2D(uFaces, gl_FragCoord.xy / uFacesSize);
  z = heightOf(face);
  upright = step(0.25, face.b);
  px = uShade.xy + gl_FragCoord.xy * uShade.z;
  // a point z above the ground is drawn z further up
  foot = px + vec2(0.0, z);
}
float castAt (vec2 ground) {
  vec2 g = (ground - uCastRegion.xy) / uCastRegion.zw;
  if (g.x < 0.0 || g.y < 0.0 || g.x >= 1.0 || g.y >= 1.0) return 0.0;
  return texture2D(uCasts, g * uCastUsed).r * uTallest;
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

/** The light map: red = in the sun's shadow, green = god rays, blue = height, alpha = lamp light. */
export const SHADE_FRAG = `${HEADER}
${FACE}
${OWN_SUN}
uniform float uSoftness;
uniform float uHeightMax;
uniform sampler2D uBeams;
uniform sampler2D uLamps;
// 1 when there are rays, lamps
uniform vec2 uHas;
float shadow () {
  if (uTallest <= 0.0) return 0.0;
  vec2 q = foot + uSun * z;
  if (uSoftness <= 0.0) return step(z + uBias, castAt(q));
  // What is thrown from higher up is softer: look for it first.
  float reach = 2.0 + 7.0 * uSoftness;
  float sum = 0.0;
  float found = 0.0;
  for (int i = 1; i < ${SOFT_TAPS}; i += 3) {
    vec2 g = q + spiral(float(i), ${SOFT_TAPS}.0) * reach;
    float h = castAt(g);
    if (h > own(g) + uBias) { sum += h - z; found += 1.0; }
  }
  if (found < 0.5) return 0.0;
  if (found > 8.5) return 1.0;
  float radius = clamp(sum / found * 0.055 * uSoftness, 0.6, reach);
  float dark = 0.0;
  for (int i = 0; i < ${SOFT_TAPS}; i++) {
    vec2 g = q + spiral(float(i), ${SOFT_TAPS}.0) * radius;
    dark += step(own(g) + uBias, castAt(g));
  }
  return dark / ${SOFT_TAPS}.0;
}
void main () {
  readFace();
  vec2 uv = gl_FragCoord.xy / uFacesSize;
  float rays = uHas.x > 0.5 ? texture2D(uBeams, uv).r : 0.0;
  vec3 lamps = uHas.y > 0.5 ? texture2D(uLamps, uv).rgb * 2.0 : vec3(0.0);
  gl_FragColor = vec4(shadow(), rays, z / uHeightMax, min(1.0, dot(lamps, vec3(0.299, 0.587, 0.114))));
}
`;

const NOISE = `
float hash1 (float n) { return fract(sin(n * 127.1 + 11.7) * 43758.5453); }
float hash2 (vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise2 (vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash2(i), hash2(i + vec2(1.0, 0.0)), f.x), mix(hash2(i + vec2(0.0, 1.0)), hash2(i + 1.0), f.x), f.y);
}
`;

/**
 * God rays: for every pixel the air between what it shows and the viewer. Red = the rays in it, green = the light on the thing itself,
 * blue = its edge toward the light, alpha = the lit air between the rays too.
 */
export const BEAMS_FRAG = `${HEADER}
${FACE}
${OWN_SUN}
${NOISE}
uniform float uTime;
// rays per 1024 px, width in px, softness, length
uniform vec4 uRays;
// breaks, clouds, rim width
uniform vec3 uAir;
vec2 along;
float opening (vec2 g) {
  float open = 1.0;
  if (uAir.x > 0.0) open *= mix(1.0, smoothstep(0.3, 0.62, noise2(vec2(dot(g, vec2(along.y, -along.x)) / 70.0, dot(g, along) / 130.0 - uTime * 0.03))), uAir.x);
  if (uAir.y > 0.0) {
    vec2 c = (g + vec2(-9.0, 3.0) * uTime) / 300.0;
    open *= mix(1.0, smoothstep(0.38, 0.62, noise2(c) * 0.7 + noise2(c * 2.3 + 4.0) * 0.3), uAir.y);
  }
  return open;
}
// A ray keeps its place on the way up, and seen from above its ray's way is a line: one lookup for all the air over the pixel.
float rays (float s) {
  float cell = 1024.0 / uRays.x;
  float k = floor(s / cell);
  float sum = 0.0;
  for (int i = -2; i <= 2; i++) {
    float c = k + float(i);
    float middle = (c + 0.2 + 0.6 * hash1(c)) * cell;
    float half_ = min(uRays.y * (0.55 + 0.9 * hash1(c + 17.3)), 3.0 * cell) * 0.5;
    float soft = max(uRays.z, 0.02);
    float edge = 1.0 - smoothstep(1.0 - soft, 1.0 + soft, abs(s - middle) / half_);
    float beat = 0.8 + 0.2 * sin(uTime * (0.25 + 0.35 * hash1(c + 5.1)) + 6.283 * hash1(c + 9.7));
    sum += edge * (0.4 + 0.6 * hash1(c + 31.9)) * beat;
  }
  return min(sum, 1.0);
}
void main () {
  readFace();
  along = normalize(vec2(uSun.x, 1.0 + uSun.y) + vec2(0.0, 0.001));
  float ray = rays(dot(px, vec2(along.y, -along.x)));
  float top = uRays.w;
  float air = 0.0;
  if (z < top) {
    // each pixel starts elsewhere in its first step, so the steps do not show as bands
    float jitter = fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(0.06711056, 0.00583715))));
    float dz = (top - z) / ${AIR_STEPS}.0;
    // clouds and leaves are wide and soft: looked up at both ends of the way
    vec2 up_ = vec2(0.0, 1.0) + uSun;
    float low = opening(px + up_ * z);
    float high = opening(px + up_ * mix(z, top, 0.7));
    for (int i = 0; i < ${AIR_STEPS}; i++) {
      float up = z + (float(i) + jitter) * dz;
      if (castAt(px + up_ * up) <= up + uBias) air += (1.0 - up / top) * mix(low, high, float(i) / ${AIR_STEPS}.0);
    }
    air *= dz * 2.0 / top;
  }
  vec2 q = foot + uSun * z;
  float lit = 1.0 - smoothstep(0.0, 3.0, castAt(q) - z - uBias);
  float open = lit > 0.0 ? opening(q) : 0.0;
  // the edge toward the light: a few pixels that way something else begins
  float rim = 0.0;
  if (upright > 0.5 && uAir.z > 0.0 && lit > 0.0) {
    for (int i = 1; i <= 8; i++) {
      float n = float(i);
      if (n > uAir.z + 0.5) break;
      vec4 next = texture2D(uFaces, (gl_FragCoord.xy - along * n / uShade.z) / uFacesSize);
      float nextFoot = px.y - along.y * n + heightOf(next);
      if (next.b < 0.25 || nextFoot < foot.y - 5.0) { rim = 1.0 - (n - 1.0) / uAir.z; break; }
    }
  }
  gl_FragColor = vec4(min(1.0, air * ray), lit * open * ray, rim * lit * open * (0.35 + 0.65 * ray), min(1.0, air));
}
`;

/** One lamp's light on what each pixel shows, half as bright (2 = full); added to those before it. */
export const LAMP_FRAG = `${HEADER}
${FACE}
uniform vec4 uLamp;
uniform vec3 uColor;
uniform float uRadius;
// direction, cosine of half the opening, 1 = a cone
uniform vec4 uCone;
uniform float uDark;
uniform float uSoftness;
float ownFromLamp (vec2 g) {
  if (upright < 0.5) return z;
  float far = g.y - uLamp.y;
  return abs(far) < 1.0 ? z : max(z, uLamp.z * (1.0 - (foot.y - uLamp.y) / far));
}
void main () {
  readFace();
  vec2 way = foot - uLamp.xy;
  float over = max(0.0, z - uLamp.z);
  float d = sqrt(dot(way, way) + over * over) / uRadius;
  if (d >= 1.0) discard;
  float light = 1.0 - d * d;
  light *= light;
  if (uCone.w > 0.5) {
    float c = dot(normalize(way + vec2(0.0001)), uCone.xy);
    light *= smoothstep(uCone.z - 0.06, uCone.z + 0.1 * (1.0 - uCone.z) + 0.02, c);
  }
  // what stands faces the viewer: a lamp behind it lights only its edges
  if (upright > 0.5) light *= mix(0.22, 1.0, smoothstep(-14.0, 4.0, uLamp.y - foot.y));
  if (uDark > 0.0 && uTallest > 0.0 && light > 0.0) {
    float at = min(z, uLamp.z * 0.94);
    vec2 q = uLamp.xy + way * uLamp.z / (uLamp.z - at);
    float radius = uSoftness * (1.0 + d * uRadius * 0.035);
    float dark = 0.0;
    for (int i = 0; i < ${LAMP_TAPS}; i++) {
      vec2 g = q + spiral(float(i), ${LAMP_TAPS}.0) * radius;
      dark += step(ownFromLamp(g) + uBias + 1.5, castAt(g));
    }
    light *= 1.0 - uDark * dark / ${LAMP_TAPS}.0;
  }
  gl_FragColor = vec4(uColor * light * 0.5, 1.0);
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
  // lamp light fills the sun's shadows
  gl_FragColor = uColor * at.r * (1.0 - 0.8 * at.a);
}
`;

/** Multiplies the picture by the light (drawn with 2 x multiply: 0.5 = as painted). */
export const DRAW_LIGHT_FRAG = `${HEADER}
uniform sampler2D uLamps;
uniform sampler2D uBeams;
uniform vec3 uLevel;
uniform vec3 uPool;
uniform vec2 uHas;
varying vec2 vUv;
void main () {
  vec3 light = uLevel;
  if (uHas.y > 0.5) light += texture2D(uLamps, vUv).rgb * 2.0;
  if (uHas.x > 0.5) light += uPool * texture2D(uBeams, vUv).g;
  gl_FragColor = vec4(min(light * 0.5, 1.0), 1.0);
}
`;

export const DRAW_RAYS_FRAG = `${HEADER}
${NOISE}
uniform sampler2D uBeams;
uniform vec3 uColor;
// haze, rim, dust
uniform vec3 uAmounts;
uniform float uTime;
// the middle of the view: what floats near the viewer moves past faster
uniform vec2 uEye;
varying vec2 vUv;
varying vec2 vWorld;
float specks (vec2 w, float cell, float size, float soft, float seed) {
  vec2 p = w / cell;
  vec2 id = floor(p);
  float r = hash2(id + seed);
  if (r < 0.45) return 0.0;
  vec2 at = 0.25 + 0.5 * vec2(hash2(id + seed + 3.1), hash2(id + seed + 7.7));
  at += 0.12 * vec2(sin(uTime * (0.4 + r) + r * 40.0), cos(uTime * (0.3 + r) + r * 70.0));
  float d = length(fract(p) - at) * cell;
  float glint = 0.55 + 0.45 * sin(uTime * (0.8 + 1.6 * r) + r * 90.0);
  return (1.0 - smoothstep(size * (1.0 - soft), size, d)) * glint;
}
void main () {
  vec4 b = texture2D(uBeams, vUv);
  float glow = b.r + b.a * uAmounts.x + b.b * uAmounts.y * 1.6;
  if (uAmounts.z > 0.0) {
    float in_ = smoothstep(0.1, 0.42, b.r);
    float dust = specks(vWorld + vec2(5.0, -3.0) * uTime, 19.0, 1.0, 0.6, 1.0) * 0.8;
    dust += specks(vWorld + uEye * 0.12 + vec2(8.0, -4.0) * uTime, 47.0, 1.7, 0.7, 23.0);
    dust += specks(vWorld + uEye * 0.45 + vec2(16.0, -7.0) * uTime, 170.0, 8.0, 0.45, 57.0) * 0.4;
    glow += dust * in_ * uAmounts.z * 1.5;
  }
  gl_FragColor = vec4(min(uColor * glow, 1.0), 1.0);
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
