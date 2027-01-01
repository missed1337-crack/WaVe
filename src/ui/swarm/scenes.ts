/** Moving pictures made for the swarm only. Written like the figures: the light of one cell of the grid. */
export const AMBIENT_IDS = ["sea", "dust"] as const;
export type AmbientId = (typeof AMBIENT_IDS)[number];

/** Rows of water, one behind another; the bass lifts them. */
const SEA = `
float crest(float x, float row) {
  float slow = time * (0.22 + row * 0.018);
  float swell = sin(x * 1.25 + slow * 1.7 + row * 0.9) * 0.55 + sin(x * 2.7 - slow * 2.1 + row * 2.3) * 0.28;
  swell += (noise(vec3(x * 2.4, row * 3.1, time * 0.24)) - 0.5) * 0.9;
  float hit = noise(vec3(x * 5.0, row * 7.7, time * 1.6)) * bass;
  return (swell * 0.5 + hit * 1.5) * (0.35 + 0.65 * row / 9.0);
}
vec4 scene(vec2 uv) {
  float light = 0.0, tint = 0.0;
  for (int i = 0; i < 10; i++) {
    float row = float(i);
    float top = 0.72 - row * 0.17 + crest(uv.x * (1.5 - row * 0.06) + row * 0.37 + look.x * 0.12 * row * 0.2, row) * 0.27;
    float under = top - uv.y;
    if (under < 0.0) continue;
    float near = 0.3 + 0.7 * row / 9.0;
    light = (exp(-under * 34.0) * 1.05 + exp(-under * 7.0) * 0.34) * near;
    tint = exp(-under * 9.0) * (0.35 + bass * 0.5);
  }
  float sides = smoothstep(size.x / size.y, size.x / size.y * 0.62, abs(uv.x));
  light *= sides * smoothstep(-1.0, -0.35, uv.y) * smoothstep(0.0, 0.8, enter);
  return vec4(vec3(light), 1.0 - tint);
}`;

/** What is left of the swarm where a page needs all the attention: a few grains in the air. */
const DUST = `
vec4 scene(vec2 uv) {
  vec2 cell = floor(gl_FragCoord.xy);
  float lot = hash(cell);
  float live = step(0.9945, lot) * (0.45 + 0.55 * sin(time * (0.3 + hash(cell + 7.0)) + lot * 900.0));
  return vec4(vec3(max(live, 0.0) * 0.26), 0.5);
}`;

export const AMBIENT: Record<AmbientId, string> = { sea: SEA, dust: DUST };
