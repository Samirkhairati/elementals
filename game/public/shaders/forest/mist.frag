// @name Forest mist
// @description Drifting mist, thicker toward the edges of the view.
// @animated
uniform float amount;  // @param 0 1 0.4 Amount
uniform float size;    // @param 40 600 230 Cloud size (map px)
uniform float speed;   // @param 0 60 9 Drift (map px per second)
uniform float middle;  // @param 0 1 0.15 In the middle of the view
uniform vec3 colour;   // @color #d8b483 Colour

float hash1(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float soft(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash1(i), hash1(i + vec2(1.0, 0.0)), f.x), mix(hash1(i + vec2(0.0, 1.0)), hash1(i + vec2(1.0, 1.0)), f.x), f.y);
}

void main() {
  vec4 base = texture2D(uMainSampler, outTexCoord);
  vec2 w = worldAt(outTexCoord) + vec2(uTime * speed, uTime * speed * 0.25);
  vec2 p = w / size * vec2(1.0, 1.9);
  float n = soft(p) * 0.55 + soft(p * 2.3 + 4.0 - uTime * 0.02) * 0.3 + soft(p * 5.1 + 11.0) * 0.15;
  vec2 e = abs(outTexCoord - 0.5) * 2.0;
  float edge = mix(middle, 1.0, smoothstep(0.45, 1.15, length(e * vec2(0.85, 1.0))));
  float fog = smoothstep(0.38, 0.8, n) * edge * amount;
  gl_FragColor = vec4(mix(base.rgb, colour * base.a, fog), base.a);
}
