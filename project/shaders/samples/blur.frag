// @name Blur
// @description A soft blur. Put it on a mask to blur only that part: far away, high up, or around what matters.
// @pad 8
uniform float radius; // @param 0 16 4 Radius (map px)

void main() {
  vec2 w = worldAt(outTexCoord);
  vec4 sum = texture2D(uMainSampler, outTexCoord);
  float total = 1.0;
  for (int i = 0; i < 24; i++) {
    float f = (float(i) + 0.5) / 24.0;
    float a = float(i) * 2.3999632;
    float weight = 1.0 - f * 0.6;
    sum += texture2D(uMainSampler, uvAt(w + vec2(cos(a), sin(a)) * sqrt(f) * radius)) * weight;
    total += weight;
  }
  gl_FragColor = sum / total;
}
