import { create } from "zustand";
import type { SceneId } from "../beta/sceneShader";
import type { AmbientId } from "./scenes";

/** What the swarm is made into. */
export type Shape =
  | { kind: "scene"; scene: SceneId | AmbientId; strength?: number }
  | { kind: "cover"; src: string; round?: number; relief?: number }
  | { kind: "words"; text: string };

/** A place on the page that asks the swarm to come there. */
export interface Anchor {
  id: number;
  element: HTMLElement;
  shape: Shape;
  /** The higher one is served; of equals the one that came last. */
  rank: number;
}

interface Swarm {
  anchors: readonly Anchor[];
  /** The swarm can be drawn here. */
  alive: boolean;
  /** The cover that lies at its place, so that the real picture may take over. */
  settled: string | null;
  /** Something lies over the whole swarm, so nobody would see it move. */
  covered: boolean;
}

export const useSwarm = create<Swarm>(() => ({ anchors: [], alive: false, settled: null, covered: false }));

let ids = 0;

export function placeAnchor(element: HTMLElement, shape: Shape, rank: number): { change(next: Shape): void; leave(): void } {
  const id = ++ids;
  const others = () => useSwarm.getState().anchors.filter((anchor) => anchor.id !== id);
  const put = (next: Shape) => useSwarm.setState({ anchors: [...others(), { id, element, shape: next, rank }] });
  put(shape);
  return {
    change: put,
    leave: () => useSwarm.setState({ anchors: others() }),
  };
}

export function chosenAnchor(anchors: readonly Anchor[]): Anchor | null {
  return anchors.reduce<Anchor | null>(
    (best, anchor) => (best === null || anchor.rank > best.rank || (anchor.rank === best.rank && anchor.id > best.id) ? anchor : best),
    null,
  );
}

export const sameShape = (one: Shape | null, two: Shape | null): boolean => JSON.stringify(one) === JSON.stringify(two);

export interface Blow {
  x: number;
  y: number;
  force: number;
}

const blows = new Set<(blow: Blow) => void>();

/** Sends a ring through the swarm from a point of the page. */
export const blowSwarm = (blow: Blow): void => blows.forEach((hear) => hear(blow));

export function onBlow(hear: (blow: Blow) => void): () => void {
  blows.add(hear);
  return () => void blows.delete(hear);
}
