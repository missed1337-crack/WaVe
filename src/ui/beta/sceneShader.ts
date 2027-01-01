import { FIGURES, MARCH } from "./sceneFigures";

/** The figures made of dots. Each is a small 3D scene lit in a coarse grid; a second pass turns the light of every cell into a dot. */
export const SCENE_IDS = ["columns", "planet", "hands", "chrome", "statue", "petals", "david", "temple", "amphora", "helmet", "wings", "skull"] as const;
export type SceneId = (typeof SCENE_IDS)[number];

export const SCENE_VERTEX = `attribute vec2 position;
void main() { gl_Position = vec4(position, 0.0, 1.0); }`;

const HEAD = `precision highp float;
uniform vec2 size;
uniform float time;
uniform float bass;
uniform float high;
uniform vec2 look;
uniform float enter;

float hash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
float hash3(vec3 p) { return fract(sin(dot(p, vec3(41.3, 289.1, 117.7))) * 43758.5453); }
float noise(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash3(i), hash3(i + vec3(1,0,0)), f.x), mix(hash3(i + vec3(0,1,0)), hash3(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(hash3(i + vec3(0,0,1)), hash3(i + vec3(1,0,1)), f.x), mix(hash3(i + vec3(0,1,1)), hash3(i + vec3(1,1,1)), f.x), f.y), f.z);
}
mat2 turn(float a) { float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }
float smin(float a, float b, float k) { float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0); return mix(b, a, h) - k * h * (1.0 - h); }
float sphere(vec3 p, float r) { return length(p) - r; }
float egg(vec3 p, vec3 r) { float k = length(p / r); return (k - 1.0) * min(min(r.x, r.y), r.z); }
float box(vec3 p, vec3 b, float r) { vec3 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, max(q.y, q.z)), 0.0) - r; }
float rod(vec3 p, float h, float r) { vec2 d = vec2(length(p.xz) - r, abs(p.y) - h); return min(max(d.x, d.y), 0.0) + length(max(d, 0.0)); }
float torus(vec3 p, float R, float r) { return length(vec2(length(p.xz) - R, p.y)) - r; }
float limb(vec3 p, vec3 a, vec3 b, float ra, float rb) { vec3 q = p - a, d = b - a; float h = clamp(dot(q, d) / dot(d, d), 0.0, 1.0); return length(q - d * h) - mix(ra, rb, h); }
`;

const COLUMNS = `
#define STEP 0.8
float column(vec3 p, float top) {
  float around = atan(p.z, p.x);
  float shaft = rod(p - vec3(0.0, top * 0.5 - 1.6, 0.0), top * 0.5 + 1.25, 0.36 - 0.02 * (p.y + 1.6)) + 0.028 * pow(abs(sin(around * 9.0)), 0.7);
  float foot = -2.72;
  float d = shaft;
  d = min(d, torus(p - vec3(0.0, foot, 0.0), 0.4, 0.085));
  d = min(d, torus(p - vec3(0.0, foot - 0.17, 0.0), 0.46, 0.1));
  d = min(d, box(p - vec3(0.0, foot - 0.36, 0.0), vec3(0.62, 0.1, 0.62), 0.02));
  vec3 q = p - vec3(0.0, top - 0.22, 0.0);
  d = min(d, torus(q, 0.35, 0.05));
  float bell = rod(q - vec3(0.0, 0.3, 0.0), 0.26, 0.36 + 0.16 * clamp(q.y + 0.1, 0.0, 0.7));
  bell += 0.05 * sin(around * 8.0) * sin(q.y * 17.0);
  d = min(d, bell);
  vec3 v = vec3(abs(q.x) - 0.47, q.y - 0.42, abs(q.z) - 0.26);
  float curl = max(length(v.xy) - 0.17, abs(v.z) - 0.16) + 0.02 * sin(length(v.xy) * 70.0 - atan(v.y, v.x));
  d = min(d, curl);
  d = min(d, box(q - vec3(0.0, 0.64, 0.0), vec3(0.62, 0.075, 0.5), 0.02));
  return d;
}
float map(vec3 p) {
  float d = column(p - vec3(-1.75, 0.0, 0.2), 2.6);
  vec3 q = p - vec3(0.15, 0.0, -1.5);
  d = min(d, column(q, 1.5 + 0.0));
  d = min(d, column(p - vec3(1.95, 0.0, 0.1), 2.6));
  return d;
}
${MARCH}
vec4 scene(vec2 uv) {
  vec3 from = vec3(look.x * 0.7 + 0.25 * sin(time * 0.16), 0.1 + look.y * 0.35, 6.2);
  vec3 ray = normalize(vec3(uv * 0.86, -1.72));
  ray.xz *= turn(-from.x * 0.13);
  float far = march(from, ray);
  if (far < 0.0) {
    vec2 g = floor(uv * 26.0 + vec2(0.0, -time * 0.5));
    return vec4(1.0) * step(0.985, hash(g)) * 0.4 * (0.4 + high);
  }
  vec3 p = from + ray * far, n = normal(p);
  vec3 key = normalize(vec3(-0.9 + 0.35 * sin(time * 0.23), 0.35, 0.55));
  float light = max(dot(n, key), 0.0) * 0.95 + 0.05 + pow(1.0 - abs(n.z), 3.0) * 0.18;
  light *= 0.72 + 0.28 * noise(p * 9.0);
  light *= smoothstep(9.8, 5.0, far) * 0.6 + 0.4;
  float rise = smoothstep(0.0, 0.25, enter * 1.35 - (p.y + 3.2) / 6.4 + 0.12 * hash(uv));
  return vec4(vec3(light * (0.86 + bass * 0.7)) * rise, 1.0);
}`;

const PLANET = `
vec4 scene(vec2 uv) {
  float light = 0.0, tint = 0.0;
  vec2 at = uv - look * vec2(0.05, 0.04);
  float r = 0.62 + bass * 0.035;
  float d = length(at);
  vec2 cell = floor(uv * 34.0);
  float star = step(0.982, hash(cell)) * (0.35 + 0.65 * abs(sin(time * (0.4 + hash(cell + 3.0)) + hash(cell) * 40.0)));
  light = star * 0.8;
  for (int i = 0; i < 4; i++) {
    float k = float(i);
    float life = fract(time * 0.09 + k * 0.27);
    float x = (hash(vec2(k, floor(time * 0.09 + k * 0.27))) - 0.5) * 3.2;
    vec2 m = uv - vec2(x, 1.5 - life * 3.2);
    light = max(light, step(abs(m.x), 0.014) * smoothstep(0.55, 0.0, m.y) * step(0.0, m.y) * 0.8);
  }
  float halo = exp(-max(d - r, 0.0) * 5.5) * (0.22 + bass * 0.5);
  light = max(light, halo * step(r, d));
  if (d < r) {
    vec3 n = vec3(at / r, sqrt(max(0.0, 1.0 - d * d / (r * r))));
    vec3 s = n;
    s.xy *= turn(-0.42);
    s.xz *= turn(time * 0.13);
    float bands = 0.5 + 0.5 * sin(s.y * 15.0 + noise(s * 3.2) * 5.0);
    float ground = mix(0.62, 1.0, bands) * (0.72 + 0.4 * noise(s * 7.0));
    vec3 key = normalize(vec3(-0.6 + 0.2 * sin(time * 0.2), 0.75, 0.45));
    light = (max(dot(n, key), 0.0) * 1.05 + 0.025) * ground + pow(1.0 - n.z, 4.0) * 0.3;
    tint = 0.35;
  }
  vec2 q = at;
  q *= turn(-0.36 + 0.03 * sin(time * 0.3));
  q.y /= 0.21 + look.y * 0.05;
  float ring = length(q);
  float dust = smoothstep(0.86, 0.9, ring) * smoothstep(1.36, 1.3, ring) * (1.0 - 0.85 * smoothstep(0.02, 0.0, abs(ring - 1.1) - 0.015));
  float back = step(0.0, q.y) * step(d, r);
  float spin = 0.55 + 0.45 * noise(vec3(ring * 22.0, atan(q.y, q.x) * 3.0 + time * 0.5, 0.0));
  light = mix(light, spin * (0.62 + high * 0.6), dust * (1.0 - back) * 0.92);
  vec2 moon = at - vec2(cos(time * 0.21) * 1.45, 0.62 + sin(time * 0.21) * 0.2);
  float md = length(moon);
  if (md < 0.1) light = max(0.06, dot(normalize(vec3(moon, sqrt(0.01 - md * md))), normalize(vec3(-0.6, 0.7, 0.5))));
  light *= smoothstep(0.0, 0.4, enter * 1.6 - d * 0.6);
  return vec4(vec3(light), 1.0 - tint);
}`;

const HANDS = `
#define STEP 0.85
float finger(vec3 p, vec3 a, vec3 b, vec3 c, vec3 d, float r) {
  return smin(smin(limb(p, a, b, r, r * 0.93), limb(p, b, c, r * 0.93, r * 0.82), 0.03), limb(p, c, d, r * 0.82, r * 0.62), 0.03);
}
float hand(vec3 p, float curl) {
  float d = limb(p, vec3(-3.4, -0.55, 0.0), vec3(-0.12, 0.0, 0.0), 0.44, 0.235);
  d = smin(d, box(p - vec3(0.36, -0.01, 0.0), vec3(0.44, 0.33, 0.15), 0.14), 0.16);
  d = smin(d, limb(p, vec3(0.1, -0.2, 0.08), vec3(0.42, -0.3, 0.14), 0.17, 0.13), 0.12);
  d = smin(d, finger(p, vec3(0.7, 0.24, 0.0), vec3(1.12, 0.3, 0.02), vec3(1.43, 0.25 - curl * 0.05, 0.0), vec3(1.68, 0.16 - curl * 0.12, -0.02), 0.092), 0.06);
  d = smin(d, finger(p, vec3(0.74, 0.08, 0.02), vec3(1.14, 0.06, 0.1), vec3(1.42, -0.1 - curl * 0.12, 0.08), vec3(1.55, -0.28 - curl * 0.12, 0.04), 0.096), 0.05);
  d = smin(d, finger(p, vec3(0.72, -0.08, 0.02), vec3(1.06, -0.16, 0.12), vec3(1.26, -0.36 - curl * 0.1, 0.1), vec3(1.3, -0.55 - curl * 0.06, 0.04), 0.09), 0.05);
  d = smin(d, finger(p, vec3(0.66, -0.22, 0.0), vec3(0.92, -0.36, 0.1), vec3(1.05, -0.54, 0.1), vec3(1.06, -0.7, 0.05), 0.076), 0.05);
  d = smin(d, finger(p, vec3(0.2, 0.18, 0.1), vec3(0.55, 0.4, 0.26), vec3(0.85, 0.47, 0.3), vec3(1.08, 0.44, 0.29), 0.1), 0.09);
  return d;
}
float map(vec3 p) {
  float reach = 0.13 * sin(time * 0.5) + (1.0 - enter) * 1.6 - bass * 0.1;
  vec3 a = p - vec3(-1.86 - reach, -0.12 + 0.06 * sin(time * 0.7), 0.0);
  a.xy *= turn(-0.1);
  a.yz *= turn(0.5 + 0.08 * sin(time * 0.4));
  vec3 b = p - vec3(1.86 + reach, 0.16 + 0.06 * cos(time * 0.6), 0.0);
  b.x = -b.x;
  b.xy *= turn(0.12);
  b.yz *= turn(0.3 + 0.08 * cos(time * 0.45));
  return min(hand(a, 0.3), hand(b, 1.1));
}
${MARCH}
vec4 scene(vec2 uv) {
  vec3 from = vec3(look.x * 0.5, look.y * 0.4, 6.0);
  vec3 ray = normalize(vec3(uv * 0.88, -2.35));
  ray.xz *= turn(-from.x * 0.15);
  float spark = exp(-length(uv - vec2(0.0, 0.05)) * (9.0 - bass * 5.0)) * (0.35 + bass * 1.2) * enter;
  float far = march(from, ray);
  if (far < 0.0) return vec4(vec3(spark), 1.0);
  vec3 p = from + ray * far, n = normal(p);
  float light = max(dot(n, normalize(vec3(-0.25, 0.85, 0.55))), 0.0) * 0.95 + max(dot(n, normalize(vec3(-p.x, 0.0, 0.4))), 0.0) * (0.12 + bass * 0.5) + 0.05;
  light *= 0.82 + 0.25 * noise(p * 11.0);
  light *= smoothstep(5.0, 2.6, abs(p.x));
  return vec4(vec3(light + spark * 0.4), 1.0);
}`;

const CHROME = `
#define STEP 0.9
float map(vec3 p) {
  vec3 q = p - vec3(0.15, -0.1 + 0.08 * sin(time * 0.6), 0.0);
  q.xy *= turn(0.7 + 0.12 * sin(time * 0.31) + look.x * 0.3);
  q.yz *= turn(1.05 + time * 0.22);
  float d = torus(q, 1.05, 0.33 + bass * 0.06 + 0.012 * sin(atan(q.z, q.x) * 6.0 + time * 2.0) * high * 4.0);
  d = smin(d, sphere(p - vec3(-1.75, 0.95 + 0.14 * sin(time * 0.8), 0.3), 0.36 + bass * 0.05), 0.12);
  d = smin(d, sphere(p - vec3(1.95, 0.85 + 0.16 * cos(time * 0.7), -0.4), 0.52), 0.12);
  d = min(d, sphere(p - vec3(1.75 + 0.1 * sin(time * 0.5), -1.15, 0.5), 0.24 + bass * 0.05));
  d = min(d, sphere(p - vec3(-1.45, -1.12 + 0.1 * cos(time * 0.9), -0.2), 0.3));
  return d;
}
${MARCH}
float room(vec3 r) {
  float lamp = smoothstep(0.55, 0.95, r.y) * 0.9 + smoothstep(0.72, 0.97, dot(r, normalize(vec3(-0.9, 0.2, 0.5)))) * 1.1;
  lamp += smoothstep(0.08, 0.0, abs(r.y + 0.12 + 0.12 * sin(r.x * 3.0))) * 0.65;
  return lamp + 0.22 + 0.2 * r.y + 0.3 * noise(r * 3.0 + time * 0.1);
}
vec4 scene(vec2 uv) {
  vec3 from = vec3(0.0, 0.0, 6.0), ray = normalize(vec3(uv * 0.86, -1.85));
  float far = march(from, ray);
  if (far < 0.0) return vec4(vec3(exp(-abs(length(uv) - 0.2) * 3.0) * 0.07 * (1.0 + bass * 5.0)), 1.0);
  vec3 p = from + ray * far, n = normal(p);
  float shine = pow(1.0 - max(dot(n, -ray), 0.0), 2.5);
  float light = room(reflect(ray, n)) * (0.72 + shine * 0.6) + shine * 0.35 + 0.02;
  light *= smoothstep(0.0, 0.5, enter * 1.8 - length(uv) * 0.7);
  return vec4(vec3(light), 1.0);
}`;

const STATUE = `
#define STEP 0.75
float map(vec3 p) {
  p.y += 0.12;
  vec3 b = p;
  p.xz *= turn(-0.62 + 0.4 * sin(time * 0.2) + look.x * 0.5);
  p.yz *= turn(-0.14 + look.y * 0.12);
  float d = egg(p - vec3(0.0, 0.92, -0.06), vec3(0.52, 0.6, 0.62));
  d = smin(d, egg(p - vec3(0.0, 0.6, 0.2), vec3(0.37, 0.5, 0.4)), 0.12);
  d = smin(d, egg(p - vec3(0.0, 0.24, 0.42), vec3(0.17, 0.13, 0.14)), 0.12);
  d = smin(d, limb(p, vec3(0.0, 0.86, 0.58), vec3(0.0, 0.58, 0.74), 0.05, 0.085), 0.06);
  d = smin(d, limb(vec3(abs(p.x), p.yz), vec3(0.06, 0.88, 0.56), vec3(0.3, 0.86, 0.44), 0.05, 0.05), 0.07);
  float eye = egg(vec3(abs(p.x) - 0.17, p.y - 0.75, p.z - 0.56), vec3(0.11, 0.07, 0.08));
  d = -smin(-d, eye, 0.05);
  d = smin(d, sphere(vec3(abs(p.x) - 0.17, p.y - 0.75, p.z - 0.475), 0.075), 0.015);
  d = smin(d, limb(vec3(abs(p.x), p.yz), vec3(0.0, 0.445, 0.605), vec3(0.11, 0.43, 0.54), 0.04, 0.02), 0.03);
  d = smin(d, limb(vec3(abs(p.x), p.yz), vec3(0.0, 0.375, 0.59), vec3(0.08, 0.385, 0.54), 0.045, 0.02), 0.03);
  float curls = egg(p - vec3(0.0, 1.05, -0.12), vec3(0.6, 0.6, 0.66)) + 0.06 * sin(p.x * 15.0 + sin(p.y * 9.0) * 1.6) * sin(p.y * 13.0 + p.z * 6.0) * sin(p.z * 13.0);
  curls = max(curls, 0.8 * (p.z * 0.75 - (p.y - 0.78) * 0.62 - 0.12));
  d = smin(d, curls, 0.03);
  d = smin(d, egg(p - vec3(0.0, 0.92, -0.78), vec3(0.24, 0.24, 0.24)) + 0.03 * sin(p.y * 22.0 + p.x * 12.0), 0.08);
  d = smin(d, limb(p, vec3(0.0, 0.3, -0.05), vec3(0.0, -0.5, -0.14), 0.27, 0.32), 0.12);
  b.xz *= turn(0.35 + 0.2 * sin(time * 0.2));
  d = smin(d, egg(b - vec3(0.0, -1.22, -0.1), vec3(1.22, 0.72, 0.56)), 0.28);
  return d;
}
${MARCH}
vec4 scene(vec2 uv) {
  uv = uv * 1.12 + vec2(0.0, 0.06);
  vec3 from = vec3(0.0, 0.15, 6.0), ray = normalize(vec3(uv * 0.8, -2.25));
  vec2 c = uv - vec2(0.08 - look.x * 0.06, 0.24);
  float round = length(c), angle = atan(c.y, c.x);
  float drawn = step(fract(angle / 6.2832 + 0.3), enter * 1.05);
  float halo = smoothstep(0.055, 0.02, abs(round - 0.82 - bass * 0.03)) * drawn;
  float glow = exp(-abs(round - 0.82) * 7.0) * (0.24 + bass * 0.5) * drawn;
  float far = march(from, ray);
  if (far < 0.0) return vec4(vec3(max(halo, glow)), 0.0 + step(halo, 0.1) * 0.6);
  vec3 p = from + ray * far, n = normal(p);
  float rim = pow(1.0 - max(dot(n, -ray), 0.0), 2.2);
  float light = max(dot(n, normalize(vec3(-0.75, 0.5, 0.5))), 0.0) * 0.92 + rim * (0.22 + bass * 0.5) + 0.03;
  light *= 0.86 + 0.2 * noise(p * 13.0);
  light *= smoothstep(-1.75, -0.6, p.y) * smoothstep(0.1, 0.7, enter);
  return vec4(vec3(light), 1.0);
}`;

const PETALS = `
vec4 scene(vec2 uv) {
  float light = 0.0, tint = 0.0;
  for (int i = 0; i < 34; i++) {
    float k = float(i), speed = 0.05 + 0.06 * hash(vec2(k, 1.0));
    float life = fract(time * speed + hash(vec2(k, 2.0)));
    float deep = hash(vec2(k, 3.0));
    float wide = mix(0.06, 0.2, deep * deep);
    vec2 at = vec2((hash(vec2(k, 4.0)) - 0.5) * 3.8 + sin(time * 0.6 + k) * 0.22 + look.x * deep * 0.3, mix(1.4, -1.4, life));
    at += normalize(at + 0.001) * bass * 0.16 * deep;
    vec2 q = (uv - at) / wide;
    if (dot(q, q) > 2.2) continue;
    q *= turn(k * 2.4 + time * (0.5 + deep) * (hash(vec2(k, 5.0)) - 0.5) * 2.0);
    float flip = sin(time * (0.7 + deep) + k * 3.0);
    q.y /= 0.28 + 0.72 * abs(flip);
    float shape = length(q * vec2(1.0 + 0.35 * q.y, 1.0)) + 0.12 * smoothstep(0.3, 0.0, abs(q.x)) * step(0.0, q.y);
    if (shape > 1.0) continue;
    float shade = 0.45 + 0.4 * flip * q.x + 0.3 * (1.0 - shape) + 0.12 * sin(q.x * 14.0);
    light = max(shade * mix(0.45, 1.15, deep), 0.07);
    tint = 1.0;
  }
  return vec4(vec3(light * smoothstep(0.0, 0.6, enter)), 1.0 - tint);
}`;

export const SCENE_BODY: Record<SceneId, string> = {
  columns: COLUMNS,
  planet: PLANET,
  hands: HANDS,
  chrome: CHROME,
  statue: STATUE,
  petals: PETALS,
  ...FIGURES,
};

/** The first pass: the light of every cell. The swarm uses it too. */
export const sceneLight = (body: string) =>
  `${HEAD}${body}
void main() {
  vec2 uv = (gl_FragCoord.xy * 2.0 - size) / size.y;
  vec4 c = scene(uv * ZOOM);
  gl_FragColor = vec4(clamp(c.rgb, 0.0, 1.0), clamp(c.a, 0.0, 1.0));
}`
    .replace("ZOOM", "zoom")
    .replace("uniform float enter;", "uniform float enter;\nuniform float zoom;");

// ordered dithering: a cell is lit when its light passes the threshold of its place in the pattern
const DOTS = `precision highp float;
uniform sampler2D light;
uniform vec2 grid;
uniform float cell;
uniform float time;
uniform float bass;
uniform vec3 ink;
uniform vec3 accent;
uniform float mono;

float bayer2(vec2 a) { a = floor(a); return fract(a.x / 2.0 + a.y * a.y * 0.75); }
float bayer4(vec2 a) { return bayer2(a * 0.5) * 0.25 + bayer2(a); }
float bayer8(vec2 a) { return bayer4(a * 0.5) * 0.25 + bayer2(a); }

void main() {
  vec2 at = floor(gl_FragCoord.xy / cell);
  vec4 seen = texture2D(light, (at + 0.5) / grid);
  float bright = pow(seen.r, 0.85);
  float on = step(bayer8(at) * 0.94 + 0.045, bright);
  vec2 inside = fract(gl_FragCoord.xy / cell) - 0.5;
  float radius = mix(0.27, 0.46, bright) + bass * 0.05;
  float dot_ = 1.0 - smoothstep(radius - 0.9 / cell, radius + 0.35 / cell, length(inside));
  vec3 tone = mix(accent, ink, mix(seen.a, 1.0, mono) * (1.0 - bass * 0.35 * bright));
  float alpha = dot_ * on * mix(0.55, 1.0, bright);
  gl_FragColor = vec4(tone * alpha, alpha);
}`;

export interface SceneFrame {
  time: number;
  bass: number;
  high: number;
  /** Where the pointer is, -1 to 1 on both axes. */
  look: readonly [number, number];
  /** 0 to 1 while the figure appears. */
  enter: number;
}

export interface SceneRenderer {
  resize(width: number, height: number, cell: number): void;
  colours(ink: readonly number[], accent: readonly number[]): void;
  draw(frame: SceneFrame): void;
  dispose(): void;
}

function build(gl: WebGLRenderingContext, fragment: string): WebGLProgram | null {
  const program = gl.createProgram();
  for (const [type, source] of [
    [gl.VERTEX_SHADER, SCENE_VERTEX],
    [gl.FRAGMENT_SHADER, fragment],
  ] as const) {
    const shader = gl.createShader(type);
    if (!shader) return null;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.bindAttribLocation(program, 0, "position");
  gl.linkProgram(program);
  return gl.getProgramParameter(program, gl.LINK_STATUS) ? program : null;
}

/** What has to fit when the place is higher than wide, in halves of its width. */
export const SCENE_WIDE: Record<SceneId, number> = {
  columns: 1.5,
  planet: 1.45,
  hands: 1.25,
  chrome: 1.3,
  statue: 1.0,
  petals: 1,
  david: 0.95,
  temple: 1.4,
  amphora: 0.95,
  helmet: 1.0,
  wings: 1.35,
  skull: 0.95,
};

export function createSceneRenderer(canvas: HTMLCanvasElement, id: SceneId): SceneRenderer | null {
  const gl = canvas.getContext("webgl", { antialias: false, alpha: true, premultipliedAlpha: true, depth: false, powerPreference: "low-power" });
  if (!gl) return null;
  const lit = build(gl, sceneLight(SCENE_BODY[id]));
  const dots = build(gl, DOTS);
  if (!lit || !dots) return null;
  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  const picture = gl.createTexture();
  const target = gl.createFramebuffer();
  let [gridX, gridY] = [1, 1];
  const set = (program: WebGLProgram, name: string, ...values: number[]) => {
    const at = gl.getUniformLocation(program, name);
    if (values.length === 1) gl.uniform1f(at, values[0]);
    else if (values.length === 2) gl.uniform2f(at, values[0], values[1]);
    else gl.uniform3f(at, values[0], values[1], values[2]);
  };
  return {
    resize(width, height, cell) {
      canvas.width = width;
      canvas.height = height;
      gridX = Math.max(1, Math.ceil(width / cell));
      gridY = Math.max(1, Math.ceil(height / cell));
      gl.bindTexture(gl.TEXTURE_2D, picture);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gridX, gridY, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      for (const side of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, side, gl.CLAMP_TO_EDGE);
      for (const way of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, way, gl.NEAREST);
      gl.bindFramebuffer(gl.FRAMEBUFFER, target);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, picture, 0);
      gl.useProgram(lit);
      set(lit, "size", gridX, gridY);
      set(lit, "zoom", Math.max(1, (SCENE_WIDE[id] * gridY) / gridX));
      gl.useProgram(dots);
      set(dots, "grid", gridX, gridY);
      set(dots, "cell", cell);
    },
    colours(ink, accent) {
      gl.useProgram(dots);
      set(dots, "ink", ink[0], ink[1], ink[2]);
      set(dots, "accent", accent[0], accent[1], accent[2]);
    },
    draw({ time, bass, high, look, enter }) {
      gl.bindTexture(gl.TEXTURE_2D, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, target);
      gl.viewport(0, 0, gridX, gridY);
      gl.useProgram(lit);
      set(lit, "time", time);
      set(lit, "bass", bass);
      set(lit, "high", high);
      set(lit, "look", look[0], look[1]);
      set(lit, "enter", enter);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.bindTexture(gl.TEXTURE_2D, picture);
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.useProgram(dots);
      set(dots, "bass", bass);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    dispose() {
      gl.deleteTexture(picture);
      gl.deleteFramebuffer(target);
      gl.deleteBuffer(buffer);
      gl.deleteProgram(lit);
      gl.deleteProgram(dots);
    },
  };
}
