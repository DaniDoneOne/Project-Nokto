import * as THREE from "three";
import type { Body } from "../themes";
import { FIGURES } from "./figures";
import type { Built } from "./figures";
import type { Shape } from "./shapes";
import { HOME } from "./shapes";

let worker: Worker | null = null, last = 0;
const waiting = new Map<number, (made: any) => void>();
function ask<T>(job: object): Promise<T> {
  worker ??= Object.assign(new Worker(new URL("./cubesWorker.ts", import.meta.url), { type: "module" }), { onmessage: ({ data: { id, made } }: MessageEvent) => { waiting.get(id)?.(made); waiting.delete(id); } });
  const id = (last += 1);
  return new Promise((resolve) => { waiting.set(id, resolve); worker!.postMessage({ id, ...job }); });
}

const bodies = new Map<string, THREE.BufferGeometry>(), coming = new Map<string, Promise<void>>();
export const isEye = (kind: Body["core"]): kind is "eye" | "slit" => kind === "eye" || kind === "slit";
/** The cubes of a body, once they are there. They are kept: a body that comes back is there at once. */
export const eyeOf = (who: "eye" | "slit", cell: number) => bodies.get(`${who} ${cell}`);
export function loadEye(who: "eye" | "slit", cell: number): Promise<void> {
  const key = `${who} ${cell}`;
  if (!coming.has(key)) coming.set(key, ask<Float32Array[]>({ who, cell }).then((arrays) => {
    const geometry = new THREE.BufferGeometry();
    ["position", "aOut", "aLook"].forEach((name, index) => geometry.setAttribute(name, new THREE.BufferAttribute(arrays[index], 3)));
    bodies.set(key, geometry);
  }));
  return coming.get(key)!;
}

/** The figures that are ready, each with its cubes in a texture. */
const figures: Array<{ shape: Shape; seats: THREE.DataTexture }> = [];
let started = false;
/** Fetches them one after the other, in quiet moments. */
export async function loadFigures() {
  if (started) return;
  started = true;
  for (let figure = 0; figure < FIGURES.length; figure += 1) {
    const { count, cell, data } = await ask<Built>({ figure });
    const seats = new THREE.DataTexture(data, 128, 128, THREE.RGBAFormat, THREE.FloatType);
    seats.needsUpdate = true;
    figures.push({ shape: { a: [100 + figure, count, cell, 0], b: [0, 0, 0, 1], flat: Boolean(FIGURES[figure].flat) }, seats });
  }
}
/** Another one than the last. Himself, as long as none is ready. */
export function randomFigure(last: Shape): Shape {
  const others = figures.filter(({ shape }) => shape !== last);
  return others[Math.floor(Math.random() * others.length)]?.shape ?? HOME;
}
export const seatsOf = (shape: Shape) => figures.find((figure) => figure.shape === shape)?.seats ?? null;
