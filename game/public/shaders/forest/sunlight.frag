// @name Forest sunlight
// @description Low sun through the trees: patches of light on the ground and soft beams from the upper left.
// @animated
uniform float angle;     // @param 0 90 52 Direction (degrees)
uniform float patches;   // @param 0 1 0.45 Light patches
uniform float patchSize; // @param 60 600 260 Patch size (map px)
uniform float beams;     // @param 0 1 0.4 Beams
uniform float beamWidth; // @param 10 160 58 Beam width (map px)
uniform float speed;     // @param 0 3 0.6 Speed
uniform vec3 colour;     // @color #ffd08a Colour

float hash1(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float soft(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash1(i), hash1(i + vec2(1.0, 0.0)), f.x), mix(hash1(i + vec2(0.0, 1.0)), hash1(i + vec2(1.0, 1.0)), f.x), f.y);
}

void main() {
  vec4 base = texture2D(uMainSampler, outTexCoord);
  vec2 w = worldAt(outTexCoord);
  vec2 a = worldAt(vec2(0.0));
  vec2 b = worldAt(vec2(1.0));
  vec2 corner = min(a, b);
  vec2 view = abs(b - a);
  float r = radians(angle);
  vec2 dir = vec2(cos(r), sin(r));
  vec2 side = vec2(-dir.y, dir.x);
  float across = dot(w, side);
  float along = dot(w, dir);
  float t = uTime * speed;

  // the crowns outside the picture: light gets through in long patches that sway a little
  vec2 q = vec2(across + 5.0 * sin(t * 0.5), along * 0.42) / patchSize;
  float light = soft(q * 2.0) * 0.6 + soft(q * 4.7 + 9.0) * 0.28 + soft(q * 11.0 + 3.0) * 0.12;
  light = smoothstep(0.34, 0.66, light);
  vec3 lit = base.rgb * mix(vec3(1.0 - 0.62 * patches, 1.0 - 0.56 * patches, 1.0 - 0.44 * patches), vec3(1.0) + colour * 0.62 * patches, light);

  // beams, brightest where they come in
  float far = dot(w - corner, dir) / max(1.0, dot(view, dir));
  float n = across / beamWidth;
  float beam = soft(vec2(n + t * 0.05, t * 0.11)) * 0.65 + soft(vec2(n * 2.7 - t * 0.07, 7.0 + t * 0.16)) * 0.35;
  beam = pow(smoothstep(0.42, 0.88, beam), 1.4) * pow(clamp(1.08 - far, 0.0, 1.0), 1.35);
  vec3 add = colour * beam * beams;
  gl_FragColor = vec4(1.0 - (1.0 - min(lit, vec3(1.0))) * (1.0 - add * base.a), base.a);
}
