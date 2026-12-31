import * as THREE from "three";
import type { HoloSpec } from "../hologram";
import type { BuiltHologram, Cloud } from "./hologramGeometry";
import type { Flat } from "./hologramWorker";

let worker: Worker | null = null;
let last = 0;
const waiting = new Map<number, { resolve: (flat: Flat) => void; reject: (error: Error) => void }>();
function ask(spec: HoloSpec, data: ArrayBuffer | null) {
  if (!worker) {
    worker = new Worker(new URL("./hologramWorker.ts", import.meta.url), { type: "module" });
    worker.onmessage = ({ data: { id, flat, error } }) => { const job = waiting.get(id); waiting.delete(id); if (flat) job?.resolve(flat); else job?.reject(new Error(error)); };
    worker.onerror = ({ message }) => { for (const { reject } of waiting.values()) reject(new Error(message || "The hologram worker stopped.")); waiting.clear(); worker?.terminate(); worker = null; };
  }
  const id = last += 1, transfer = data ? [data] : [];
  return new Promise<Flat>((resolve, reject) => { waiting.set(id, { resolve, reject }); worker!.postMessage({ id, spec, data }, transfer); });
}

const geometryOf = ({ index, attributes }: Flat["cloud"]) => {
  const geometry = new THREE.BufferGeometry();
  if (index) geometry.setIndex(new THREE.BufferAttribute(index, 1));
  for (const [name, { array, itemSize }] of Object.entries(attributes)) geometry.setAttribute(name, new THREE.BufferAttribute(array, itemSize));
  return geometry;
};

/** Fetches a model when there is one, and builds the object and its dots on another thread. */
export async function loadHologram(spec: HoloSpec): Promise<{ built: BuiltHologram } & Cloud> {
  let data: ArrayBuffer | null = null;
  if (spec.model) {
    const response = await fetch(`/api/model/${spec.model.uid}`);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    data = await response.arrayBuffer();
  }
  const flat = await ask(spec, data);
  const textures = flat.textures.map(({ image, wrap, colorSpace, matrix, mipmaps }) => {
    const texture = new THREE.Texture(image, THREE.UVMapping, ...wrap);
    Object.assign(texture, { flipY: false, colorSpace, generateMipmaps: mipmaps, matrixAutoUpdate: false, needsUpdate: true });
    texture.matrix.fromArray(matrix);
    return texture;
  });
  const parts = flat.parts.map(({ name, inside, box, away, spin, lines, surfaces }) => {
    const bounds = new THREE.Box3(new THREE.Vector3(...box.slice(0, 3)), new THREE.Vector3(...box.slice(3)));
    return {
      name, inside, box: bounds, away: new THREE.Vector3(...away), spin: spin && { axis: new THREE.Vector3(...spin.axis), pivot: new THREE.Vector3(...spin.pivot), speed: spin.speed }, lines: lines && geometryOf(lines),
      surfaces: surfaces.map(({ geometry, color, emissive, map, emissiveMap, ...rest }) => ({ ...rest, geometry: geometryOf(geometry), color: new THREE.Color(...color), emissive: new THREE.Color(...emissive), map: textures[map] ?? null, emissiveMap: textures[emissiveMap] ?? null })),
    };
  });
  return { built: { parts, fit: new THREE.Matrix4().fromArray(flat.fit), bottom: flat.bottom, top: flat.top, size: new THREE.Vector3(...flat.size) }, gap: flat.gap, cloud: geometryOf(flat.cloud) };
}
