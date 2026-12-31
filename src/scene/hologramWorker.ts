/** Reads and builds holograms beside the window, so that nothing on screen stops while a large model is taken in. */
import * as THREE from "three";
import type { HoloSpec } from "../hologram";
import { buildHologram, buildParts, scatter } from "./hologramGeometry";
import type { BuiltHologram, Surface } from "./hologramGeometry";
import { readModel } from "./realModel";

type Arrays = { index: Uint32Array | null; attributes: Record<string, { array: Float32Array; itemSize: number }> };
type FlatTexture = { image: ImageBitmap; wrap: [THREE.Wrapping, THREE.Wrapping]; colorSpace: string; matrix: number[]; mipmaps: boolean };
type FlatSurface = Omit<Surface, "geometry" | "color" | "emissive" | "map" | "emissiveMap"> & { geometry: Arrays; color: number[]; emissive: number[]; map: number; emissiveMap: number };
/** A hologram as plain data, the only kind that can go from one thread to another. */
export type Flat = {
  parts: Array<{ name: string; inside?: boolean; box: number[]; away: number[]; spin?: { axis: number[]; pivot: number[]; speed: number }; lines: Arrays | null; surfaces: FlatSurface[] }>;
  textures: FlatTexture[]; fit: number[]; bottom: number; top: number; size: number[]; gap: number; cloud: Arrays;
};

const flatten = (geometry: THREE.BufferGeometry): Arrays => ({
  index: geometry.index ? Uint32Array.from(geometry.index.array) : null,
  attributes: Object.fromEntries(Object.entries(geometry.attributes).map(([name, { array, itemSize }]) => [name, { array: array instanceof Float32Array ? array : Float32Array.from(array), itemSize }])),
});

function pack(built: BuiltHologram): Flat {
  const { gap, cloud } = scatter(built);
  const textures: FlatTexture[] = [], known = new Map<THREE.Texture, number>();
  const texture = (map: THREE.Texture | null) => {
    if (!map?.image) return -1;
    if (!known.has(map)) {
      known.set(map, textures.length);
      map.updateMatrix();
      textures.push({ image: map.image as ImageBitmap, wrap: [map.wrapS, map.wrapT], colorSpace: map.colorSpace, matrix: map.matrix.toArray(), mipmaps: map.generateMipmaps });
    }
    return known.get(map)!;
  };
  return {
    parts: built.parts.map(({ name, inside, box, away, spin, lines, surfaces }) => ({
      name, inside, box: [...box.min.toArray(), ...box.max.toArray()], away: away.toArray(), spin: spin && { axis: spin.axis.toArray(), pivot: spin.pivot.toArray(), speed: spin.speed }, lines: lines && flatten(lines),
      surfaces: surfaces.map(({ geometry, color, emissive, map, emissiveMap, ...rest }) => ({ ...rest, geometry: flatten(geometry), color: color.toArray(), emissive: emissive.toArray(), map: texture(map), emissiveMap: texture(emissiveMap) })),
    })),
    textures, fit: built.fit.toArray(), bottom: built.bottom, top: built.top, size: built.size.toArray(), gap, cloud: flatten(cloud),
  };
}

self.onmessage = async ({ data: { id, spec, data } }: MessageEvent<{ id: number; spec: HoloSpec; data: ArrayBuffer | null }>) => {
  try {
    const flat = pack(data ? await readModel(data, buildParts(spec)) : buildHologram(spec));
    const buffers = new Set<Transferable>(flat.textures.map(({ image }) => image));
    const give = (arrays: Arrays | null) => { if (!arrays) return; if (arrays.index) buffers.add(arrays.index.buffer); for (const { array } of Object.values(arrays.attributes)) buffers.add(array.buffer); };
    give(flat.cloud);
    for (const { lines, surfaces } of flat.parts) { give(lines); for (const { geometry } of surfaces) give(geometry); }
    self.postMessage({ id, flat }, { transfer: [...buffers] });
  } catch (error) { self.postMessage({ id, error: String(error) }); }
};
