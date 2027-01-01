// The swarm: every grain has a place and a speed of its own and is pulled to its cell of the picture that is shown now.
// Two passes a frame: STEP moves the grains (the results stay on the graphics card), DRAW puts them on the page.

const COMMON = `#version 300 es
precision highp float;
precision highp sampler2D;
float rand(float n) { return fract(sin(n * 12.9898) * 43758.5453); }
float hash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float bayer2(vec2 a) { a = floor(a); return fract(a.x / 2.0 + a.y * a.y * 0.75); }
float bayer4(vec2 a) { return bayer2(a * 0.5) * 0.25 + bayer2(a); }
float bayer8(vec2 a) { return bayer4(a * 0.5) * 0.25 + bayer2(a); }
`;

export const STEP_VERTEX = `${COMMON}
layout(location = 0) in vec4 body;   // place and speed, pixels of the page
layout(location = 1) in vec4 paint;  // colour and size
out vec4 nextBody;
out vec4 nextPaint;

uniform sampler2D picture;
uniform vec4 box;        // where the picture lies
uniform vec2 grid;       // its cells
uniform float moving;    // 1 for a scene lit every frame, 0 for a still coloured picture
uniform float strength;  // 0 to 1, how much of it is seen
uniform float corner;    // rounding of a still picture, share of its side
uniform float relief;    // how far light cells stand out, pixels
uniform float hollow;    // 1: dark cells of a still picture are empty, the others are ink
uniform vec2 lean;       // turn of the relief
uniform vec3 ink;
uniform vec3 accent;
uniform vec2 shift;      // the page was scrolled by this
uniform vec2 view;
uniform vec4 pointer;    // place, push, reach
uniform vec4 blow;       // place, age in seconds, force
uniform float since;     // seconds since the picture was changed
uniform float burst;     // 1: the old picture bursts before the new one gathers
uniform float calm;      // 1: no flight, everything is at its place at once
uniform float time;
uniform float seconds;
uniform float bass;
uniform float kick;

void main() {
  float id = float(gl_VertexID);
  float lot = rand(id + 1.0), other = rand(id * 1.7 + 3.0);
  vec2 cell = vec2(mod(id, grid.x), floor(id / grid.x));
  float inside = step(cell.y, grid.y - 0.5);
  vec2 part = (cell + 0.5) / grid;
  float side = box.z / grid.x;

  vec4 seen = texture(picture, moving > 0.5 ? vec2(part.x, 1.0 - part.y) : part);
  float light = dot(seen.rgb, vec3(0.3, 0.59, 0.11));
  float size;
  vec3 colour;
  if (moving > 0.5) {
    // the lower edge of a figure falls apart into dots
    float bright = pow(seen.r, 0.85) * (1.0 - smoothstep(0.8, 1.0, part.y));
    float on = step(bayer8(vec2(cell.x, grid.y - 1.0 - cell.y)) * 0.94 + 0.045, bright);
    size = side * 2.0 * (mix(0.27, 0.46, bright) + bass * 0.05) * on;
    colour = mix(accent, ink, seen.a * (1.0 - bass * 0.35 * bright)) * mix(0.62, 1.0, bright);
  } else {
    // a still picture is rounded by leaving its corners empty
    vec2 q = abs(part - 0.5) - 0.5 + corner;
    float outside = length(max(q, 0.0)) - corner;
    size = side * mix(0.62, 1.12, pow(light, 0.6)) * step(outside, 0.0);
    size *= mix(1.0, 0.84 * smoothstep(0.12, 0.6, light), hollow);
    colour = mix(seen.rgb * 1.06 + 0.02, ink, hollow);
  }
  size *= inside * strength;

  vec2 half_ = box.zw * 0.5;
  vec3 at = vec3((part - 0.5) * box.zw, (light - 0.35) * relief * (1.0 + kick * 0.9));
  if (relief > 0.0) {
    float a = lean.x, b = lean.y;
    at.xz = vec2(at.x * cos(a) + at.z * sin(a), -at.x * sin(a) + at.z * cos(a));
    at.yz = vec2(at.y * cos(b) - at.z * sin(b), at.y * sin(b) + at.z * cos(b));
    float far = 1100.0 / (1100.0 - at.z);
    at.xy *= far;
    size *= far;
  }
  vec2 goal = box.xy + half_ + at.xy;

  vec2 p = body.xy + shift, v = body.zw;
  vec2 way = goal - p;
  float far = length(way);

  // the change runs over the swarm like a wave from the place that was pressed
  float wait = length(p - blow.xy) / 3200.0 + lot * 0.16 + burst * mix(0.16, 0.34, other);
  float called = max(calm, smoothstep(wait, wait + 0.22, since));
  float stiff = mix(46.0, 128.0, other) * called;
  float drag = 2.0 * sqrt(max(stiff, 6.0)) * mix(0.62, 0.86, lot);
  vec2 force = way * stiff - v * drag;

  // on the way the grains are carried by the air
  float loose = smoothstep(24.0, 260.0, far) * (1.0 - calm);
  float turn = noise(p * 0.0042 + vec2(time * 0.12, lot * 0.7)) * 12.566;
  force += vec2(cos(turn), sin(turn)) * loose * 5200.0 * (0.5 + lot);
  force += vec2(-way.y, way.x) * loose * stiff * 0.34;

  // the pointer parts them
  vec2 off = p - pointer.xy;
  float near = exp(-dot(off, off) / (2.0 * pointer.w * pointer.w));
  force += off / max(length(off), 1.0) * near * pointer.z * 9000.0;

  // a press sends a ring through them
  vec2 out_ = p - blow.xy;
  float reach = length(out_);
  float edge = (reach - blow.z * 1500.0) / 80.0;
  force += out_ / max(reach, 1.0) * exp(-edge * edge) * blow.w * exp(-blow.z * 2.6) * 16000.0;

  // and a drum pushes them from the middle
  vec2 mid = p - box.xy - half_;

  // one cover bursts like glass and whirls about before the next lies down
  float torn = burst * (1.0 - smoothstep(0.05, 0.3, since));
  force += (mid / max(length(mid), 1.0) * mix(0.25, 1.5, lot) + vec2(-mid.y, mid.x) / max(length(mid), 1.0) * mix(-0.2, 0.9, other)) * torn * 15000.0;
  v.y += burst * smoothstep(0.1, 0.4, since) * (1.0 - called) * 900.0 * seconds;

  force += mid / max(length(half_), 1.0) * kick * mix(900.0, 2600.0, lot) * called;

  v += force * seconds;
  v = clamp(v, vec2(-5200.0), vec2(5200.0));
  p += v * seconds;
  if (calm > 0.5) { p = goal; v = vec2(0.0); }
  nextBody = vec4(p, v);

  float quick = mix(1.0 - exp(-seconds * mix(5.0, 11.0, other)), 1.0, max(calm, step(far, 1.5) * moving));
  quick *= max(called, 0.25);
  // a grain on its way is seen even if its new cell is empty
  float flying = clamp(length(v) / 2200.0, 0.0, 0.5) * side * strength * step(0.02, paint.a + size);
  nextPaint = vec4(mix(paint.rgb, colour, quick), mix(paint.a, max(size, flying), quick));
}`;

export const STEP_FRAGMENT = `#version 300 es
precision mediump float;
out vec4 none;
void main() { none = vec4(0.0); }`;

export const DRAW_VERTEX = `#version 300 es
precision highp float;
layout(location = 0) in vec4 body;
layout(location = 1) in vec4 paint;
uniform vec2 view;
uniform float ratio;
uniform float alpha;
out vec3 colour;
out vec3 trail;
out float shown;
void main() {
  float pace = length(body.zw);
  float stretch = min(pace * 0.011, 26.0) * step(260.0, pace);
  float size = paint.a;
  gl_Position = vec4(body.xy / view * vec2(2.0, -2.0) + vec2(-1.0, 1.0), 0.0, 1.0);
  if (size < 0.12) gl_Position = vec4(3.0, 3.0, 0.0, 1.0);
  gl_PointSize = (size + stretch) * ratio + 1.0;
  colour = paint.rgb;
  shown = alpha * min(1.0, size * ratio) * mix(1.0, 0.72, min(1.0, stretch / 20.0));
  trail = vec3(pace > 0.0 ? body.zw / max(pace, 0.001) : vec2(1.0, 0.0), size / max(size + stretch, 0.001));
}`;

export const DRAW_FRAGMENT = `#version 300 es
precision highp float;
in vec3 colour;
in vec3 trail;
in float shown;
uniform float ratio;
out vec4 pixel;
void main() {
  // a round grain, drawn out along its way while it flies
  vec2 at = gl_PointCoord * 2.0 - 1.0;
  float along = dot(at, trail.xy);
  float across = dot(at, vec2(-trail.y, trail.x));
  float body = trail.z;
  float gap = length(vec2(max(abs(along) - (1.0 - body), 0.0), across)) - body;
  float soft = max(fwidth(gap), 0.02);
  float seen = (1.0 - smoothstep(-soft, soft * 0.4, gap)) * shown;
  if (seen < 0.004) discard;
  pixel = vec4(colour * seen, seen);
}`;
