import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { blueprint } from "./blueprint.ts";
import type { HoloPart, HoloSpec } from "../../electron/hologram";

/** One mesh and how it looks in daylight. */
export type Surface = {
  geometry: THREE.BufferGeometry; color: THREE.Color; map: THREE.Texture | null; vertexColors: boolean;
  emissive: THREE.Color; emissiveMap: THREE.Texture | null; opacity: number;
  /** Below this much alpha there is a hole. */
  cut: number;
  /** Designed parts without a color of their own use one of the look: 0 main, 1 accent, 2 bright. */
  tone?: number;
  /** An outer shell: closed as a solid object, and thin enough to look through in the other two looks. */
  veil?: boolean;
  /** Not a surface but a window into another space (1 NOKTO, 2 Vektra), or the light that leaks out of it (3, 4). */
  portal?: number;
};
/** `inside`: it stays whole when the object is cut open. */
export type BuiltPart = { inside?: boolean; name: string; surfaces: Surface[]; lines: THREE.BufferGeometry | null; box: THREE.Box3; away: THREE.Vector3;
  /** Where it goes when the object is taken apart, if it is not simply away from the middle. */
  out?: THREE.Vector3;
  /** It turns all the time, in radians a second. */
  spin?: { axis: THREE.Vector3; pivot: THREE.Vector3; speed: number } };
/** `fit` puts the object on the projector, whatever units it was made in. `bottom` and `top` are measured there. */
export type BuiltHologram = { parts: BuiltPart[]; fit: THREE.Matrix4; bottom: number; top: number; /** On the projector. */ size: THREE.Vector3 };

const MAX_COPIES = 96;
const HEIGHT = 3, WIDTH = 4.2;
const v2 = (points: number[][]) => points.map(([x, y]) => new THREE.Vector2(x, y));

/** A closed curve through the points. */
const flowing = (points: number[][], fine: number) => new THREE.CatmullRomCurve3(points.map(([x, y]) => new THREE.Vector3(x, y, 0)), true).getPoints(points.length * fine).slice(0, -1).map(({ x, y }) => new THREE.Vector2(x, y));

/** A round solid with a piece cut out, closed by flat faces. What is left out ends at the front right, where you look in. */
function opened(profile: number[][], sweep: number, fine: number) {
  const angle = THREE.MathUtils.degToRad(sweep), start = Math.PI / 2, reach = Math.max(...profile.map(([x]) => x));
  const side = new THREE.LatheGeometry(v2(profile), Math.max(8, Math.round((40 * fine * sweep) / 360)), start, angle);
  const face = new THREE.ShapeGeometry(new THREE.Shape(v2([[0, profile[0][1]], ...profile, [0, profile[profile.length - 1][1]]])));
  // Faces of nested solids lie in one plane: the smaller one stands out a little, or the two would flicker.
  const faces = [start, start + angle].map((turn, end) => face.clone().translate(0, 0, (end ? -1 : 1) * -0.012 * reach).rotateY(turn - Math.PI / 2));
  return mergeGeometries([side, ...faces].map((geometry) => only(geometry, ["position", "normal"])))!;
}

function solid(part: HoloPart, fine: number): THREE.BufferGeometry {
  const [a = 0, b = 0, c = 0] = part.size;
  if (part.sweep < 360) {
    if (part.shape === "ellipsoid") return opened(Array.from({ length: 25 }, (_, step) => [Math.sin((step / 24) * Math.PI), -Math.cos((step / 24) * Math.PI)]), part.sweep, fine).scale(a, b, c);
    if (part.shape === "cylinder") return opened([[0, -c / 2], [b, -c / 2], [a, c / 2], [0, c / 2]], part.sweep, fine);
    if (part.shape === "lathe") return opened(part.points.map(([x, y]) => [Math.abs(x), y]), part.sweep, fine);
  }
  switch (part.shape) {
    case "box": return part.soft > 0 && Math.min(a, b, c) > 0 ? new RoundedBoxGeometry(a, b, c, fine < 1 ? 1 : 3, Math.min(a, b, c) * 0.49 * part.soft) : new THREE.BoxGeometry(a, b, c);
    case "ellipsoid": return new THREE.SphereGeometry(1, 30 * fine, 20 * fine).scale(a, b, c);
    case "cylinder": return new THREE.CylinderGeometry(a, b, c, 40 * fine);
    case "torus": return new THREE.TorusGeometry(a, b, 14 * fine, 48 * fine);
    case "lathe": return new THREE.LatheGeometry(v2(part.points.map(([x, y]) => [Math.abs(x), y])), 40 * fine);
    case "extrude": {
      const bevel = Math.min(a * 0.12, 0.04);
      return new THREE.ExtrudeGeometry(new THREE.Shape(part.soft > 0 ? flowing(part.points, fine < 1 ? 2 : 4) : v2(part.points)), { depth: Math.max(0.005, a - bevel * 2), bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 1, curveSegments: 1 }).translate(0, 0, -a / 2 + bevel);
    }
    case "tube": {
      const path = new THREE.CatmullRomCurve3(part.points.map(([x, y, z]) => new THREE.Vector3(x, y, z)));
      const steps = Math.max(8, part.points.length * 6) * fine, sides = Math.round(12 * fine);
      const from = Math.max(a, 0.001), to = part.size.length > 1 ? b : a;
      const tube = new THREE.TubeGeometry(path, steps, from, sides);
      // Every ring of the tube shrinks towards the path, so that horns and tails end in a point.
      const corners = tube.attributes.position, corner = new THREE.Vector3();
      for (let ring = 0; to !== from && ring <= steps; ring += 1) {
        const middle = path.getPointAt(ring / steps);
        for (let side = 0; side <= sides; side += 1) {
          const index = ring * (sides + 1) + side;
          corner.fromBufferAttribute(corners, index).sub(middle).multiplyScalar(1 + (to / from - 1) * (ring / steps)).add(middle);
          corners.setXYZ(index, corner.x, corner.y, corner.z);
        }
      }
      return tube;
    }
  }
}

/** Sharp edges for flat solids; a light grid for round ones, which have no edges to draw. */
function outline(part: HoloPart) {
  const round = (part.shape === "box" && part.soft > 0.5) || part.shape === "ellipsoid" || part.shape === "lathe" || part.shape === "torus" || part.shape === "tube";
  return new THREE.EdgesGeometry(solid(part, round ? 0.5 : 1), round ? 1 : 24);
}

/** Every copy of a part, as one matrix each. */
function placements(part: HoloPart, size: THREE.Box3) {
  const own = new THREE.Matrix4().compose(
    new THREE.Vector3(...part.at),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(...part.turn.map((degrees) => THREE.MathUtils.degToRad(degrees)) as [number, number, number])),
    new THREE.Vector3(1, 1, 1),
  );
  const mirrors = [new THREE.Matrix4()];
  if (part.mirror) {
    const box = size.clone().applyMatrix4(own);
    // A part that already sits in the middle would only be drawn twice in one place.
    if (Math.abs(box.min[part.mirror] + box.max[part.mirror]) > 0.002) mirrors.push(new THREE.Matrix4().makeScale(part.mirror === "x" ? -1 : 1, part.mirror === "y" ? -1 : 1, part.mirror === "z" ? -1 : 1));
  }
  const all: THREE.Matrix4[] = [];
  for (let step = 0; step < part.row; step += 1) for (let turn = 0; turn < part.ring; turn += 1) for (const mirror of mirrors) {
    if (all.length >= MAX_COPIES) return all;
    all.push(new THREE.Matrix4().makeRotationY((turn / part.ring) * Math.PI * 2).multiply(mirror).multiply(new THREE.Matrix4().makeTranslation(part.step[0] * step, part.step[1] * step, part.step[2] * step)).multiply(own));
  }
  return all;
}

const only = (geometry: THREE.BufferGeometry, names: string[]) => {
  const plain = geometry.index ? geometry.toNonIndexed() : geometry;
  for (const name of Object.keys(plain.attributes)) if (!names.includes(name)) plain.deleteAttribute(name);
  return plain;
};

/** Finds the size of the whole, and the way each part moves when it is taken apart. */
export function fitHologram(parts: BuiltPart[], extras: BuiltPart[] = []): BuiltHologram {
  const whole = parts.reduce((box, part) => box.union(part.box), new THREE.Box3());
  const size = whole.getSize(new THREE.Vector3()), middle = whole.getCenter(new THREE.Vector3());
  const scale = Math.min(HEIGHT / (size.y || 1), WIDTH / (Math.hypot(size.x, size.z) || 1));
  const fit = new THREE.Matrix4().makeScale(scale, scale, scale).multiply(new THREE.Matrix4().makeTranslation(-middle.x, -middle.y, -middle.z));
  // Added parts were designed on the projector, so they go back into the units of the model.
  const back = fit.clone().invert();
  for (const { surfaces, lines, box } of extras) {
    for (const { geometry } of surfaces) geometry.applyMatrix4(back);
    lines?.applyMatrix4(back);
    box.applyMatrix4(back);
  }
  const all = [...parts, ...extras];
  /** Layers around one centre leave to the side, one after the other. */
  let layer = 0;
  for (const part of all.sort((one, two) => (one.inside && two.inside ? two.box.getSize(new THREE.Vector3()).length() - one.box.getSize(new THREE.Vector3()).length() : 0))) {
    // Set by hand, because loose parts of one mesh share its corners and would all claim its full size.
    for (const geometry of [...part.surfaces.map((surface) => surface.geometry), ...(part.lines ? [part.lines] : [])]) {
      geometry.boundingBox = part.box.clone();
      geometry.boundingSphere = part.box.getBoundingSphere(new THREE.Sphere());
    }
    if (part.out) { part.away = part.out; continue; }
    const way = part.box.getCenter(new THREE.Vector3()).sub(middle);
    // Copies spread around the middle have no direction of their own: those move up a little instead.
    part.away = part.inside && way.length() * scale < 0.3 ? new THREE.Vector3(((layer += 1) * 0.9) / scale, 0, 0) : way.length() * scale > 0.08 ? way.multiplyScalar(0.85) : new THREE.Vector3(0, 0.02 / scale, 0);
  }
  return { parts: all, fit, size: size.multiplyScalar(scale), bottom: (-size.y / 2) * scale, top: (size.y / 2) * scale };
}

/** Turns a design into meshes. */
export const buildHologram = (spec: HoloSpec): BuiltHologram => fitHologram(spec.built ? blueprint(spec.built) : buildParts(spec));
export const buildParts = (spec: HoloSpec): BuiltPart[] => spec.parts.flatMap((part): BuiltPart[] => {
    const shape = only(solid(part, part.ring * part.row > 12 ? 0.5 : 1), ["position", "normal"]);
    shape.computeBoundingBox();
    if (!shape.attributes.position?.count || !Number.isFinite(shape.boundingBox!.min.x + shape.boundingBox!.max.x)) return [];
    const places = placements(part, shape.boundingBox!);
    const edges = only(outline(part), ["position"]);
    const geometry = mergeGeometries(places.map((place) => shape.clone().applyMatrix4(place)));
    if (!geometry) return [];
    geometry.computeBoundingBox();
    return [{
      name: part.name, inside: part.inside || part.sweep < 360, box: geometry.boundingBox!.clone(), away: new THREE.Vector3(),
      lines: edges.attributes.position?.count ? mergeGeometries(places.map((place) => edges.clone().applyMatrix4(place))) : null,
      surfaces: [{ geometry, color: new THREE.Color(part.color || TONES[part.tone]), map: null, vertexColors: false, emissive: new THREE.Color(0), emissiveMap: null, opacity: 1, cut: 0, ...(part.color ? {} : { tone: part.tone }) }],
    }];
});

/** The largest number that divides both. */
const shares = (a: number, b: number): number => (b ? shares(b, a % b) : a);

/** The size of one cube on the projector: so small that curves stay curves. Large objects get larger ones, so that no PC has to draw more than this many. */
const CUBE = 0.0105;
export const MOST_DOTS = 200_000;
/** The share of cubes that is left of a shell that one can look through. */
const VEIL = 1 / 5;
/** What a dot knows: its place, direction, color, glow, and which part it belongs to, which color of the look it wears (0 none), and whether it is an inside. */
const DOT = { position: 3, normal: 3, color: 3, aGlow: 3, aInfo: 3 } as const;
export type Cloud = { gap: number; cloud: THREE.BufferGeometry };

/** Reads colors out of a texture, as linear values. */
function pixels(map: THREE.Texture | null): ((u: number, v: number, out: number[]) => void) | null {
  const image = map?.image as ImageBitmap | undefined;
  if (!map || !image?.width) return null;
  const width = Math.min(1024, image.width), height = Math.min(1024, image.height);
  const pen = new OffscreenCanvas(width, height).getContext("2d", { willReadFrequently: true })!;
  pen.drawImage(image, 0, 0, width, height);
  const { data } = pen.getImageData(0, 0, width, height);
  map.updateMatrix();
  const spot = new THREE.Vector2();
  return (u, v, out) => {
    spot.set(u, v).applyMatrix3(map.matrix);
    const at = (Math.min(height - 1, Math.floor((spot.y - Math.floor(spot.y)) * height)) * width + Math.min(width - 1, Math.floor((spot.x - Math.floor(spot.x)) * width))) * 4;
    for (let part = 0; part < 3; part += 1) out[part] = THREE.ColorManagement.enabled ? LINEAR[data[at + part]] : data[at + part] / 255;
    out[3] = data[at + 3] / 255;
  };
}
const LINEAR = Float32Array.from({ length: 256 }, (_, value) => (value / 255 <= 0.04045 ? value / 255 / 12.92 : ((value / 255 + 0.055) / 1.055) ** 2.4));

/**
 * Builds the object out of cubes that lie on one lattice, so that they stack without gaps. Points are spread evenly over all
 * surfaces, closer than the cubes are large, and the first one in a cell becomes its cube. Each cube carries everything it
 * needs, measured on the projector: models come in all units. The first part of the cloud covers the object as evenly as the
 * whole, so a slow PC can draw fewer.
 */
export function scatter({ parts, fit }: Pick<BuiltHologram, "parts" | "fit">, total = 0): Cloud {
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  const scale = fit.elements[0];
  const surfaces = parts.flatMap((part, index) => part.surfaces.filter(({ portal }) => !portal).map((surface) => ({ surface, index, inside: surface.veil ? 2 : part.inside ? 1 : 0 })));
  let whole = 0, drawn = 0;
  const areas = surfaces.map(({ surface: { veil, geometry: { index, attributes: { position } } } }) => {
    const list = new Float64Array(Math.floor((index ?? position).count / 3));
    for (let face = 0; face < list.length; face += 1) {
      const [i, j, k] = [0, 1, 2].map((at) => (index ? index.getX(face * 3 + at) : face * 3 + at));
      const area = b.fromBufferAttribute(position, j).sub(a.fromBufferAttribute(position, i)).cross(c.fromBufferAttribute(position, k).sub(a)).length() / 2 || 0;
      list[face] = area;
      whole += area; drawn += area * (veil ? VEIL : 1);
    }
    return list;
  });
  // A slanted surface passes through about one and a half times as many cells as a straight one.
  const size = total ? Math.sqrt((whole * scale * scale) / total) : Math.max(CUBE, Math.sqrt((drawn * scale * scale * 1.5) / MOST_DOTS));
  total = Math.max(2000, Math.round((whole * scale * scale * 4.6) / size ** 2));
  const step = whole / total;
  const loose = Object.fromEntries(Object.entries(DOT).map(([name, size]) => [name, new Float32Array((total + 1) * size)])) as Record<keyof typeof DOT, Float32Array>;
  const readers = new Map<THREE.Texture | null, ReturnType<typeof pixels>>();
  const reader = (map: THREE.Texture | null) => { if (!readers.has(map)) readers.set(map, pixels(map)); return readers.get(map)!; };
  const paint = [1, 1, 1, 1], light = [1, 1, 1, 1];
  let passed = 0, dots = 0, count = 0;
  const taken = new Set<number>();
  surfaces.forEach(({ surface, index: part, inside }, at) => {
    const { geometry, color, emissive, opacity, cut, tone, vertexColors } = surface;
    const { position, normal, uv, color: painted } = geometry.attributes;
    const colors = surface.map ? reader(surface.map) : null, glows = surface.emissiveMap ? reader(surface.emissiveMap) : null;
    for (let face = 0; face < areas[at].length; face += 1) {
      passed += areas[at][face];
      for (; step > 0 && (dots + 0.5) * step < passed; dots += 1) {
        // A sequence that fills a triangle without the clumps and holes of random numbers, and a nudge against its rows.
        const nudge = Math.min(1, 0.9 * Math.sqrt(step / areas[at][face]));
        let u = Math.min(1, Math.abs((dots * 0.7548776662466927) % 1 + (Math.random() - 0.5) * nudge)), v = Math.min(1, Math.abs((dots * 0.5698402909980532) % 1 + (Math.random() - 0.5) * nudge));
        if (u + v > 1) { u = 1 - u; v = 1 - v; }
        const [i, j, k] = [0, 1, 2].map((corner) => (geometry.index ? geometry.index.getX(face * 3 + corner) : face * 3 + corner));
        const mix = (from: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, way: number) => from.getComponent(i, way) * (1 - u - v) + from.getComponent(j, way) * u + from.getComponent(k, way) * v;
        // One cube in a cell for each part: parts can be taken apart. 1024 cells each way are more than the projector is wide.
        a.set(mix(position, 0), mix(position, 1), mix(position, 2)).applyMatrix4(fit).divideScalar(size).round();
        const cell = (((a.x + 512) * 1024 + a.y + 512) * 1024 + a.z + 512) * 512 + (part % 512);
        if (taken.has(cell)) continue;
        // A shell is a net: one cube in five.
        if (inside === 2 && (a.x + 2 * a.y + 3 * a.z) % 5) continue;
        if (uv) { colors?.(mix(uv, 0), mix(uv, 1), paint); glows?.(mix(uv, 0), mix(uv, 1), light); }
        // Holes get no dots, and glass gets few.
        if ((colors && paint[3] < cut) || (opacity < 0.9 && inside !== 2 && Math.random() > 0.25 + opacity * 0.5)) continue;
        taken.add(cell);
        a.multiplyScalar(size).toArray(loose.position, count * 3);
        if (normal) b.set(mix(normal, 0), mix(normal, 1), mix(normal, 2)).normalize().toArray(loose.normal, count * 3);
        if (color) color.toArray(loose.color, count * 3);
        if (emissive) emissive.toArray(loose.aGlow, count * 3);
        for (let way = 0; way < 3; way += 1) {
          loose.color[count * 3 + way] *= (colors ? paint[way] : 1) * (vertexColors && painted ? mix(painted, way) : 1);
          if (glows) loose.aGlow[count * 3 + way] *= light[way];
        }
        loose.aInfo.set([part, tone === undefined ? 0 : tone + 1, inside], count * 3);
        count += 1;
      }
    }
  });
  let stride = Math.max(1, Math.round(count * 0.618));
  while (shares(stride, count) > 1) stride += 1;
  const cloud = new THREE.BufferGeometry();
  for (const [name, size] of Object.entries(DOT) as Array<[keyof typeof DOT, number]>) {
    const mixed = new Float32Array(count * size);
    for (let dot = 0; dot < count; dot += 1) { const from = ((dot * stride) % count) * size; for (let way = 0; way < size; way += 1) mixed[dot * size + way] = loose[name][from + way]; }
    cloud.setAttribute(name, new THREE.BufferAttribute(mixed, size));
  }
  return { gap: size, cloud };
}

/** One surface for all that look the same. A model can have a thousand screws, and each would cost a draw of its own. */
export function joined(surfaces: Surface[]): Surface[] {
  const groups = new Map<string, Surface[]>();
  for (const surface of surfaces) {
    const key = [surface.map?.uuid, surface.color.getHexString(), surface.emissive.getHexString(), surface.emissiveMap?.uuid, surface.opacity, surface.cut, surface.vertexColors].join();
    const group = groups.get(key);
    if (group) group.push(surface); else groups.set(key, [surface]);
  }
  return [...groups.values()].map((same) => {
    const names = ["position", "normal", "uv", ...(same[0].vertexColors ? ["color"] : [])];
    const values: number[][] = names.map(() => []), corners: number[] = [];
    // Loose parts of one mesh share its corners. Each corner is copied once, and only when it is used.
    const known = new Map<unknown, Int32Array>();
    let count = 0;
    for (const { geometry: { index, attributes } } of same) {
      if (!known.has(attributes.position)) known.set(attributes.position, new Int32Array(attributes.position.count).fill(-1));
      const moved = known.get(attributes.position)!;
      for (let at = 0; at < index!.count; at += 1) {
        const corner = index!.getX(at);
        if (moved[corner] < 0) {
          moved[corner] = count;
          count += 1;
          names.forEach((name, slot) => { const from = attributes[name]; for (let way = 0; way < from.itemSize; way += 1) values[slot].push(from.getComponent(corner, way)); });
        }
        corners.push(moved[corner]);
      }
    }
    const geometry = new THREE.BufferGeometry().setIndex(new THREE.BufferAttribute(Uint32Array.from(corners), 1));
    names.forEach((name, slot) => geometry.setAttribute(name, new THREE.BufferAttribute(Float32Array.from(values[slot]), name === "uv" ? 2 : 3)));
    return { ...same[0], geometry };
  });
}

/** Stand-ins where a design gives no color and there is no look to borrow one from. */
const TONES = ["#8fa3b0", "#d9822b", "#f4f4f4"];

export function disposeHologram({ parts }: BuiltHologram) {
  for (const { surfaces, lines } of parts) {
    lines?.dispose();
    for (const { geometry, map, emissiveMap } of surfaces) { geometry.dispose(); map?.dispose(); emissiveMap?.dispose(); }
  }
}
