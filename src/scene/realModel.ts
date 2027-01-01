import * as THREE from "three";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { DRACOLoader } from "three/examples/jsm/loaders/DRACOLoader.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import type { BuiltHologram, BuiltPart, Surface } from "./hologramGeometry";
import { fitHologram, joined } from "./hologramGeometry";

const MAX_PARTS = 48;
/** Splitting looks at every corner of every triangle, which is not worth a long pause. */
const MAX_SPLIT = 400_000;
/** A picture of 4096 by 4096 takes 85 MB once it is unpacked, and a model can bring a dozen. */
const MAX_PICTURE = 1024;

type Piece = { name: string; surfaces: Surface[]; box: THREE.Box3 };

const numbers = (attribute: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, size: number) => {
  const values = new Float32Array(attribute.count * size);
  for (let index = 0; index < attribute.count; index += 1) for (let part = 0; part < size; part += 1) values[index * size + part] = attribute.getComponent(index, part);
  return values;
};

/** The mesh where it stands in the scene, in its resting pose, with plain attributes. */
function bake(mesh: THREE.Mesh, channel: number): THREE.BufferGeometry | null {
  const { position, normal, color } = mesh.geometry.attributes;
  if (!position?.count) return null;
  const baked = new THREE.BufferGeometry();
  const posed = (mesh as THREE.SkinnedMesh).isSkinnedMesh || Boolean(mesh.geometry.morphAttributes.position);
  const points = numbers(position, 3);
  if (posed) {
    const point = new THREE.Vector3();
    for (let index = 0; index < position.count; index += 1) mesh.getVertexPosition(index, point).toArray(points, index * 3);
  }
  baked.setAttribute("position", new THREE.BufferAttribute(points, 3));
  if (normal && !posed) baked.setAttribute("normal", new THREE.BufferAttribute(numbers(normal, 3), 3));
  const uv = mesh.geometry.attributes[channel ? `uv${channel}` : "uv"];
  baked.setAttribute("uv", uv ? new THREE.BufferAttribute(numbers(uv, 2), 2) : new THREE.BufferAttribute(new Float32Array(position.count * 2), 2));
  if (color) baked.setAttribute("color", new THREE.BufferAttribute(numbers(color, 3), 3));
  const index = mesh.geometry.index;
  baked.setIndex(index ? new THREE.BufferAttribute(Uint32Array.from(index.array), 1) : new THREE.BufferAttribute(Uint32Array.from({ length: position.count }, (_, at) => at), 1));
  if (!baked.attributes.normal) baked.computeVertexNormals();
  return baked.applyMatrix4(mesh.matrixWorld);
}

/** Groups the triangles that hang together. Corners in the same place count as one, because files split them along seams. */
export function looseParts(position: ArrayLike<number>, index: ArrayLike<number>): number[][] {
  const corners = position.length / 3;
  const size = new THREE.Box3().setFromArray(position as number[]).getSize(new THREE.Vector3()).length() || 1;
  const step = size / 20000;
  const first = new Map<string, number>();
  const parent = new Uint32Array(corners);
  for (let at = 0; at < corners; at += 1) {
    const key = `${Math.round(position[at * 3] / step)},${Math.round(position[at * 3 + 1] / step)},${Math.round(position[at * 3 + 2] / step)}`;
    const known = first.get(key);
    if (known === undefined) first.set(key, at);
    parent[at] = known ?? at;
  }
  const root = (at: number) => { while (parent[at] !== at) { parent[at] = parent[parent[at]]; at = parent[at]; } return at; };
  for (let at = 0; at < index.length; at += 3) {
    const a = root(index[at]);
    parent[root(index[at + 1])] = a;
    parent[root(index[at + 2])] = a;
  }
  const groups = new Map<number, number[]>();
  for (let at = 0; at < index.length; at += 3) {
    const key = root(index[at]);
    const group = groups.get(key);
    if (group) group.push(index[at], index[at + 1], index[at + 2]); else groups.set(key, [index[at], index[at + 1], index[at + 2]]);
  }
  return [...groups.values()];
}

/** Names such as "Object_12" say nothing. */
const realName = (name: string) => (/^(?:object|mesh|node|polygon|polysurface|material|default|group|geometry|root|cube|sphere|cylinder|plane|circle|cone|torus|scene|model|sketchfab|defaultmaterial|lambert|phong|blinn|initialshadinggroup|low|high|poly|part|obj|fbx|\W|_|\d|\s)*$/i.test(name) ? "" : name.replace(/[_.]+/g, " ").replace(/(?<=[a-z])(?=[A-Z])/g, " ").replace(/\s*\d+$/, "").trim().slice(0, 40));

async function surfaceLook(mesh: THREE.Mesh, parser: any): Promise<{ look: Omit<Surface, "geometry">; channel: number }> {
  const material = (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material) as THREE.MeshStandardMaterial;
  let { map, color } = material;
  // An older way to store colors that three.js no longer reads.
  const old = material.userData?.gltfExtensions?.KHR_materials_pbrSpecularGlossiness;
  if (old && !map) {
    if (Array.isArray(old.diffuseFactor)) color = new THREE.Color().fromArray(old.diffuseFactor);
    if (old.diffuseTexture) {
      map = await parser.getDependency("texture", old.diffuseTexture.index);
      if (map) map.colorSpace = THREE.SRGBColorSpace;
    }
  }
  // Clear glass is stored as a white surface that lets light through, and bare metal as a white one that mirrors the room.
  const clear = (material as THREE.MeshPhysicalMaterial).transmission ?? 0;
  if (!map && (material.metalness ?? 0) > 0.6) color = color.clone().multiplyScalar(0.3);
  return {
    channel: (map ?? material.emissiveMap)?.channel ?? 0,
    look: {
      color: color?.clone() ?? new THREE.Color(1, 1, 1), map: map ?? null, vertexColors: Boolean(mesh.geometry.attributes.color),
      emissive: material.emissive?.clone().multiplyScalar(material.emissiveIntensity ?? 1) ?? new THREE.Color(0, 0, 0), emissiveMap: material.emissiveMap ?? null,
      opacity: Math.max(0.12, (material.transparent ? material.opacity : 1) * (1 - 0.78 * clear)), cut: material.alphaTest || (material.transparent && map ? 0.35 : 0),
    },
  };
}

/** Leaves the pictures that are never shown packed: bumps, roughness and shade. */
const onlyColors = (parser: any) => ({
  name: "only-colors",
  beforeRoot: async () => {
    for (const material of parser.json.materials ?? []) {
      delete material.normalTexture;
      delete material.occlusionTexture;
      delete material.pbrMetallicRoughness?.metallicRoughnessTexture;
    }
  },
});

async function shrink(texture: THREE.Texture | null) {
  const image = texture?.image as ImageBitmap | undefined;
  if (!texture || !(image instanceof ImageBitmap) || Math.max(image.width, image.height) <= MAX_PICTURE) return;
  const scale = MAX_PICTURE / Math.max(image.width, image.height);
  texture.image = await createImageBitmap(image, { resizeWidth: Math.max(1, Math.round(image.width * scale)), resizeHeight: Math.max(1, Math.round(image.height * scale)), resizeQuality: "medium", premultiplyAlpha: "none", colorSpaceConversion: "none" });
  texture.needsUpdate = true;
  image.close();
}

/** Reads a .glb file and turns it into parts that stand on the projector. */
export async function readModel(data: ArrayBuffer, extras: BuiltPart[] = []): Promise<BuiltHologram> {
  // Many models are packed. The unpacker stands beside the app and is only fetched when one of them needs it.
  const draco = new DRACOLoader().setDecoderPath("/draco/").setWorkerLimit(2);
  const gltf = await new GLTFLoader().setDRACOLoader(draco).setMeshoptDecoder(MeshoptDecoder).register(onlyColors).parseAsync(data, "").finally(() => draco.dispose());
  gltf.scene.updateMatrixWorld(true);
  const meshes: THREE.Mesh[] = [];
  gltf.scene.traverseVisible((object) => { if ((object as THREE.Mesh).isMesh) meshes.push(object as THREE.Mesh); });
  const corners = meshes.reduce((sum, mesh) => sum + (mesh.geometry.attributes.position?.count ?? 0), 0);
  const split = meshes.length < 12 && corners < MAX_SPLIT;

  const pieces: Piece[] = [];
  for (const mesh of meshes) {
    const { look, channel } = await surfaceLook(mesh, gltf.parser);
    await shrink(look.map);
    await shrink(look.emissiveMap);
    const geometry = bake(mesh, channel);
    if (!geometry) continue;
    const name = realName(mesh.name) || realName(mesh.parent?.name ?? "");
    const groups = split ? looseParts(geometry.attributes.position.array, geometry.index!.array) : [];
    const parts = groups.length > 1 ? groups.map((index) => {
      // Every loose part shares the corners and has triangles of its own.
      const part = new THREE.BufferGeometry();
      for (const [key, attribute] of Object.entries(geometry.attributes)) part.setAttribute(key, attribute);
      return part.setIndex(new THREE.BufferAttribute(Uint32Array.from(index), 1));
    }) : [geometry];
    for (const part of parts) {
      const box = new THREE.Box3(), point = new THREE.Vector3(), index = part.index!.array;
      for (const at of index) box.expandByPoint(point.fromBufferAttribute(part.attributes.position as THREE.BufferAttribute, at));
      if (Number.isFinite(box.min.x + box.max.x)) pieces.push({ name, surfaces: [{ geometry: part, ...look }], box });
    }
  }
  if (!pieces.length) throw new Error("The file has nothing to show.");

  // The biggest pieces are the parts. Screws, seams and eyelashes go with the part they sit on.
  const reach = (piece: Piece) => piece.box.getSize(new THREE.Vector3()).length();
  pieces.sort((a, b) => reach(b) - reach(a));
  const whole = pieces.reduce((box, piece) => box.union(piece.box), new THREE.Box3()).getSize(new THREE.Vector3()).length();
  const main = pieces.filter((piece, index) => index === 0 || (index < MAX_PARTS && reach(piece) > whole * 0.045));
  const center = new THREE.Vector3();
  for (const piece of pieces) {
    if (main.includes(piece)) continue;
    piece.box.getCenter(center);
    // The first is often the body; a detail belongs to the smallest part that it touches.
    const home = main.map((part) => ({ part, away: part.box.distanceToPoint(center), size: reach(part) })).sort((a, b) => a.away - b.away || a.size - b.size)[0].part;
    home.surfaces.push(...piece.surfaces);
    home.box.union(piece.box);
  }
  return fitHologram(main.map(({ name, surfaces, box }): BuiltPart => ({ name, surfaces: joined(surfaces), lines: null, box, away: new THREE.Vector3() })), extras);
}
