/** The marching every 3D figure shares, and the figures of the antique hall. */
export const MARCH = `
// "+ min(time, 0.0)" adds nothing, but it keeps the compiler of Windows from writing the loop out, which froze the page for seconds
vec3 normal(vec3 p) {
  vec3 n = vec3(0.0);
  for (int i = 0; i < 64; i++) {
    float k = float(i);
    if (k > 5.5 + min(time, 0.0)) break;
    vec3 e = (1.0 - 2.0 * mod(k, 2.0)) * step(abs(vec3(0.0, 1.0, 2.0) - floor(k / 2.0)), vec3(0.5));
    n += e * map(p + e * 0.004);
  }
  return normalize(n);
}
float march(vec3 from, vec3 ray) {
  float far = 0.0;
  for (int i = 0; i < 72; i++) {
    float near = map(from + ray * far);
    if (near < 0.002) return far;
    far += near * STEP;
    if (far > 14.0) break;
  }
  return -1.0;
}
`;

/** A few coloured specks that rise around a figure. */
const SPECKS = `
vec4 specks(vec2 uv, float glow) {
  vec2 g = floor(gl_FragCoord.xy) - vec2(0.0, floor(time * 2.5));
  float lit = step(0.9974, fract(sin(dot(mod(g, 517.0), vec2(127.1, 311.7))) * 43758.5453)) * (0.55 + 0.45 * sin(time * (0.5 + hash(g + 7.0)) + hash(g + 3.0) * 40.0));
  float light = max(lit * (0.9 + high), glow);
  return vec4(vec3(light), 0.0);
}
`;

// a marble head seen from near, turned a little away
const DAVID = `
#define STEP 0.78
float curls(vec3 p, float hull) {
  if (hull > 0.32) return hull - 0.16;
  vec3 q = p * 3.5, i = floor(q), f = fract(q);
  float near = 9.0;
  vec3 at = vec3(0.0);
  for (int n = 0; n < 8; n++) {
    vec3 c = vec3(mod(float(n), 2.0), mod(floor(float(n) / 2.0), 2.0), floor(float(n) / 4.0)) + step(0.5, f) - 1.0;
    vec3 o = c + 0.5 + 0.42 * (vec3(hash3(i + c), hash3(i + c + 31.0), hash3(i + c + 57.0)) - 0.5) - f;
    float d = dot(o, o);
    if (d < near) { near = d; at = o; }
  }
  float r = sqrt(near);
  float lock = 0.15 * (1.0 - r * 1.25) + 0.016 * sin(r * 30.0 + atan(at.y, at.x + at.z) * 2.0);
  return hull - lock;
}
float map(vec3 p) {
  vec3 b = p;
  p.y -= 0.02 * sin(time * 0.6);
  p.xz *= turn(-0.62 + 0.16 * sin(time * 0.17) + look.x * 0.28);
  p.yz *= turn(-0.05 + look.y * 0.1);
  p.xy *= turn(0.07);
  vec3 m = vec3(abs(p.x), p.yz);
  float d = egg(p - vec3(0.0, 0.32, -0.12), vec3(0.7, 0.7, 0.84));
  d = smin(d, egg(p - vec3(0.0, -0.2, 0.2), vec3(0.54, 0.74, 0.58)), 0.12);
  d = smin(d, limb(m, vec3(0.45, -0.38, 0.02), vec3(0.1, -0.88, 0.48), 0.13, 0.13), 0.14);
  d = smin(d, sphere(p - vec3(0.0, -0.9, 0.57), 0.13), 0.1);
  d = smin(d, sphere(m - vec3(0.36, -0.2, 0.5), 0.15), 0.14);
  d = smin(d, limb(m, vec3(0.05, 0.19, 0.74), vec3(0.47, 0.17, 0.48), 0.085, 0.07), 0.07);
  float eye = egg(m - vec3(0.25, 0.03, 0.76), vec3(0.17, 0.085, 0.17));
  d = -smin(-d, eye, 0.05);
  d = smin(d, sphere(m - vec3(0.25, 0.02, 0.555), 0.13), 0.012);
  d = smin(d, limb(m, vec3(0.12, 0.075, 0.68), vec3(0.4, 0.07, 0.57), 0.028, 0.026), 0.015);
  d = smin(d, limb(p, vec3(0.0, 0.17, 0.74), vec3(0.0, -0.24, 0.95), 0.065, 0.095), 0.06);
  d = smin(d, sphere(m - vec3(0.095, -0.27, 0.84), 0.07), 0.04);
  d = smin(d, limb(m, vec3(0.0, -0.475, 0.82), vec3(0.2, -0.52, 0.67), 0.052, 0.022), 0.03);
  d = smin(d, limb(m, vec3(0.0, -0.6, 0.81), vec3(0.15, -0.57, 0.69), 0.062, 0.03), 0.03);
  d = smin(d, egg(m - vec3(0.7, -0.05, -0.08), vec3(0.07, 0.2, 0.13)), 0.03);
  float hull = egg(p - vec3(0.0, 0.4, -0.16), vec3(0.76, 0.74, 0.92));
  hull = smin(hull, egg(p - vec3(0.0, -0.2, -0.5), vec3(0.6, 0.52, 0.46)), 0.15);
  hull = max(hull, p.z * 0.8 - (p.y - 0.42) * 0.62 - 0.36);
  hull = max(hull, 0.75 * (p.z - 0.02 - max(p.y + 0.05, 0.0) * 1.4));
  d = min(d, curls(p, hull));
  d = smin(d, limb(p, vec3(0.0, -0.5, -0.16), vec3(0.0, -1.9, -0.3), 0.4, 0.48), 0.1);
  d = smin(d, limb(m, vec3(0.5, -0.5, -0.12), vec3(0.08, -1.75, 0.16), 0.1, 0.11), 0.09);
  b.xz *= turn(-0.2);
  d = smin(d, egg(b - vec3(0.0, -2.5, -0.3), vec3(3.4, 0.92, 0.8)), 0.3);
  return d;
}
${MARCH}
${SPECKS}
vec4 scene(vec2 uv) {
  vec3 from = vec3(0.0, -0.22, 6.0), ray = normalize(vec3(uv, -3.75));
  float far = march(from, ray);
  float shown = smoothstep(0.0, 1.0, enter * 1.7 - (uv.y + 1.0) * 0.35);
  if (far < 0.0) {
    float air = exp(-length(uv - vec2(-0.7, -0.2)) * 1.6) * (0.1 + bass * 0.35);
    return specks(uv, air * shown);
  }
  vec3 p = from + ray * far, n = normal(p);
  vec3 key = normalize(vec3(-0.42 + 0.28 * sin(time * 0.21), 0.6, 0.72));
  float shade = 1.0, s = 0.06;
  for (int i = 0; i < 14; i++) {
    float near = map(p + n * 0.015 + key * s);
    shade = min(shade, 9.0 * near / s);
    s += clamp(near, 0.05, 0.25);
    if (shade < 0.02) break;
  }
  float light = max(dot(n, key), 0.0) * clamp(shade, 0.0, 1.0) * 1.12;
  light = pow(light, 1.25) + 0.07 * (0.5 + 0.5 * n.y) + pow(1.0 - max(dot(n, -ray), 0.0), 3.0) * (0.12 + bass * 0.7);
  light *= 0.93 + 0.12 * noise(p * 15.0);
  return vec4(vec3(light * shown), 1.0);
}`;

// what is left of a temple, in the air; the stones move apart with the bass
const TEMPLE = `
#define STEP 0.72
float pillar(vec3 p, float top) {
  float shaft = rod(p - vec3(0.0, (top - 1.0) * 0.5, 0.0), (top + 1.0) * 0.5, 0.17 - 0.02 * p.y) + 0.014 * pow(abs(sin(atan(p.z, p.x) * 8.0)), 0.7);
  shaft += (p.y > top - 0.16 ? 0.12 * noise(p * 7.0) : 0.0) * step(top, 0.7);
  return min(shaft, box(p - vec3(0.0, -0.96, 0.0), vec3(0.23, 0.05, 0.23), 0.015));
}
float map(vec3 p) {
  p.y -= 0.05 * sin(time * 0.5) - 0.12;
  p.xz *= turn(0.52 + 0.12 * sin(time * 0.15) + look.x * 0.3);
  float d = box(p - vec3(0.0, -1.06, 0.0), vec3(1.95, 0.06, 1.2), 0.01);
  d = min(d, box(p - vec3(0.0, -1.18, 0.0), vec3(2.1, 0.06, 1.35), 0.01));
  d = min(d, box(p - vec3(0.0, -1.3, 0.0), vec3(2.25, 0.06, 1.5), 0.01));
  vec3 g = p - vec3(0.0, -1.42, 0.0);
  float rock = egg(g - vec3(0.0, 0.05, 0.0), vec3(2.2, 1.15, 1.5)) + 0.2 * noise(p * 2.6) + 0.07 * noise(p * 7.0);
  d = min(d, max(rock, g.y));
  float lift = bass * 0.12 + 0.03 * sin(time * 0.9);
  for (int row = 0; row < 2; row++) {
    vec3 q = p - vec3(0.0, 0.0, row == 0 ? 0.95 : -0.95);
    float id = clamp(floor(q.x / 0.68 + 0.5), -2.0, 2.0);
    q.x -= id * 0.68 + 0.0;
    float top = 0.72;
    if (row == 0 && id > 1.5) top = -0.35;
    if (row == 1 && id > 0.5) top = id > 1.5 ? -0.6 : 0.15;
    d = min(d, pillar(q, top));
    if (top > 0.7) {
      d = min(d, rod(q - vec3(0.0, 0.76, 0.0), 0.05, 0.22));
      d = min(d, box(q - vec3(0.0, 0.84, 0.0), vec3(0.26, 0.04, 0.26), 0.01));
    }
  }
  float broken = 0.16 * noise(p * 4.0) + 0.05 * noise(p * 11.0);
  float roof = box(p - vec3(0.0, 0.99, 0.95), vec3(1.72, 0.11, 0.24), 0.01);
  vec3 q = p - vec3(0.0, 1.13, 0.95);
  float gable = max(max(abs(q.x) * 0.36 + q.y * 0.93 - 0.62, -q.y), abs(q.z) - 0.24);
  float inner = max(max(abs(q.x) * 0.36 + q.y * 0.93 - 0.5, 0.07 - q.y), 0.12 - q.z);
  gable = max(gable, -inner);
  roof = min(roof, gable);
  roof = max(roof, p.x - 0.95 + broken * 1.6 - (1.3 - p.y) * 0.3);
  d = min(d, roof);
  d = min(d, max(box(p - vec3(-0.6, 0.99, -0.95), vec3(1.1, 0.11, 0.24), 0.01), p.x - 0.2 + broken));
  vec3 s = p - vec3(1.55, 1.25 + lift, 0.95);
  s.xy *= turn(-0.45 + 0.1 * sin(time * 0.4));
  d = min(d, box(s, vec3(0.34, 0.12, 0.22), 0.02) + broken * 0.3);
  s = p - vec3(2.0, 0.55 + lift * 1.6, 0.7);
  s.xy *= turn(0.7 + time * 0.1);
  d = min(d, box(s, vec3(0.16, 0.13, 0.15), 0.02) + broken * 0.2);
  s = p - vec3(1.36, 0.2 + lift * 1.3, 0.95);
  s.xy *= turn(0.24 + 0.12 * sin(time * 0.6));
  d = min(d, rod(s, 0.2, 0.16) + broken * 0.2);
  return d;
}
${MARCH}
${SPECKS}
vec4 scene(vec2 uv) {
  vec3 from = vec3(0.0, -0.35 + look.y * 0.3, 7.2), ray = normalize(vec3(uv * 0.98, -2.6));
  float far = march(from, ray);
  vec2 sun = uv - vec2(0.62, 0.5);
  if (far < 0.0) return specks(uv, (exp(-length(sun) * 3.0) * (0.3 + bass * 0.5) + 0.7 * smoothstep(0.2, 0.19, length(sun))) * enter);
  vec3 p = from + ray * far, n = normal(p);
  float light = max(dot(n, normalize(vec3(0.75, 0.55, 0.42))), 0.0) * 0.95 + max(dot(n, vec3(-0.8, 0.1, 0.5)), 0.0) * 0.16 + 0.03;
  light *= 0.72 + 0.4 * noise(p * 8.0);
  light *= 0.55 + 0.45 * smoothstep(8.6, 5.6, far);
  light *= smoothstep(-2.7, -1.5, p.y);
  float rise = smoothstep(0.0, 0.3, enter * 1.5 - (p.y + 2.2) / 4.2 + 0.1 * hash(uv));
  return vec4(vec3(light * rise * (1.0 + bass * 0.35)), 1.0);
}`;

const AMPHORA = `
#define STEP 0.62
float side(float y) {
  float k = (y - 0.06) / 1.2;
  float r = 0.8 * pow(max(0.0, 1.0 - k * k), 0.62);
  r = max(r, 0.15 + 0.1 * smoothstep(0.7, 1.4, y));
  r = mix(r, 0.36, smoothstep(-1.22, -1.32, y));
  return r + 0.14 * smoothstep(1.26, 1.34, y);
}
float map(vec3 p) {
  p.y -= 0.03 * sin(time * 0.7) - 0.02;
  p.xz *= turn(0.5 * sin(time * 0.24) + look.x * 0.8);
  float r = length(p.xz);
  float d = max(r - side(p.y), abs(p.y - 0.02) - 1.44);
  d = max(d, -max(r - 0.24, 1.2 - p.y));
  vec3 m = vec3(abs(p.x), p.yz);
  float grip = limb(m, vec3(0.24, 1.12, 0.0), vec3(0.56, 1.2, 0.0), 0.055, 0.05);
  grip = smin(grip, limb(m, vec3(0.56, 1.2, 0.0), vec3(0.72, 0.98, 0.0), 0.05, 0.05), 0.05);
  grip = smin(grip, limb(m, vec3(0.72, 0.98, 0.0), vec3(0.6, 0.6, 0.0), 0.05, 0.065), 0.05);
  return smin(d, grip, 0.04);
}
${MARCH}
${SPECKS}
float key(vec2 c) {
  vec2 q = floor(fract(c) * 7.0);
  float line = step(q.y, 0.5) + step(5.5, q.y) * step(q.x, 5.5) + step(q.x, 0.5) + step(4.5, q.x) * step(q.x, 5.5) * step(1.5, q.y);
  line += step(1.5, q.y) * step(q.y, 2.5) * step(1.5, q.x) * step(q.x, 5.5) + step(1.5, q.x) * step(q.x, 2.5) * step(1.5, q.y) * step(q.y, 4.5);
  return min(line, 1.0);
}
vec4 scene(vec2 uv) {
  vec3 from = vec3(0.0, 0.5 + look.y * 0.4, 6.4), ray = normalize(vec3(uv * 0.96, -3.2));
  ray.yz *= turn(-0.075);
  float far = march(from, ray);
  if (far < 0.0) return specks(uv, exp(-abs(length(uv * vec2(1.0, 0.92)) - 1.0) * 5.0) * (0.04 + bass * 0.45) * enter);
  vec3 p = from + ray * far, n = normal(p);
  vec3 s = p;
  s.y -= 0.03 * sin(time * 0.7) - 0.02;
  s.xz *= turn(0.5 * sin(time * 0.24) + look.x * 0.8);
  float around = atan(s.z, s.x) / 6.2832 + 0.5, y = s.y;
  float clay = 1.0;
  if (length(s.xz) > side(y) - 0.03 && y < 1.2) {
    float drawn = 0.0;
    if (y > 0.5 && y < 0.78) drawn = 1.0 - key(vec2(around * 9.0, (y - 0.5) / 0.28));
    if (abs(y - 0.45) < 0.025 || abs(y + 0.36) < 0.025 || abs(y - 0.83) < 0.02) drawn = 1.0;
    if (y > -0.31 && y < 0.4) {
      vec2 w = vec2((fract(around * 5.0) - 0.5) * 1.3, (y - 0.045) / 0.71);
      float r = length(w);
      drawn = 1.0 - max(step(r, 0.44) * step(0.0, sin(atan(w.y, w.x) - r * 20.0 + 0.6)), step(abs(w.y + 0.43), 0.05));
    }
    if (y < -0.44) drawn = 1.0 - step(abs(fract(around * 14.0) - 0.5), 0.48 * smoothstep(-0.46, -1.1, y));
    if (y > 0.88 && y < 1.16) drawn = step(abs(fract(around * 10.0) - 0.5), 0.3);
    clay = 1.0 - drawn;
  }
  float light = max(dot(n, normalize(vec3(-0.42, 0.35, 0.84))), 0.0) * 1.05 + 0.06;
  float gloss = pow(max(dot(reflect(ray, n), normalize(vec3(-0.6, 0.45, 0.66))), 0.0), 22.0);
  light = light * mix(0.1, 1.0, clay) + gloss * 0.55 + pow(1.0 - max(dot(n, -ray), 0.0), 3.0) * (0.22 + bass * 0.6);
  light *= 0.88 + 0.2 * noise(s * 14.0);
  return vec4(vec3(light * smoothstep(0.0, 0.25, enter * 1.4 - (p.y + 1.5) / 3.2)), 1.0);
}`;

const HELMET = `
#define STEP 0.7
vec3 place(vec3 p) {
  p.y -= 0.04 * sin(time * 0.6) - 0.18;
  p.xz *= turn(-1.0 + 0.2 * sin(time * 0.19) + look.x * 0.5);
  p.yz *= turn(-0.04 + look.y * 0.12);
  return p;
}
float bowl(vec3 p) {
  float d = egg(p - vec3(0.0, 0.26, -0.08), vec3(0.72, 0.76, 0.9));
  return smin(d, egg(p - vec3(0.0, -0.46, 0.1), vec3(0.6, 0.98, 0.78)), 0.14);
}
float face(vec3 p) {
  float across = abs(p.x);
  vec2 e = vec2(across - 0.3, p.y - 0.04) * turn(0.2);
  float eye = (length(e / vec2(0.24, 0.13)) - 1.0) * 0.13;
  float mouth = max(across - 0.07 - 0.1 * smoothstep(-0.25, -1.1, p.y), p.y + 0.24);
  return max(min(eye, mouth), 0.1 - p.z);
}
float map(vec3 p) {
  p = place(p);
  float skin = bowl(p), open = face(p);
  float hem = -1.1 + 0.42 * smoothstep(0.25, -0.7, p.z);
  float d = max(max(skin, -open), hem - p.y);
  d = max(d, -(skin + 0.3 - step(0.02, open) * 0.2));
  d = min(d, max(max(abs(open - 0.03) - 0.035, abs(skin) - 0.035), hem - p.y));
  d = min(d, max(max(skin - 0.03, abs(hem + 0.05 - p.y) - 0.05), -open));
  vec2 c = vec2(p.z + 0.08, p.y - 0.18);
  float r = length(c), a = atan(c.y, c.x);
  float reach = a < -2.3 ? -1.0 : 0.72 - a;
  float tall = 0.6 + 0.05 * sin(a * 3.0 - time * 1.6) + bass * 0.18;
  float comb = max(abs(r - 0.86 - tall * 0.5) - tall * 0.5, abs(p.x) - 0.13);
  comb = max(comb, reach * 0.7) + 0.02 * sin(a * 40.0) * smoothstep(0.95, 1.05, r);
  return min(d, comb);
}
${MARCH}
${SPECKS}
vec4 scene(vec2 uv) {
  vec3 from = vec3(0.0, 0.1, 6.0), ray = normalize(vec3(uv, -2.75));
  float far = march(from, ray);
  if (far < 0.0) return specks(uv, exp(-length(uv - vec2(0.0, 0.1)) * 2.4) * (0.06 + bass * 0.4) * enter);
  vec3 p = from + ray * far, n = normal(p), q = place(p);
  float light = pow(max(dot(n, normalize(vec3(-0.35, 0.55, 0.75))), 0.0), 1.4) * 0.85 + 0.03;
  light += smoothstep(0.75, 0.97, dot(reflect(ray, n), normalize(vec3(-0.4, 0.6, 0.65)))) * 0.45;
  light += pow(1.0 - max(dot(n, -ray), 0.0), 2.6) * (0.25 + bass * 0.6);
  light *= 0.82 + 0.26 * noise(p * 6.0);
  light *= smoothstep(-0.16, -0.05, bowl(q));
  float r = length(vec2(q.z + 0.08, q.y - 0.18));
  if (r > 0.9 && bowl(q) > 0.03) light = r < 1.0 ? 0.95 : (0.12 + 0.8 * smoothstep(-0.5, 0.6, sin(atan(q.y - 0.18, q.z + 0.08) * 40.0))) * (0.55 + 0.5 * smoothstep(1.0, 1.5, r));
  float edge = face(q);
  if (bowl(q) > -0.06 && edge > 0.0 && edge < 0.06) light = max(light, 0.9);
  else if (abs(bowl(q)) < 0.06 && edge > 0.06 && edge < 0.12) light *= 0.25;
  return vec4(vec3(light * smoothstep(0.0, 0.3, enter * 1.5 - (p.y + 1.3) / 3.0)), 1.0);
}`;

const SKULL = `
#define STEP 0.76
float map(vec3 p) {
  p.y -= 0.04 * sin(time * 0.55) + 0.06;
  p.xz *= turn(-0.5 + 0.42 * sin(time * 0.2) + look.x * 0.5);
  p.yz *= turn(0.06 + look.y * 0.14);
  vec3 m = vec3(abs(p.x), p.yz);
  float d = egg(p - vec3(0.0, 0.34, -0.2), vec3(0.8, 0.76, 0.98));
  d = smin(d, egg(p - vec3(0.0, 0.06, 0.34), vec3(0.6, 0.56, 0.5)), 0.12);
  d = smin(d, limb(m, vec3(0.5, -0.12, 0.42), vec3(0.72, -0.06, -0.1), 0.1, 0.06), 0.06);
  d = smin(d, limb(m, vec3(0.42, -0.2, 0.55), vec3(0.22, -0.48, 0.62), 0.13, 0.1), 0.09);
  d = smin(d, box(p - vec3(0.0, -0.4, 0.52), vec3(0.28, 0.18, 0.22), 0.12), 0.1);
  d = smin(d, limb(m, vec3(0.08, 0.24, 0.8), vec3(0.46, 0.2, 0.62), 0.07, 0.07), 0.05);
  d = -smin(-d, egg(m - vec3(0.29, 0.02, 0.78), vec3(0.19, 0.17, 0.34)), 0.045);
  vec3 q = m - vec3(0.0, -0.2, 0.86);
  float nose = max(max(q.x * 0.9 + q.y * 0.42 - 0.06, -q.y - 0.11), abs(q.z) - 0.22);
  d = -smin(-d, nose, 0.03);
  d = -smin(-d, egg(m - vec3(0.8, 0.12, 0.06), vec3(0.14, 0.34, 0.36)), 0.12);
  float bite = 0.02 + 0.24 * bass + 0.02 * sin(time * 0.8);
  float arch = length(vec2(p.x * 1.05, p.z - 0.4));
  float gap = 0.022 * pow(abs(sin(atan(p.x, p.z - 0.4) * 9.0)), 0.25);
  d = min(d, max(abs(arch - 0.285) - 0.045, abs(p.y + 0.61) - 0.085) + 0.024 - gap + step(p.z, 0.4) * 0.2);
  vec3 j = p - vec3(0.0, -0.15, -0.1);
  j.yz *= turn(-bite);
  j += vec3(0.0, -0.15, -0.1);
  vec3 k = vec3(abs(j.x), j.yz);
  float low = max(abs(arch - 0.275) - 0.045, abs(j.y + 0.78) - 0.075) + 0.024 - gap + step(p.z, 0.4) * 0.2;
  float jaw = limb(k, vec3(0.56, -0.24, -0.04), vec3(0.5, -0.76, 0.06), 0.075, 0.1);
  jaw = smin(jaw, limb(k, vec3(0.5, -0.76, 0.06), vec3(0.14, -0.96, 0.62), 0.1, 0.12), 0.08);
  jaw = smin(jaw, egg(j - vec3(0.0, -0.95, 0.64), vec3(0.2, 0.11, 0.11)), 0.07);
  return min(d, min(low, jaw));
}
${MARCH}
${SPECKS}
vec4 scene(vec2 uv) {
  vec3 from = vec3(0.0, -0.12, 6.0), ray = normalize(vec3(uv, -3.2));
  float far = march(from, ray);
  if (far < 0.0) return specks(uv, exp(-abs(length(uv) - 0.9) * 6.0) * (0.03 + bass * 0.5) * enter);
  vec3 p = from + ray * far, n = normal(p);
  vec3 key = normalize(vec3(-0.42, 0.5, 0.8));
  float shade = clamp(map(p + key * 0.16) / 0.11, 0.0, 1.0);
  float light = max(dot(n, key), 0.0) * (0.25 + 0.75 * shade) + 0.03 + pow(1.0 - max(dot(n, -ray), 0.0), 3.0) * (0.14 + bass * 0.7);
  light *= 0.84 + 0.22 * noise(p * 10.0);
  return vec4(vec3(light * smoothstep(0.0, 0.3, enter * 1.5 - (p.y + 1.4) / 3.0)), 1.0);
}`;

// feathers laid over each other from the back to the front
const WINGS = `
${SPECKS}
vec2 bone(float s) { return mix(mix(vec2(0.07, -0.2), vec2(0.34, 0.86), s), mix(vec2(0.34, 0.86), vec2(1.12, 0.66), s), s); }
void feather(vec2 uv, vec2 at, float angle, float len, float wide, float bright, inout float light) {
  vec2 q = uv - at;
  float c = cos(angle), s = sin(angle);
  q = vec2(c * q.x + s * q.y, c * q.y - s * q.x);
  float t = q.x / len;
  if (t < 0.0 || t > 1.0) return;
  q.y += 0.1 * len * t * t;
  float half_ = wide * sqrt(min(1.0, t * 5.0)) * sqrt(max(0.0, 1.0 - pow(t, 7.0)));
  float k = q.y / half_;
  if (abs(k) > 1.0) return;
  float shade = 0.12 + 0.85 * smoothstep(-0.9, 0.7, k) - 0.8 * smoothstep(0.7, 1.0, abs(k));
  shade *= 0.12 + 1.0 * smoothstep(0.05, 0.75, t);
  light = clamp(shade * bright, 0.02, 1.0);
}
vec4 scene(vec2 uv) {
  uv = uv * 1.42 - look * vec2(0.05, 0.03) - vec2(0.0, 0.03 * sin(time * 0.6));
  vec2 p = vec2(abs(uv.x), uv.y + 0.04);
  float open = smoothstep(0.0, 1.0, enter);
  float beat = 0.05 * sin(time * 0.8) + bass * 0.17 - (1.0 - open) * 0.9;
  vec2 q = p - vec2(0.07, -0.2);
  q *= turn(beat);
  p = q + vec2(0.07, -0.2);
  float light = -1.0;
  for (int i = 0; i < 11; i++) {
    float s = 1.0 - float(i) / 10.0;
    feather(p, bone(s), mix(-1.72, -0.3, pow(s, 1.2)), mix(0.66, 1.12, s), 0.12, 0.95, light);
  }
  for (int i = 0; i < 10; i++) {
    float s = 0.97 - float(i) / 10.0;
    feather(p, bone(s), mix(-1.6, -0.4, s), mix(0.42, 0.68, s), 0.105, 1.05, light);
  }
  for (int i = 0; i < 10; i++) {
    float s = 1.0 - float(i) / 10.0;
    feather(p, bone(s) + vec2(0.0, 0.03), mix(-1.5, -0.5, s), mix(0.24, 0.38, s), 0.09, 1.15, light);
  }
  for (int i = 0; i < 11; i++) {
    float s = 1.0 - float(i) / 11.0;
    feather(p, bone(s) + vec2(-0.02, 0.08), mix(-1.3, -0.7, s), 0.19, 0.08, 1.3, light);
  }
  vec2 ring = (uv - vec2(0.0, 0.62 + 0.02 * sin(time))) / vec2(0.26, 0.075);
  float halo = smoothstep(0.24, 0.06, abs(length(ring) - 1.0));
  float glow = exp(-length(uv - vec2(0.0, 0.05)) * 3.4) * (0.24 + bass * 0.9);
  if (light < 0.0) return specks(uv, max(halo * 0.9, glow) * open);
  return vec4(vec3((light + glow * 0.35) * smoothstep(0.0, 0.4, enter)), 1.0);
}`;

export const FIGURES = { david: DAVID, temple: TEMPLE, amphora: AMPHORA, helmet: HELMET, wings: WINGS, skull: SKULL } as const;
