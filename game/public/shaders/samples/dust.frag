// @name Dust in the light
// @description Specks and soft out-of-focus discs drifting through the air. They light up only where god rays or lamps shine.
// @animated
uniform float amount;    // @param 0 1 0.5 Amount
uniform float size;      // @param 0.5 4 1.2 Speck size (map px)
uniform float discs;     // @param 0 1 0.5 Soft discs
uniform float discSize;  // @param 2 24 9 Disc size (map px)
uniform float speed;     // @param 0 3 0.6 Drift speed
uniform float dark;      // @param 0 1 0 Seen in the dark
uniform vec3 colour;     // @color #ffe3a8 Colour
uniform float intensity; // @param 0 2 1 Brightness

float dustHash(vec2 p) {
  p = fract(p * vec2(0.1031, 0.1030));
  p += dot(p, p.yx + 33.33);
  return fract((p.x + p.y) * p.x * 43.17);
}

// One layer of dots of `r` map pixels, one per `cell` at most; `soft` from a hard dot to a blurry disc.
float dustLayer(vec2 w, float cell, float r, float soft, float share, float seed) {
  vec2 p = (w + vec2(uTime * speed * 5.0, sin(uTime * speed * 0.4 + seed) * 6.0)) / cell;
  vec2 id = floor(p);
  float h = dustHash(id + seed);
  float h2 = dustHash(id + seed + 17.7);
  float t = uTime * speed;
  vec2 centre = vec2(0.5) + 0.22 * vec2(sin(t * (0.3 + h) + h2 * 6.2831853), cos(t * (0.4 + h2) + h * 6.2831853));
  float d = length(fract(p) - centre) * cell;
  float own = r * (0.6 + 0.8 * h2);
  float twinkle = 0.6 + 0.4 * sin(uTime * (0.7 + h2) + h * 6.2831853);
  return step(1.0 - share, h) * twinkle * (1.0 - smoothstep(own * (1.0 - soft), own, d));
}

void main() {
  vec4 base = texture2D(uMainSampler, outTexCoord);
  vec2 w = worldAt(outTexCoord);
  float lit = clamp(lightRays(w) * 1.4 + lightLamps(w) * 0.8 + dark, 0.0, 1.0);
  float v = 0.0;
  if (lit > 0.01) {
    v += dustLayer(w, 26.0, size, 0.8, amount, 1.0) * 0.9;
    v += dustLayer(w, 41.0, size * 1.5, 0.8, amount * 0.7, 5.0);
    v += dustLayer(w, max(discSize * 5.0, 48.0), discSize, 0.35, discs * 0.6, 9.0) * 0.22;
  }
  gl_FragColor = vec4(base.rgb + colour * v * lit * intensity * base.a, base.a);
}
