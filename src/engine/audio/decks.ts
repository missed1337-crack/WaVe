import type { DeckCandidate, DeckEvent, DeckLoad, DeckPort } from "../deckPort";
import type { AttachedSource } from "../sources/resolver";
import { pitchStageActive, type Tempo } from "../tempo";
import type { RepeatMode } from "../types";
import { equalPower, FADE_MS, raisedCosine } from "./curves";
import { AudioGraph, type EqState, type GraphDeps } from "./graph";
import type { MovingSoundState } from "./movingSound";
import { PV_FRAME, PV_HOP } from "./phaseVocoder";
import type { SoundEffects } from "./renderOffline";
import type { SpectrumListener } from "./spectrum";

export const PREPARE_LEAD_MS = 15_000;
export const PREPARE_CAP_MS = 5000;
export const GAPLESS_MS = 10;
export const PLAIN_TAIL_MS = 30;
export const MANUAL_SKIP_MS = 120;
/** With the fade on, a skip by hand fades too, but does not hold the listener up. */
export const MANUAL_FADE_MAX_MS = 4000;
/** A song started by hand comes in softly, but soon. */
export const SOFT_START_MAX_MS = 1500;
export const PREPARE_RETRY_MS = 2000;
export const AUDIBLE_WAIT_MS = 4000;
/** A silent end is cut by no more than this. */
export const MAX_SILENCE_MS = 20_000;
export const FINISH_EXTRA_MS = 50;
export const MASK_FALLBACK_MS = 120;
export const LOOKAHEAD_START_MS = 30;
export const LOOKAHEAD_MAX_MS = 80;

export interface Span {
  startMs: number;
  endMs: number;
}

export interface TransitionInput {
  current: Span;
  next: Span;
  rate: number;
  crossfadeSeconds: number;
  nextReady: boolean;
  tempo: { current: Tempo; next: Tempo };
  reverb: { current: number | null; next: number | null };
  repeat: RepeatMode;
  abLoop: boolean;
  sleepAtTrackEnd: boolean;
}

export interface TransitionPlan {
  kind: "crossfade" | "gapless" | "plain" | "none";
  startAtMediaMs: number;
  fadeMs: number;
}

export type TransitionPolicy = (input: TransitionInput) => TransitionPlan;
export type SpanResolver = (trackId: string, elementDurationMs: number) => Span;

export const defaultPolicy: TransitionPolicy = (input) =>
  input.nextReady
    ? { kind: "gapless", startAtMediaMs: input.current.endMs - GAPLESS_MS * input.rate, fadeMs: GAPLESS_MS }
    : { kind: "plain", startAtMediaMs: input.current.endMs, fadeMs: 0 };

export interface DecksDeps {
  elements: [HTMLMediaElement, HTMLMediaElement];
  createContext(): AudioContext | null;
  graph: Omit<GraphDeps, "sources"> & { sources?: GraphDeps["sources"] };
  cacheUrl(trackId: string): string;
  isFullyCached(trackId: string): Promise<boolean>;
  dropCached(trackId: string): Promise<void>;
  /** Where the sound of a cached song starts and ends; a fade over silence would not be heard. */
  audible?(trackId: string): Promise<Span | null>;
  transitionContext(): Pick<TransitionInput, "crossfadeSeconds" | "repeat" | "abLoop" | "sleepAtTrackEnd"> & {
    reverbNext: number | null;
    reverbCurrent: number | null;
  };
  log(message: string, error?: unknown): void;
}

interface Deck {
  element: HTMLMediaElement;
  index: 0 | 1;
  token: number;
  trackId: string | null;
  source: AttachedSource | null;
}

interface Prepared {
  candidate: DeckCandidate;
  deck: Deck;
  ready: boolean;
  controller: AbortController;
}

const devSources = new WeakMap<HTMLMediaElement, MediaElementAudioSourceNode>();

function waitFor(element: HTMLMediaElement, type: string, signal: AbortSignal, timeoutMs: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const cleanup = () => {
      clearTimeout(timer);
      element.removeEventListener(type, done);
      signal.removeEventListener("abort", aborted);
    };
    const done = () => {
      cleanup();
      resolve();
    };
    const aborted = () => {
      cleanup();
      reject(new DOMException("aborted", "AbortError"));
    };
    const timer = setTimeout(() => {
      cleanup();
      reject(new DOMException("timeout", "TimeoutError"));
    }, timeoutMs);
    element.addEventListener(type, done);
    signal.addEventListener("abort", aborted, { once: true });
  });
}

export class DeckController implements DeckPort {
  private readonly decks: [Deck, Deck];
  private activeIndex: 0 | 1 = 0;
  private graph: AudioGraph | null = null;
  private readonly spectrumListeners = new Map<SpectrumListener, (() => void) | null>();
  private graphFailed = false;
  private context: AudioContext | null = null;
  private volume = 1;
  private tempo: Tempo = { rate: 1, semitones: 0, linked: true };
  private readonly listeners = new Set<(event: DeckEvent) => void>();
  private readonly switchListeners = new Set<(entryId: string) => void>();
  private readonly elementListeners = new Set<(element: HTMLMediaElement) => void>();
  private readonly trackGains = new Map<string, number>();
  private eq: EqState | null = null;
  private moving: MovingSoundState | null = null;
  private reverb = { on: false, level: 0.35 };
  private sleepLevel = 1;
  private candidate: DeckCandidate | null = null;
  private prepared: Prepared | null = null;
  private armTimer: ReturnType<typeof setTimeout> | null = null;
  private finishTimer: ReturnType<typeof setTimeout> | null = null;
  private switching = false;
  private outgoing: Deck | null = null;
  // the song left by hand, still dying away on the idle deck
  private leaving: { deck: Deck; timer: ReturnType<typeof setTimeout> } | null = null;
  // the song is dying away at its end because nothing is ready to blend with it
  private tail = false;
  private softStartMs = 0;
  private latencies: number[] = [];
  private policy: TransitionPolicy = defaultPolicy;
  private spanResolver: SpanResolver = (_id, durationMs) => ({ startMs: 0, endMs: durationMs });
  private lastFadeMs = GAPLESS_MS;
  private notCachedAt: { trackId: string; at: number } | null = null;
  private readonly audible = new Map<string, Promise<Span | null>>();
  private readonly heard = new Map<string, Span>();
  private pauseTimer: ReturnType<typeof setTimeout> | null = null;
  // the place a loading song will start from; a seek moves it until the element is on the new file
  private starting: { token: number; positionMs: number } | null = null;
  private resolvePause: (() => void) | null = null;
  private readonly loose = new Set<ReturnType<typeof setTimeout>>();
  private readonly unbind: Array<() => void> = [];
  private disposed = false;
  private maskCancel: (() => void) | null = null;

  constructor(private readonly deps: DecksDeps) {
    this.decks = deps.elements.map((element, index) => {
      element.crossOrigin = "anonymous";
      element.preload = "auto";
      const deck: Deck = { element, index: index as 0 | 1, token: -1, trackId: null, source: null };
      for (const type of ["playing", "pause", "waiting", "canplay", "seeked", "emptied", "timeupdate", "ended", "error", "durationchange"] as const) {
        const handler = () => this.onElementEvent(deck, type);
        element.addEventListener(type, handler);
        this.unbind.push(() => element.removeEventListener(type, handler));
      }
      return deck;
    }) as [Deck, Deck];
  }

  private get active(): Deck {
    return this.decks[this.activeIndex];
  }

  private get idle(): Deck {
    return this.decks[this.activeIndex === 0 ? 1 : 0];
  }

  private ensureGraph(): AudioGraph | null {
    if (this.graph || this.graphFailed) return this.graph;
    try {
      this.context = this.context ?? this.deps.createContext();
      if (!this.context) throw new Error("no AudioContext");
      this.graph = new AudioGraph(this.context, [this.decks[0].element, this.decks[1].element], {
        ...this.deps.graph,
        sources: this.deps.graph.sources ?? devSources,
      });
      this.applyGraphState();
    } catch (error) {
      this.graphFailed = true;
      this.deps.log("audio graph unavailable, playing through the elements", error);
    }
    return this.graph;
  }

  private applyGraphState(): void {
    const graph = this.graph!;
    graph.decks[this.activeIndex].transition.gain.value = 1;
    if (this.eq) graph.shapeEq(this.eq);
    graph.setReverb(this.reverb.on, this.reverb.level);
    if (this.moving) graph.setMovingSound(this.moving);
    graph.setSleepLevel(this.sleepLevel);
    void graph.setPitch(pitchStageActive(this.tempo), this.tempo.semitones);
    for (const deck of this.decks) if (deck.trackId) graph.presetLoudness(deck.index, this.trackGains.get(deck.trackId) ?? 0);
    for (const listener of this.spectrumListeners.keys()) this.spectrumListeners.set(listener, graph.spectrum.subscribe(listener));
  }

  rebuildGraph(): void {
    this.graph?.dispose();
    this.graph = null;
    for (const listener of this.spectrumListeners.keys()) this.spectrumListeners.set(listener, null);
    this.graphFailed = false;
    this.ensureGraph();
  }

  get audioContext(): AudioContext | null {
    return this.context;
  }

  private gainOf(deck: Deck): AudioParam | null {
    return this.graph?.decks[deck.index].transition.gain ?? null;
  }

  // The fallback covers engines without cancelAndHoldAtTime
  private hold(param: AudioParam, now: number, current = param.value): void {
    if (typeof param.cancelAndHoldAtTime === "function") {
      param.cancelAndHoldAtTime(now);
      return;
    }
    param.cancelScheduledValues(now);
    param.setValueAtTime(current, now);
  }

  private fade(deck: Deck, to: number, ms: number): void {
    const param = this.gainOf(deck);
    if (!param || !this.context) return;
    const now = this.context.currentTime;
    const from = param.value;
    this.hold(param, now, from);
    param.setValueCurveAtTime(raisedCosine(from, to), now, ms / 1000);
  }

  async load(load: DeckLoad): Promise<void> {
    this.cancelTransition(true);
    if (this.pauseTimer) clearTimeout(this.pauseTimer);
    this.pauseTimer = null;
    this.resolvePause?.();
    this.resolvePause = null;
    const deck = this.active;
    const previous = deck.source;
    this.tail = false;
    if (load.play && deck.trackId !== null && deck.trackId !== load.trackId) this.softStartMs = this.softStart();
    const start = { token: load.token, positionMs: load.positionMs };
    this.starting = start;
    deck.token = load.token;
    deck.trackId = load.trackId;
    deck.source = load.source;
    const graph = this.ensureGraph();
    graph?.resume();
    const outParam = this.gainOf(deck);
    if (outParam && !deck.element.paused && outParam.value > 0.01) {
      this.fade(deck, 0, PLAIN_TAIL_MS);
      await new Promise<void>((resolve) => this.later(resolve, PLAIN_TAIL_MS));
      if (deck.token !== load.token || this.disposed) {
        if (previous && previous !== load.source) previous.release();
        return;
      }
    }
    graph?.presetLoudness(deck.index, this.trackGains.get(load.trackId) ?? 0);
    const param = this.gainOf(deck);
    if (param && this.context) {
      param.cancelScheduledValues(this.context.currentTime);
      param.setValueAtTime(0, this.context.currentTime);
    }
    const element = deck.element;
    // The same file again (replaying the current track): no new `playing` event follows, so it is raised below
    const sameSource = element.src === load.source.url;
    const wasPlaying = sameSource && !element.paused;
    if (!sameSource) element.src = load.source.url;
    if (previous && previous !== load.source) previous.release();
    this.applyTempo(element, load.tempo);
    element.volume = this.volume;
    const place = () => {
      if (this.starting !== start) return;
      this.starting = null;
      element.currentTime = start.positionMs / 1000;
    };
    if (start.positionMs === 0 && !sameSource) this.starting = null;
    else if (sameSource || element.readyState >= 1) place();
    else element.addEventListener("loadedmetadata", place, { once: true });
    if (!load.play) return;
    await element.play();
    if (wasPlaying && deck.token === load.token) this.onElementEvent(deck, "playing");
  }

  private softStart(): number {
    return Math.min(this.fadeWantedMs() / 2, SOFT_START_MAX_MS);
  }

  leave(): boolean {
    const fadeMs = Math.min(this.fadeWantedMs(), MANUAL_FADE_MAX_MS);
    const deck = this.active;
    if (fadeMs <= 0 || !this.graph || this.switching || this.leaving || this.pauseTimer || deck.element.paused) return false;
    this.discardPrepared();
    this.tail = false;
    this.fade(deck, 0, fadeMs);
    const timer = setTimeout(() => {
      this.leaving = null;
      deck.element.pause();
      this.maybePrepare();
    }, fadeMs + FINISH_EXTRA_MS);
    this.leaving = { deck, timer };
    const next = this.idle;
    next.token = -1;
    next.trackId = null;
    this.activeIndex = next.index;
    this.softStartMs = this.softStart();
    for (const listener of this.elementListeners) listener(next.element);
    return true;
  }

  private endLeaving(): void {
    const leaving = this.leaving;
    if (!leaving) return;
    clearTimeout(leaving.timer);
    this.fade(leaving.deck, 0, PLAIN_TAIL_MS);
    // the deck stays taken until it is silent, so nothing is prepared on it meanwhile
    leaving.timer = setTimeout(() => {
      this.leaving = null;
      leaving.deck.element.pause();
    }, PLAIN_TAIL_MS);
  }

  async pause(): Promise<void> {
    this.endLeaving();
    this.tail = false;
    this.softStartMs = 0;
    if (this.armTimer) clearTimeout(this.armTimer);
    this.armTimer = null;
    const decks = this.switching && this.outgoing ? [this.active, this.outgoing] : [this.active];
    if (this.switching) this.cancelTransition(false);
    for (const deck of decks) this.fade(deck, 0, FADE_MS);
    if (!this.graph) {
      for (const deck of decks) deck.element.pause();
      return;
    }
    if (this.pauseTimer) clearTimeout(this.pauseTimer);
    await new Promise<void>((resolve) => {
      this.resolvePause = resolve;
      this.pauseTimer = setTimeout(() => {
        this.pauseTimer = null;
        this.resolvePause = null;
        for (const deck of decks) deck.element.pause();
        resolve();
      }, FADE_MS);
    });
  }

  async resume(): Promise<void> {
    const deck = this.active;
    this.graph?.resume();
    if (this.pauseTimer) {
      clearTimeout(this.pauseTimer);
      this.pauseTimer = null;
      this.resolvePause?.();
      this.resolvePause = null;
      // The element never paused, so no `playing` event follows: raise it here, or the engine waits in "loading"
      this.onElementEvent(deck, "playing");
      return;
    }
    await deck.element.play();
  }

  seek(positionMs: number): void {
    const deck = this.active;
    if (this.switching && this.outgoing) this.cancelTransition(true);
    if (this.starting?.token === deck.token) this.starting.positionMs = positionMs;
    else deck.element.currentTime = positionMs / 1000;
  }

  reset(): void {
    this.cancelTransition(true);
    this.endLeaving();
    this.tail = false;
    this.softStartMs = 0;
    const deck = this.active;
    deck.element.pause();
    deck.element.removeAttribute("src");
    deck.element.load();
    deck.source?.release();
    deck.source = null;
    deck.trackId = null;
    deck.token = -1;
  }

  holds(token: number): boolean {
    return this.active.token === token && !this.active.element.error;
  }

  hasError(): boolean {
    return Boolean(this.active.element.error);
  }

  positionMs(): number {
    return this.active.element.currentTime * 1000;
  }

  audioTime(): { nowMs: number; latencyMs: number } | null {
    const context = this.context;
    if (!this.graph || context?.state !== "running") return null;
    // currentTime stands still between render callbacks; the output stamp plus the time since runs smoothly
    const stamp = context.getOutputTimestamp();
    const nowMs = stamp.performanceTime ? (stamp.contextTime ?? 0) * 1000 + performance.now() - stamp.performanceTime : context.currentTime * 1000;
    // the shifter holds back a frame less its hop: measured at the output, what the listener hears is that much later
    const shifted = pitchStageActive(this.tempo) ? (PV_FRAME - PV_HOP) / context.sampleRate : 0;
    return { nowMs, latencyMs: (context.baseLatency + context.outputLatency + shifted) * 1000 };
  }

  setVolume(gain: number): void {
    this.volume = Math.min(1, Math.max(0, gain));
    for (const deck of this.decks) deck.element.volume = this.volume;
  }

  setTempo(tempo: Tempo): void {
    this.tempo = tempo;
    this.applyTempo(this.active.element, tempo);
    // a prepared repeat of this song gets no tempo of its own when it starts
    if (this.prepared && this.prepared.deck.trackId === this.active.trackId) this.applyTempo(this.prepared.deck.element, tempo);
    const graph = this.graph;
    if (graph) void graph.setPitch(pitchStageActive(tempo), tempo.semitones);
    this.rearm();
  }

  setReverb(on: boolean, level: number): void {
    this.soundBus.setReverb(on, level);
  }

  private applyTempo(element: HTMLMediaElement, tempo: Tempo): void {
    // a new src resets playbackRate to defaultPlaybackRate, so both carry the speed
    element.defaultPlaybackRate = tempo.rate;
    element.playbackRate = tempo.rate;
    element.preservesPitch = !tempo.linked;
  }

  swapSource(token: number, source: AttachedSource): void {
    const deck = this.active;
    if (deck.token !== token) return;
    const element = deck.element;
    const at = element.currentTime;
    const wasPlaying = !element.paused;
    deck.source = source;
    element.src = source.url;
    element.addEventListener(
      "loadedmetadata",
      () => {
        element.currentTime = at;
        if (wasPlaying) void element.play().catch(() => undefined);
      },
      { once: true },
    );
  }

  on(listener: (event: DeckEvent) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  onSwitch(listener: (entryId: string) => void): () => void {
    this.switchListeners.add(listener);
    return () => this.switchListeners.delete(listener);
  }

  claim(token: number): void {
    this.active.token = token;
  }

  readonly clock = {
    positionMs: () => this.positionMs(),
    activeElement: () => this.active.element,
    onActiveElementChange: (listener: (element: HTMLMediaElement) => void) => {
      this.elementListeners.add(listener);
      return () => this.elementListeners.delete(listener);
    },
  };

  readonly soundBus = {
    shapeEq: (state: EqState, rampSeconds?: number) => {
      this.eq = state;
      this.graph?.shapeEq(state, rampSeconds);
    },
    setTrackGainDb: (trackId: string, db: number) => {
      this.trackGains.set(trackId, db);
      for (const deck of this.decks) if (deck.trackId === trackId) this.graph?.setLoudness(deck.index, db);
    },
    analyser: () => this.graph?.analyser ?? null,
    subscribeSpectrum: (listener: SpectrumListener) => {
      this.spectrumListeners.set(listener, this.graph?.spectrum.subscribe(listener) ?? null);
      return () => {
        this.spectrumListeners.get(listener)?.();
        this.spectrumListeners.delete(listener);
      };
    },
    setSleepLevel: (multiplier: number) => {
      this.sleepLevel = multiplier;
      this.graph?.setSleepLevel(multiplier);
    },
    seekMasked: (positionMs: number) => this.seekMasked(positionMs),
    setReverb: (on: boolean, level: number) => {
      this.reverb = { on, level };
      this.graph?.setReverb(on, level);
    },
    setMovingSound: (state: MovingSoundState) => {
      this.moving = state;
      this.graph?.setMovingSound(state);
    },
    currentFadeMs: () => this.lastFadeMs,
    effects: (trackId: string): SoundEffects => ({
      eq: this.eq,
      bands: this.deps.graph.bands,
      reverb: { ...this.reverb },
      tempo: { ...this.tempo },
      gainDb: this.trackGains.get(trackId) ?? 0,
    }),
    pitchAvailable: () => this.graph?.pitchAvailable ?? true,
  };

  private later(action: () => void, ms: number): void {
    const timer = setTimeout(() => {
      this.loose.delete(timer);
      action();
    }, ms);
    this.loose.add(timer);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.discardPrepared();
    this.maskCancel?.();
    for (const timer of [this.armTimer, this.finishTimer, this.pauseTimer, this.leaving?.timer, ...this.loose]) if (timer) clearTimeout(timer);
    this.armTimer = this.finishTimer = this.pauseTimer = null;
    this.leaving = null;
    this.loose.clear();
    this.resolvePause?.();
    this.resolvePause = null;
    for (const stop of this.unbind) stop();
    this.unbind.length = 0;
    for (const deck of this.decks) {
      deck.element.pause();
      deck.element.removeAttribute("src");
      deck.element.load();
      deck.source?.release();
      deck.source = null;
      deck.trackId = null;
      deck.token = -1;
    }
    this.listeners.clear();
    this.switchListeners.clear();
    this.elementListeners.clear();
    this.graph?.dispose();
    this.graph = null;
    void this.context?.close?.().catch(() => undefined);
    this.context = null;
    this.graphFailed = true;
  }

  private seekMasked(positionMs: number): void {
    const graph = this.graph;
    if (!graph) return this.seek(positionMs);
    this.maskCancel?.();
    graph.mask(true);
    const element = this.active.element;
    const timers: Array<ReturnType<typeof setTimeout>> = [];
    let done = false;
    const up = () => {
      if (done) return;
      done = true;
      element.removeEventListener("seeked", up);
      graph.mask(false);
    };
    this.maskCancel = () => {
      done = true;
      element.removeEventListener("seeked", up);
      for (const timer of timers) clearTimeout(timer);
      this.maskCancel = null;
    };
    timers.push(
      setTimeout(() => {
        element.addEventListener("seeked", up, { once: true });
        timers.push(setTimeout(up, MASK_FALLBACK_MS));
        element.currentTime = positionMs / 1000;
      }, 8),
    );
  }

  setPolicy(policy: TransitionPolicy | null): void {
    this.policy = policy ?? defaultPolicy;
    this.rearm();
  }

  setSpanResolver(resolver: SpanResolver | null): void {
    this.spanResolver = resolver ?? ((_id, durationMs) => ({ startMs: 0, endMs: durationMs }));
    this.rearm();
  }

  private onElementEvent(deck: Deck, type: DeckEvent["type"]): void {
    if (deck !== this.active) return;
    const element = deck.element;
    if (type === "ended" && this.prepared?.ready && !this.switching) {
      this.startSwitch("plain", 0);
      return;
    }
    if (type === "playing" && !this.switching) {
      this.tail = false;
      this.fade(deck, 1, Math.max(FADE_MS, this.softStartMs));
      this.softStartMs = 0;
    }
    if (type === "seeked" && this.tail) {
      this.tail = false;
      this.fade(deck, 1, FADE_MS);
    }
    if (type === "timeupdate" || type === "seeked") {
      this.maybePrepare();
      const fadeMs = this.fadeWantedMs();
      if (fadeMs > 0 && this.candidate && !this.switching && this.remainingWallMs() < fadeMs + PREPARE_LEAD_MS + MAX_SILENCE_MS) void this.measureActive();
    }
    if (type === "timeupdate" || type === "seeked") {
      this.rearm();
      this.fadeTail();
    }
    const event: DeckEvent = {
      type,
      token: deck.token,
      positionMs: element.currentTime * 1000,
      durationMs: Number.isFinite(element.duration) ? element.duration * 1000 : 0,
      enoughData: element.readyState >= 3,
      ...(type === "error" ? { error: { code: element.error?.code ?? 0 } } : {}),
    };
    for (const listener of [...this.listeners]) listener(event);
  }

  setCandidate(candidate: DeckCandidate | null): void {
    if (this.candidate?.entryId === candidate?.entryId) {
      this.candidate = candidate;
      return;
    }
    this.candidate = candidate;
    if (this.prepared && this.prepared.candidate.entryId !== candidate?.entryId) this.discardPrepared();
    this.maybePrepare();
  }

  private spanOf(deck: Deck): Span {
    const durationMs = Number.isFinite(deck.element.duration) ? deck.element.duration * 1000 : 0;
    return this.spanResolver(deck.trackId ?? "", durationMs);
  }

  private fadeWantedMs(): number {
    return this.deps.transitionContext().crossfadeSeconds * 1000;
  }

  /** The span without the silence at its ends, known only for songs that were measured. */
  private heardSpan(deck: Deck): Span {
    const span = this.spanOf(deck);
    const heard = this.heard.get(deck.trackId ?? "");
    if (!heard || this.fadeWantedMs() <= 0) return span;
    const [startMs, endMs] = [Math.max(span.startMs, heard.startMs), Math.min(span.endMs, heard.endMs)];
    return endMs > startMs ? { startMs, endMs } : span;
  }

  private measure(trackId: string): Promise<Span | null> {
    const known = this.audible.get(trackId);
    if (known || !this.deps.audible) return known ?? Promise.resolve(null);
    const measuring = this.deps.audible(trackId).then(
      (span) => {
        if (span) this.heard.set(trackId, span);
        return span;
      },
      (error: unknown) => {
        this.deps.log("the ends of the song could not be measured", error);
        return null;
      },
    );
    this.audible.set(trackId, measuring);
    for (const old of [...this.audible.keys()].slice(0, -8)) {
      this.audible.delete(old);
      this.heard.delete(old);
    }
    return measuring;
  }

  /** The song playing now may be in the cache only near its end. */
  private async measureActive(): Promise<void> {
    const trackId = this.active.trackId;
    if (!trackId || !this.deps.audible || this.audible.has(trackId) || !(await this.deps.isFullyCached(trackId))) return;
    if ((await this.measure(trackId)) && this.active.trackId === trackId && !this.disposed) this.rearm();
  }

  private remainingWallMs(): number {
    const deck = this.active;
    const span = this.spanOf(deck);
    return (span.endMs - deck.element.currentTime * 1000) / (deck.element.playbackRate || 1);
  }

  /** Nothing is ready to blend with the end of this song: it dies away alone instead of breaking off. */
  private fadeTail(): void {
    const deck = this.active;
    const wantedMs = this.fadeWantedMs();
    if (wantedMs <= 0 || this.tail || this.prepared?.ready || this.switching || this.pauseTimer || deck.element.paused || !this.graph) return;
    const span = this.heardSpan(deck);
    const rate = deck.element.playbackRate || 1;
    const leftMs = (span.endMs - deck.element.currentTime * 1000) / rate;
    if (leftMs <= PLAIN_TAIL_MS || leftMs > Math.min(wantedMs, (span.endMs - span.startMs) / rate / 2)) return;
    const { abLoop, sleepAtTrackEnd } = this.deps.transitionContext();
    if (abLoop || sleepAtTrackEnd) return;
    this.tail = true;
    this.fade(deck, 0, leftMs);
  }

  private maybePrepare(): void {
    const candidate = this.candidate;
    if (!candidate || this.prepared || this.leaving || this.switching || !this.graph) return;
    // with the fade on the next song waits ready from the start, so a skip by hand can fade as well
    const early = this.remainingWallMs() >= this.fadeWantedMs() + PREPARE_LEAD_MS;
    const missed = this.notCachedAt?.trackId === candidate.trackId && performance.now() - this.notCachedAt.at < PREPARE_RETRY_MS;
    if (early && (this.fadeWantedMs() <= 0 || missed)) return;
    void this.prepare(candidate);
  }

  private async prepare(candidate: DeckCandidate): Promise<void> {
    const controller = new AbortController();
    const deck = this.idle;
    const prepared: Prepared = { candidate, deck, ready: false, controller };
    this.prepared = prepared;
    try {
      if (!(await this.deps.isFullyCached(candidate.trackId))) {
        this.notCachedAt = { trackId: candidate.trackId, at: performance.now() };
        if (this.prepared === prepared) this.prepared = null;
        return;
      }
      if (controller.signal.aborted) return;
      if (this.fadeWantedMs() > 0) {
        await Promise.race([this.measure(candidate.trackId), new Promise<void>((resolve) => this.later(resolve, AUDIBLE_WAIT_MS))]);
        if (controller.signal.aborted) return;
      }
      const element = deck.element;
      deck.trackId = candidate.trackId;
      deck.token = -1;
      this.applyTempo(element, candidate.tempo);
      element.volume = this.volume;
      this.graph?.presetLoudness(deck.index, this.trackGains.get(candidate.trackId) ?? 0);
      const gain = this.gainOf(deck);
      if (gain && this.context) {
        gain.cancelScheduledValues(this.context.currentTime);
        gain.setValueAtTime(0, this.context.currentTime);
      }
      const ready = waitFor(element, "canplaythrough", controller.signal, PREPARE_CAP_MS);
      element.src = this.deps.cacheUrl(candidate.trackId);
      await ready;
      const start = this.heardSpan(deck).startMs;
      const seeked = waitFor(element, "seeked", controller.signal, PREPARE_CAP_MS);
      element.currentTime = start / 1000;
      await seeked;
      prepared.ready = true;
      this.rearm();
    } catch (error) {
      if (controller.signal.aborted) return;
      this.deps.log("deck preparation failed", error);
      void this.deps.dropCached(candidate.trackId);
      if (this.prepared === prepared) this.prepared = null;
    }
  }

  private discardPrepared(): void {
    const prepared = this.prepared;
    if (!prepared) return;
    this.prepared = null;
    prepared.controller.abort();
    if (this.armTimer) clearTimeout(this.armTimer);
    this.armTimer = null;
  }

  get lookaheadMs(): number {
    if (this.latencies.length === 0) return LOOKAHEAD_START_MS;
    const average = this.latencies.reduce((a, b) => a + b, 0) / this.latencies.length;
    return Math.min(LOOKAHEAD_MAX_MS, Math.max(0, average));
  }

  private rearm(): void {
    if (this.armTimer) clearTimeout(this.armTimer);
    this.armTimer = null;
    const prepared = this.prepared;
    if (!prepared?.ready || this.switching || this.pauseTimer || this.active.element.paused) return;
    const active = this.active;
    const rate = active.element.playbackRate || 1;
    const context = this.deps.transitionContext();
    const plan = this.policy({
      current: this.heardSpan(active),
      next: this.heardSpan(prepared.deck),
      rate,
      crossfadeSeconds: context.crossfadeSeconds,
      nextReady: true,
      tempo: { current: this.tempo, next: prepared.candidate.tempo },
      reverb: { current: context.reverbCurrent, next: context.reverbNext },
      repeat: context.repeat,
      abLoop: context.abLoop,
      sleepAtTrackEnd: context.sleepAtTrackEnd,
    });
    if (plan.kind === "none") return;
    const waitMs = (plan.startAtMediaMs - active.element.currentTime * 1000) / rate - this.lookaheadMs;
    this.armTimer = setTimeout(
      () => {
        this.armTimer = null;
        this.startSwitch(plan.kind === "none" ? "plain" : plan.kind, plan.fadeMs);
      },
      Math.max(0, waitMs),
    );
  }

  switchNow(entryId: string, token: number): boolean {
    if (!this.prepared?.ready || this.prepared.candidate.entryId !== entryId || this.switching) return false;
    this.startSwitch("crossfade", Math.max(MANUAL_SKIP_MS, Math.min(this.fadeWantedMs(), MANUAL_FADE_MAX_MS)), token);
    return true;
  }

  private startSwitch(kind: "crossfade" | "gapless" | "plain", fadeMs: number, token?: number): void {
    const prepared = this.prepared;
    if (!prepared?.ready || this.switching || !this.context) return;
    this.prepared = null;
    if (this.armTimer) clearTimeout(this.armTimer);
    this.armTimer = null;
    const outgoing = this.active;
    const incoming = prepared.deck;
    const started = performance.now();
    void incoming.element.play().then(
      () => {
        this.latencies = [...this.latencies, performance.now() - started].slice(-5);
      },
      (error: unknown) => {
        if ((error as { name?: string })?.name === "NotAllowedError") this.autoplayBlocked(outgoing, incoming);
      },
    );
    const now = this.context.currentTime;
    const outParam = this.gainOf(outgoing)!;
    const inParam = this.gainOf(incoming)!;
    const envelope = kind === "gapless" ? GAPLESS_MS : kind === "plain" ? 0 : fadeMs;
    this.lastFadeMs = Math.max(envelope, kind === "plain" ? 20 : envelope);
    for (const param of [outParam, inParam]) this.hold(param, now);
    if (kind === "plain") {
      inParam.setValueAtTime(1, now);
      const spanEnd = this.spanOf(outgoing).endMs;
      const realEnd = Number.isFinite(outgoing.element.duration) ? outgoing.element.duration * 1000 : spanEnd;
      if (spanEnd < realEnd - 1) outParam.setValueCurveAtTime(raisedCosine(outParam.value, 0), now, PLAIN_TAIL_MS / 1000);
    } else {
      const { fadeIn, fadeOut } = equalPower();
      inParam.setValueCurveAtTime(fadeIn, now, envelope / 1000);
      // a song already dying away goes on from where it is
      const level = this.tail ? outParam.value : 1;
      outParam.setValueCurveAtTime(
        fadeOut.map((value) => value * level),
        now,
        envelope / 1000,
      );
    }
    this.tail = false;
    this.switching = true;
    this.outgoing = outgoing;
    this.activeIndex = incoming.index;
    incoming.token = token ?? outgoing.token;
    for (const listener of this.elementListeners) listener(incoming.element);
    if (token === undefined) for (const listener of this.switchListeners) listener(prepared.candidate.entryId);
    this.finishTimer = setTimeout(() => this.finishSwitch(), envelope + FINISH_EXTRA_MS);
  }

  private finishSwitch(): void {
    this.finishTimer = null;
    this.outgoing?.element.pause();
    this.outgoing = null;
    this.switching = false;
    this.maybePrepare();
  }

  private cancelTransition(fadeOutgoing: boolean): void {
    this.discardPrepared();
    if (!this.switching) return;
    if (this.finishTimer) clearTimeout(this.finishTimer);
    this.finishTimer = null;
    const outgoing = this.outgoing;
    this.switching = false;
    this.outgoing = null;
    if (!outgoing || !this.context) return;
    this.fade(this.active, 1, PLAIN_TAIL_MS);
    if (fadeOutgoing) {
      this.fade(outgoing, 0, PLAIN_TAIL_MS);
      this.later(() => outgoing.element.pause(), PLAIN_TAIL_MS);
    } else {
      outgoing.element.pause();
    }
  }

  private autoplayBlocked(outgoing: Deck, incoming: Deck): void {
    if (this.finishTimer) clearTimeout(this.finishTimer);
    this.finishTimer = null;
    this.switching = false;
    this.outgoing = null;
    this.activeIndex = outgoing.index;
    const now = this.context?.currentTime ?? 0;
    for (const deck of [outgoing, incoming]) {
      const param = this.gainOf(deck);
      if (param) this.hold(param, now);
    }
    const event: DeckEvent = { type: "pause", token: outgoing.token, positionMs: outgoing.element.currentTime * 1000, durationMs: 0, enoughData: true };
    outgoing.element.pause();
    for (const listener of this.listeners) listener({ ...event });
  }
}
