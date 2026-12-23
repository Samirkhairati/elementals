// @name Stream
// @description Moving ripples and glints on a picture of water; only where the picture is drawn.
// @animated
uniform float speed;   // @param 0 4 1 Speed
uniform float glints;  // @param 0 1 0.55 Glints
uniform float ripples; // @param 0 1 0.5 Ripples
uniform vec3 colour;   // @color #ffe2a6 Glint colour

float hash1(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float soft(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash1(i), hash1(i + vec2(1.0, 0.0)), f.x), mix(hash1(i + vec2(0.0, 1.0)), hash1(i + vec2(1.0, 1.0)), f.x), f.y);
}

void main() {
  vec4 base = texture2D(uMainSampler, outTexCoord);
  vec2 w = floor(worldAt(outTexCoord));
  float t = uTime * speed;
  float a = soft(w * vec2(0.07, 0.2) + vec2(t * 0.5, -t * 0.9));
  float b = soft(w * vec2(0.11, 0.27) + vec2(-t * 0.6, -t * 0.7) + 17.0);
  float wave = (a + b) * 0.5;
  vec3 c = base.rgb * (1.0 + (wave - 0.5) * 0.9 * ripples);
  float line = smoothstep(0.03, 0.0, abs(a - b)) * smoothstep(0.55, 0.75, wave);
  float spark = smoothstep(0.985, 1.0, hash1(floor(w / 2.0) + floor(t * 2.5))) * smoothstep(0.5, 0.7, wave);
  c += colour * (line * 0.34 + spark * 0.7) * glints * base.a;
  gl_FragColor = vec4(c, base.a);
}
