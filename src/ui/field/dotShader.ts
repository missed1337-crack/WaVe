export const DOT_BANDS = 24;

const VERTEX = `attribute vec2 position;
void main() { gl_Position = vec4(position, 0.0, 1.0); }`;

// One dot per cell; its size is the light at the cell's centre, the way a halftone print works
const FRAGMENT = `precision mediump float;
uniform vec2 size;
uniform float cell;
uniform float time;
uniform float bass;
uniform float live;
uniform float dark;
uniform float bands[${DOT_BANDS}];
uniform vec3 glow;
uniform vec3 accent;

float band(float at) {
  float x = clamp(at, 0.0, 0.999) * float(${DOT_BANDS - 1});
  float sum = 0.0;
  for (int i = 0; i < ${DOT_BANDS}; i++) sum += bands[i] * max(0.0, 1.0 - abs(x - float(i)));
  return sum;
}

float lamp(vec2 p, vec2 at, float reach) {
  vec2 d = p - at;
  return exp(-dot(d, d) / (reach * reach));
}

void main() {
  vec2 centre = (floor(gl_FragCoord.xy / cell) + 0.5) * cell;
  float wide = max(size.x, size.y);
  vec2 p = centre / wide;
  vec2 box = size / wide;
  float t = time * 0.09;
  float soft = lamp(p, box * vec2(0.24 + 0.1 * sin(t), 0.8 + 0.07 * cos(t * 1.3)), 0.32);
  soft += 0.8 * lamp(p, box * vec2(0.8 + 0.09 * cos(t * 0.8), 0.6 + 0.12 * sin(t * 1.1)), 0.27);
  soft *= 0.32 + bass * 0.62;
  float side = abs(centre.x / size.x - 0.5) * 2.0;
  float level = band(side) * live;
  float height = centre.y / size.y;
  float crest = level * (0.46 + bass * 0.14);
  float wave = smoothstep(crest + 0.05, crest - 0.12, height) * level;
  float rim = exp(-pow((height - crest) * 15.0, 2.0)) * level;
  float light = clamp(0.1 + soft + wave * 0.5 + rim * 0.42, 0.0, 1.0);
  float radius = cell * mix(0.07, 0.43, light);
  float dot_ = 1.0 - smoothstep(radius - 0.9, radius + 0.6, distance(gl_FragCoord.xy, centre));
  float hot = clamp(wave * 0.65 + rim * 1.1, 0.0, 1.0);
  float alpha = dot_ * mix(0.13 + soft * 0.42, 0.62, hot) * mix(0.75, 1.0, dark);
  gl_FragColor = vec4(mix(glow, accent, hot) * alpha, alpha);
}`;

export interface DotFrame {
  time: number;
  bass: number;
  live: number;
  bands: Float32Array;
}

export interface DotRenderer {
  resize(width: number, height: number, cell: number): void;
  colours(glow: readonly number[], accent: readonly number[], dark: boolean): void;
  draw(frame: DotFrame): void;
  dispose(): void;
}

export function createDotRenderer(canvas: HTMLCanvasElement): DotRenderer | null {
  const gl = canvas.getContext("webgl", { antialias: false, alpha: true, premultipliedAlpha: true, depth: false, powerPreference: "low-power" });
  if (!gl) return null;
  const program = gl.createProgram();
  for (const [type, source] of [
    [gl.VERTEX_SHADER, VERTEX],
    [gl.FRAGMENT_SHADER, FRAGMENT],
  ] as const) {
    const shader = gl.createShader(type);
    if (!shader) return null;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  gl.useProgram(program);
  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const position = gl.getAttribLocation(program, "position");
  gl.enableVertexAttribArray(position);
  gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
  const at = (name: string) => gl.getUniformLocation(program, name);
  const places = { size: at("size"), cell: at("cell"), time: at("time"), bass: at("bass"), live: at("live"), dark: at("dark"), bands: at("bands[0]") };
  const glowAt = at("glow");
  const accentAt = at("accent");
  return {
    resize(width, height, cell) {
      canvas.width = width;
      canvas.height = height;
      gl.viewport(0, 0, width, height);
      gl.uniform2f(places.size, width, height);
      gl.uniform1f(places.cell, cell);
    },
    colours(glow, accent, dark) {
      gl.uniform3f(glowAt, glow[0], glow[1], glow[2]);
      gl.uniform3f(accentAt, accent[0], accent[1], accent[2]);
      gl.uniform1f(places.dark, dark ? 1 : 0);
    },
    draw({ time, bass, live, bands }) {
      gl.uniform1f(places.time, time);
      gl.uniform1f(places.bass, bass);
      gl.uniform1f(places.live, live);
      gl.uniform1fv(places.bands, bands);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    dispose() {
      gl.deleteBuffer(buffer);
      gl.deleteProgram(program);
      // the canvas may start again (StrictMode), so its context is not thrown away
    },
  };
}

/** Folds the engine's bands into the shader's, quick to rise and slow to fall. */
export function followBands(shown: Float32Array, heard: ArrayLike<number> | null, seconds: number): void {
  const rise = 1 - Math.exp(-seconds * 32);
  const fall = 1 - Math.exp(-seconds * 7);
  for (let i = 0; i < shown.length; i += 1) {
    let target = 0;
    if (heard) {
      const from = Math.floor((i * heard.length) / shown.length);
      const to = Math.max(from + 1, Math.floor(((i + 1) * heard.length) / shown.length));
      for (let k = from; k < to; k += 1) target = Math.max(target, heard[k]);
      target = target ** 1.9;
    }
    shown[i] += (target - shown[i]) * (target > shown[i] ? rise : fall);
  }
}
