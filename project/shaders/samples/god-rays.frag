// @name God rays
// @description Light shafts fixed to the map, added over the picture. The Sun node has god rays of its own that trees and houses cut off.
// @animated
uniform float angle;     // @param 0 360 60 Direction (degrees: 0 right, 90 down)
uniform float count;     // @param 1 60 14 Count (how many across one screen)
uniform float thickness; // @param 0.05 2.5 0.5 Thickness (next to the gap between two rays: at 1 they touch)
uniform float softness;  // @param 0 1 0.7 Softness
uniform float intensity; // @param 0 2 0.5 Intensity
uniform float speed;     // @param 0 3 0.5 Speed
uniform vec3 colour;     // @color #ffe9b0 Colour

float hash(float n) { return fract(sin(n * 127.1) * 43758.5453); }

void main() {
  vec4 base = texture2D(uMainSampler, outTexCoord);
  vec2 w = worldAt(outTexCoord);
  float a = radians(angle);
  vec2 dir = vec2(cos(a), sin(a));
  float gap = 1024.0 / max(count, 1.0);
  float across = dot(w, vec2(-dir.y, dir.x)) / gap;
  float along = dot(w, dir);
  float t = uTime * speed;
  float beam = 0.0;
  for (int i = -2; i <= 2; i++) {
    // each ray has a place, a width and a pulse of its own
    float k = floor(across) + float(i);
    float middle = k + 0.5 + 0.5 * (hash(k) - 0.5) + 0.16 * sin(t * (0.3 + 0.4 * hash(k + 2.2)) + 6.283 * hash(k + 4.4));
    float d = abs(across - middle) / (0.5 * thickness * (0.55 + 0.9 * hash(k + 17.3)));
    float soft = max(softness, 0.03);
    float own = (0.45 + 0.55 * hash(k + 31.9)) * (0.8 + 0.2 * sin(t * (0.6 + hash(k + 5.1)) + 6.283 * hash(k + 9.7)));
    float fade = 0.7 + 0.3 * sin(along / (180.0 + 200.0 * hash(k + 3.3)) + 6.283 * hash(k + 8.8));
    beam += own * fade * (1.0 - smoothstep(1.0 - soft, 1.0 + 0.6 * soft, d));
  }
  gl_FragColor = vec4(base.rgb + colour * min(beam, 1.0) * intensity * base.a, base.a);
}
