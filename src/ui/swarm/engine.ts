import { SCENE_BODY, SCENE_VERTEX, SCENE_WIDE, sceneLight, type SceneId } from "../beta/sceneShader";
import { AMBIENT, type AmbientId } from "./scenes";
import { DRAW_FRAGMENT, DRAW_VERTEX, STEP_FRAGMENT, STEP_VERTEX } from "./swarmShader";
import { sameShape, type Shape } from "./swarmStore";

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Tones {
  ink: readonly number[];
  accent: readonly number[];
}

export interface Beat {
  bass: number;
  high: number;
  kick: number;
}

export interface SwarmOptions {
  /** How many grains there are. */
  grains: number;
  /** No flights: everything is at its place at once. */
  calm: boolean;
  /** Reads the pixels of a cover, `side` by `side`. */
  cover(src: string, side: number): Promise<TexImageSource | null>;
}

export interface SwarmEngine {
  resize(width: number, height: number, ratio: number): void;
  tones(tones: Tones): void;
  /** Where the swarm belongs and what it is there; null sends it away. */
  aim(shape: Shape | null, box: Box): void;
  /** Gets a scene ready that is wanted soon. */
  prepare(shape: Shape): void;
  point(x: number, y: number, push: number): void;
  turn(x: number, y: number): void;
  blow(x: number, y: number, force: number): void;
  /** Moves and draws; false when there was nothing to do. */
  frame(seconds: number, beat: Beat): boolean;
  /** Seconds since the grains were sent to the picture they are in now. */
  age(): number;
  /** The picture asked for is the one shown. */
  arrived(): boolean;
  dispose(): void;
}

const VALUES = 8;
/** So long a press is still the place a change starts from; after that it starts from the middle of the picture. */
const PRESS_S = 0.9;
/** Long enough for the last grain to lie still. */
const REST_S = 3;
const FAR = -4000;

type Uniforms = Record<string, WebGLUniformLocation | null>;

interface Program {
  program: WebGLProgram;
  at: Uniforms;
}

function compile(gl: WebGL2RenderingContext, vertex: string, fragment: string, before?: (program: WebGLProgram) => void): WebGLProgram {
  const program = gl.createProgram();
  for (const [type, source] of [
    [gl.VERTEX_SHADER, vertex],
    [gl.FRAGMENT_SHADER, fragment],
  ] as const) {
    const shader = gl.createShader(type);
    if (!shader) continue;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  before?.(program);
  gl.linkProgram(program);
  return program;
}

function described(gl: WebGL2RenderingContext, program: WebGLProgram): Program | null {
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  const at: Uniforms = {};
  const count = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS) as number;
  for (let index = 0; index < count; index += 1) {
    const info = gl.getActiveUniform(program, index);
    if (info) at[info.name] = gl.getUniformLocation(program, info.name);
  }
  return { program, at };
}

interface Light {
  program: WebGLProgram;
  ready: Program | null;
  failed: boolean;
}

/** The picture the grains lie in. */
interface Picture {
  shape: Shape;
  grid: [number, number];
  strength: number;
}

const DUST: Shape = { kind: "scene", scene: "dust" };

const isFigure = (scene: string): scene is SceneId => scene in SCENE_BODY;

export function createSwarm(canvas: HTMLCanvasElement, options: SwarmOptions): SwarmEngine | null {
  const gl = canvas.getContext("webgl2", { alpha: true, antialias: false, depth: false, premultipliedAlpha: true, powerPreference: "low-power" });
  if (!gl) return null;
  const parallel = gl.getExtension("KHR_parallel_shader_compile");
  const { grains, calm } = options;
  const step = described(
    gl,
    compile(gl, STEP_VERTEX, STEP_FRAGMENT, (program) => gl.transformFeedbackVaryings(program, ["nextBody", "nextPaint"], gl.INTERLEAVED_ATTRIBS)),
  );
  const draw = described(gl, compile(gl, DRAW_VERTEX, DRAW_FRAGMENT));
  if (!step || !draw) return null;

  let view = { width: 1, height: 1, ratio: 1 };

  const start = new Float32Array(grains * VALUES);
  const buffers = [0, 1].map(() => {
    const buffer = gl.createBuffer();
    const reader = gl.createVertexArray();
    gl.bindVertexArray(reader);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, start.byteLength, gl.DYNAMIC_COPY);
    for (const place of [0, 1]) {
      gl.enableVertexAttribArray(place);
      gl.vertexAttribPointer(place, 4, gl.FLOAT, false, VALUES * 4, place * 16);
    }
    return { buffer, reader };
  });
  gl.bindVertexArray(null);
  const feedback = gl.createTransformFeedback();
  const flat = gl.createVertexArray();
  const whole = gl.createBuffer();
  gl.bindVertexArray(flat);
  gl.bindBuffer(gl.ARRAY_BUFFER, whole);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.bindVertexArray(null);

  const texture = (): WebGLTexture => {
    const made = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, made);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
    for (const side of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, side, gl.CLAMP_TO_EDGE);
    for (const way of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, way, gl.NEAREST);
    return made;
  };
  const lit = texture();
  const still = texture();
  const target = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, target);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, lit, 0);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);

  const lights = new Map<string, Light>();
  const lightOf = (scene: SceneId | AmbientId): Program | null => {
    let light = lights.get(scene);
    if (!light) {
      const body = isFigure(scene) ? SCENE_BODY[scene] : AMBIENT[scene];
      const program = compile(gl, SCENE_VERTEX, sceneLight(body), (made) => gl.bindAttribLocation(made, 0, "position"));
      light = { program, ready: null, failed: false };
      lights.set(scene, light);
    }
    if (light.ready || light.failed) return light.ready;
    // a figure takes a while to be prepared; the page must not stand still for it
    if (parallel && !gl.getProgramParameter(light.program, parallel.COMPLETION_STATUS_KHR)) return null;
    light.ready = described(gl, light.program);
    light.failed = light.ready === null;
    return light.ready;
  };

  let now: Picture = { shape: DUST, grid: [1, 1], strength: 0 };
  let wanted: Shape | null = null;
  let asked = 0;
  let coming: { shape: Shape; grid: [number, number]; image: TexImageSource | null } | null = null;
  let box: Box = { x: 0, y: 0, width: 1, height: 1 };
  let drawnBox: Box = { ...box };
  let side = 0;
  let since = 100;
  let time = 3;
  let enter = 0;
  let tone: Tones = { ink: [0.96, 0.96, 0.97], accent: [0.6, 0.65, 0.8] };
  let pointer = { x: FAR, y: FAR, push: 0, goal: 0 };
  const lean = { x: 0, y: 0, goalX: 0, goalY: 0 };
  const look = [0, 0];
  let wind = { x: FAR, y: FAR, age: 100, force: 0 };
  let resting = 0;
  let first = true;
  let burst = 0;

  const covers = Math.floor(Math.sqrt(grains));
  const gridOf = (width: number, height: number): [number, number] => {
    const across = Math.max(8, Math.round(Math.sqrt((grains * width) / Math.max(1, height))));
    return [across, Math.max(4, Math.floor(grains / across))];
  };

  /** Words stand in cells large enough to be seen as dots. */
  const wordsOf = (width: number, height: number): [number, number] => {
    const cell = Math.max(Math.sqrt((width * height) / grains), Math.min(6, Math.max(3.1, height / 34)));
    return [Math.max(8, Math.floor(width / cell)), Math.max(4, Math.floor(height / cell))];
  };

  const keep = (image: TexImageSource) => {
    gl.bindTexture(gl.TEXTURE_2D, still);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
  };

  const lay = (grid: [number, number]) => {
    gl.bindTexture(gl.TEXTURE_2D, lit);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, grid[0], grid[1], 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  };

  const change = (shape: Shape, grid: [number, number]) => {
    const travelled = now.strength === 0;
    burst = !calm && shape.kind === "cover" && now.shape.kind === "cover" ? 1 : 0;
    now = { shape, grid, strength: shape.kind === "scene" ? (shape.strength ?? 1) : 1 };
    if (wind.age > PRESS_S) wind = { x: box.x + box.width / 2, y: box.y + box.height / 2, age: wind.age, force: 0 };
    if (shape.kind === "scene") {
      lay(grid);
      enter = calm ? 1 : travelled ? 0.25 : 0.55;
    }
    since = 0;
    resting = 0;
  };

  /** Takes the next picture as soon as it can be shown. */
  const receive = () => {
    const shape = wanted ?? DUST;
    if (sameShape(shape, now.shape)) {
      if (now.shape.kind === "cover") return;
      if (now.shape.kind === "words") {
        const grid = wordsOf(box.width, box.height);
        if (Math.abs(grid[0] - now.grid[0]) + Math.abs(grid[1] - now.grid[1]) < 2) return;
        const image = words(now.shape.text, grid);
        if (!image) return;
        keep(image);
        now.grid = grid;
        resting = 0;
        return;
      }
      const grid = gridOf(box.width, box.height);
      if (Math.abs(grid[0] - now.grid[0]) > now.grid[0] * 0.015) {
        now.grid = grid;
        lay(grid);
        resting = 0;
      }
      return;
    }
    if (shape.kind === "scene") {
      if (lightOf(shape.scene)) change(shape, gridOf(box.width, box.height));
      return;
    }
    if (coming && sameShape(coming.shape, shape)) {
      if (!coming.image) return;
      keep(coming.image);
      const { grid } = coming;
      coming = null;
      change(shape, grid);
      return;
    }
    const grid: [number, number] = shape.kind === "words" ? wordsOf(box.width, box.height) : [covers, covers];
    const mine = { shape, grid, image: null as TexImageSource | null };
    coming = mine;
    asked += 1;
    const ticket = asked;
    const read = shape.kind === "cover" ? options.cover(shape.src, covers) : Promise.resolve(words(shape.text, grid));
    void read.then((image) => {
      if (ticket === asked) mine.image = image;
    });
  };

  const put = (program: Program, name: string, ...values: number[]) => {
    const at = program.at[name];
    if (!at) return;
    if (values.length === 1) gl.uniform1f(at, values[0]);
    else if (values.length === 2) gl.uniform2f(at, values[0], values[1]);
    else if (values.length === 3) gl.uniform3f(at, values[0], values[1], values[2]);
    else gl.uniform4f(at, values[0], values[1], values[2], values[3]);
  };

  const light = (scene: SceneId | AmbientId, beat: Beat) => {
    const program = lightOf(scene);
    if (!program) return;
    const [across, down] = now.grid;
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, target);
    gl.viewport(0, 0, across, down);
    gl.disable(gl.BLEND);
    gl.useProgram(program.program);
    put(program, "size", across, down);
    put(program, "zoom", isFigure(scene) ? Math.max(1, (SCENE_WIDE[scene] * down) / across) : 1);
    put(program, "time", time);
    put(program, "bass", beat.bass);
    put(program, "high", beat.high);
    put(program, "look", look[0], look[1]);
    put(program, "enter", 1 - (1 - Math.min(1, enter)) ** 3);
    gl.bindVertexArray(flat);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  };

  const move = (seconds: number, beat: Beat, shift: [number, number]) => {
    const from = buffers[side];
    const to = buffers[1 - side];
    const { shape, grid, strength } = now;
    const moving = shape.kind === "scene";
    gl.useProgram(step.program);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, moving ? lit : still);
    put(step, "box", box.x, box.y, box.width, box.height);
    put(step, "grid", grid[0], grid[1]);
    put(step, "moving", moving ? 1 : 0);
    put(step, "strength", strength);
    put(step, "corner", shape.kind === "cover" ? (shape.round ?? 0.06) : 0);
    put(step, "relief", shape.kind === "cover" ? (shape.relief ?? 0) : 0);
    put(step, "hollow", shape.kind === "words" ? 1 : 0);
    put(step, "lean", lean.x, lean.y);
    put(step, "ink", tone.ink[0], tone.ink[1], tone.ink[2]);
    put(step, "accent", tone.accent[0], tone.accent[1], tone.accent[2]);
    put(step, "shift", shift[0], shift[1]);
    put(step, "view", view.width, view.height);
    put(step, "pointer", pointer.x, pointer.y, pointer.push, 64);
    put(step, "blow", wind.x, wind.y, wind.age, wind.force);
    put(step, "since", since);
    put(step, "burst", burst);
    put(step, "calm", calm || first ? 1 : 0);
    put(step, "time", time % 600);
    put(step, "seconds", seconds);
    put(step, "bass", beat.bass);
    put(step, "kick", calm ? 0 : beat.kick);
    gl.bindVertexArray(from.reader);
    gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, feedback);
    gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 0, to.buffer);
    gl.enable(gl.RASTERIZER_DISCARD);
    gl.beginTransformFeedback(gl.POINTS);
    gl.drawArrays(gl.POINTS, 0, grains);
    gl.endTransformFeedback();
    gl.disable(gl.RASTERIZER_DISCARD);
    gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 0, null);
    gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, null);
    side = 1 - side;
  };

  const show = () => {
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.useProgram(draw.program);
    put(draw, "view", view.width, view.height);
    put(draw, "ratio", view.ratio);
    put(draw, "alpha", 1);
    gl.bindVertexArray(buffers[side].reader);
    gl.drawArrays(gl.POINTS, 0, grains);
    gl.bindVertexArray(null);
  };

  return {
    resize(width, height, ratio) {
      view = { width, height, ratio };
      canvas.width = Math.max(1, Math.round(width * ratio));
      canvas.height = Math.max(1, Math.round(height * ratio));
      resting = 0;
    },
    tones(next) {
      tone = next;
      resting = 0;
    },
    aim(shape, next) {
      wanted = shape;
      box = next;
    },
    prepare(shape) {
      if (shape.kind === "scene") lightOf(shape.scene);
    },
    point(x, y, push) {
      pointer = { x, y, push: pointer.push, goal: push };
      look[0] = (x / view.width) * 2 - 1;
      look[1] = 1 - (y / view.height) * 2;
      resting = 0;
    },
    turn(x, y) {
      lean.goalX = x;
      lean.goalY = y;
      resting = 0;
    },
    blow(x, y, force) {
      wind = { x, y, age: 0, force };
      resting = 0;
    },
    frame(seconds, beat) {
      receive();
      // the first picture may still be on its way: until then the grains wait inside the page, not miles below it
      if (first && now.grid[1] === 1) {
        now.grid = gridOf(box.width, box.height);
        lay(now.grid);
      }
      const jump = Math.abs(box.x - drawnBox.x) + Math.abs(box.y - drawnBox.y);
      const sized = Math.abs(box.width - drawnBox.width) + Math.abs(box.height - drawnBox.height) > 0.5;
      if (jump > 0.1 || sized) resting = 0;
      const seen = box.x < view.width && box.y < view.height && box.x + box.width > 0 && box.y + box.height > 0;
      const { shape } = now;
      const alive = shape.kind === "scene" && !calm;
      resting += seconds;
      if (!alive && resting > REST_S && beat.bass < 0.01) return false;
      // scrolled away and nobody on the way: nothing to draw
      if (!seen && since > REST_S) {
        if (resting < REST_S) resting = REST_S;
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        return false;
      }
      time += seconds * (calm ? 0 : 1 + beat.bass * 1.6);
      enter += seconds / 1.7;
      since += seconds;
      wind.age += seconds;
      pointer.push += (pointer.goal - pointer.push) * Math.min(1, seconds * 9);
      pointer.goal *= Math.exp(-seconds * 3.2);
      lean.x += (lean.goalX - lean.x) * Math.min(1, seconds * 7);
      lean.y += (lean.goalY - lean.y) * Math.min(1, seconds * 7);
      if (shape.kind === "scene") light(shape.scene, beat);
      // a scrolled page takes the grains along; a new place makes them fly
      const shift: [number, number] = sized || since < 0.05 ? [0, 0] : [box.x - drawnBox.x, box.y - drawnBox.y];
      const parts = seconds > 0.02 ? 2 : 1;
      for (let part = 0; part < parts; part += 1) move(seconds / parts, beat, part === 0 ? shift : [0, 0]);
      drawnBox = { ...box };
      first = false;
      show();
      return true;
    },
    age: () => since,
    arrived: () => sameShape(wanted, now.shape),
    dispose() {
      asked += 1;
      for (const { program } of lights.values()) gl.deleteProgram(program);
      gl.deleteProgram(step.program);
      gl.deleteProgram(draw.program);
      for (const { buffer, reader } of buffers) {
        gl.deleteBuffer(buffer);
        gl.deleteVertexArray(reader);
      }
      gl.deleteVertexArray(flat);
      gl.deleteBuffer(whole);
      gl.deleteTexture(lit);
      gl.deleteTexture(still);
      gl.deleteFramebuffer(target);
      gl.deleteTransformFeedback(feedback);
    },
  };
}

/** Words set as large as they fit, for the grains to stand in. */
function words(text: string, [across, down]: [number, number]): TexImageSource | null {
  const canvas = document.createElement("canvas");
  canvas.width = across;
  canvas.height = down;
  const context = canvas.getContext("2d");
  if (!context) return null;
  context.fillStyle = "#fff";
  context.textAlign = "left";
  context.textBaseline = "middle";
  const family = getComputedStyle(document.documentElement).getPropertyValue("--n-font").trim() || "sans-serif";
  context.font = `800 100px ${family}`;
  const width = Math.max(1, context.measureText(text).width);
  context.font = `800 ${Math.min(down * 0.86, (across * 98) / width)}px ${family}`;
  context.fillText(text, across * 0.004, down * 0.53);
  return canvas;
}
