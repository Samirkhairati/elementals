// @name Tilt-shift
// @description The middle of the view stays sharp, the far and near edges blur, like a photo of a little model.
uniform float radius; // @param 0 16 5 Blur at the edges (map px)
uniform float focus;  // @param 0 1 0.5 Sharp line (0 top, 1 bottom)
uniform float band;   // @param 0 1 0.35 Sharp height
uniform float circle; // @param 0 1 0 Around the middle (0 lines, 1 circle)

void main() {
  vec2 off = vec2((outTexCoord.x - 0.5) * circle, outTexCoord.y - focus);
  float edge = smoothstep(band * 0.5, band * 0.5 + 0.35, length(off));
  float r = radius * edge;
  vec4 sum = texture2D(uMainSampler, outTexCoord);
  if (r < 0.25) {
    gl_FragColor = sum;
    return;
  }
  vec2 w = worldAt(outTexCoord);
  float total = 1.0;
  for (int i = 0; i < 24; i++) {
    float f = (float(i) + 0.5) / 24.0;
    float a = float(i) * 2.3999632;
    float weight = 1.0 - f * 0.6;
    sum += texture2D(uMainSampler, uvAt(w + vec2(cos(a), sin(a)) * sqrt(f) * r)) * weight;
    total += weight;
  }
  gl_FragColor = sum / total;
}
