/**
 * NOKTO and Vektra from the inside: every plate, gear, coil and pipe as a part of its own, around a core that is not from
 * here. The outside follows the same measures as the bodies in eyes.ts. Both look along +z.
 */
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { BuiltPart, Surface } from "./hologramGeometry";
import { BANDS, FACES, LIDS, RIM, SLIT } from "./eyes.ts";

const DEGREE = Math.PI / 180, TURN = Math.PI * 2;
const luck = (seed: number) => { const wild = Math.sin(seed * 127.1 + 311.7) * 43758.5453; return wild - Math.floor(wild); };
const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const X = v(1, 0, 0), Y = v(0, 1, 0), Z = v(0, 0, 1);
const STEEL = "#5a626e", DARK = "#2b303a", BLACK = "#14171c", PALE = "#b4bac4", CHROME = "#dfe5ee", COPPER = "#c0703a", GOLD = "#d9a441", BOARD = "#12352f", RUST = "#5b2a26", GUN = "#3a3438";

// ---- shapes
type Geometry = THREE.BufferGeometry;
type Piece = { shape: Geometry; color: string };
const piece = (color: string, shape: Geometry): Piece => ({ shape, color });
const moved = (shape: Geometry, x: number, y: number, z: number) => shape.translate(x, y, z);
/** Turns a shape that stands along y so that it points along `way`, and puts it at `at`. */
const along = (shape: Geometry, way: THREE.Vector3, at: THREE.Vector3) => shape.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(Y, way.clone().normalize())).translate(at.x, at.y, at.z);
const rod = (from: THREE.Vector3, to: THREE.Vector3, radius: number, sides = 8, end = radius) => along(new THREE.CylinderGeometry(end, radius, from.distanceTo(to), sides), to.clone().sub(from), from.clone().lerp(to, 0.5));
const box = (x: number, y: number, z: number) => new THREE.BoxGeometry(x, y, z);
/** A ring in the xy plane. */
const hoop = (radius: number, tube: number, sides = 6, steps = 72) => new THREE.TorusGeometry(radius, tube, sides, steps);
const pipe = (points: THREE.Vector3[], radius: number, steps = 32, closed = false, sides = 7) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points, closed), steps, radius, sides, closed);
/** A round thing around the z axis, from its outline (radius, z). */
const turned = (outline: Array<[number, number]>, steps = 72) => new THREE.LatheGeometry(outline.map(([x, z]) => new THREE.Vector2(x, z)), steps).rotateX(Math.PI / 2);
/** The same thing many times around the z axis. `make` gives it on the +x side. */
const around = (count: number, make: (index: number) => Geometry, from = 0) => Array.from({ length: count }, (_, index) => make(index).rotateZ(from + (index / count) * TURN));

/** A wheel with teeth, spokes and a hole, lying in the xy plane. */
function gear(radius: number, teeth: number, thick: number, { hole = radius * 0.2, inner = false, spokes = 0 } = {}) {
  const high = Math.min(0.045, (TURN * radius) / teeth / 2.1), outline: THREE.Vector2[] = [], ring = (r: number, steps: number) => new THREE.Path().absarc(0, 0, r, 0, TURN, true).getPoints(steps);
  for (let tooth = 0; tooth < teeth; tooth += 1) for (const [part, out] of [[0, 0], [0.18, 1], [0.48, 1], [0.66, 0]]) {
    const angle = ((tooth + part) / teeth) * TURN, r = radius + (inner ? -1 : 1) * high * out;
    outline.push(new THREE.Vector2(Math.cos(angle) * r, Math.sin(angle) * r));
  }
  const shape = inner ? new THREE.Shape(ring(radius + 0.05, 72)) : new THREE.Shape(outline);
  shape.holes.push(inner ? new THREE.Path(outline) : new THREE.Path(ring(hole, 20)));
  for (let spoke = 0; spoke < spokes; spoke += 1) {
    const from = ((spoke + 0.16) / spokes) * TURN, to = ((spoke + 0.84) / spokes) * TURN;
    shape.holes.push(new THREE.Path().absarc(0, 0, radius * 0.82, from, to, false).absarc(0, 0, radius * 0.42, to, from, true));
  }
  return new THREE.ExtrudeGeometry(shape, { depth: thick, bevelEnabled: false, curveSegments: 10 }).translate(0, 0, -thick / 2);
}

const outwards = (down: number, turn: number) => v(Math.sin(down) * Math.cos(turn), Math.sin(down) * Math.sin(turn), Math.cos(down));
/** A curved plate with slanted edges and cut corners: from and to as angles, how far out it begins, how thick it is. */
function plate([t0, t1]: [number, number], [p0, p1]: [number, number], radius: number, high: number, bevel = 0.024, cut = 0.42, rows = 7, columns = 11) {
  const line = (a: number, b: number, edge: number, steps: number): Array<[number, number]> => [[a, 0], [a, 0.72], [a + edge, 1], ...Array.from({ length: steps - 1 }, (_, step): [number, number] => [a + edge + ((b - a - 2 * edge) * (step + 1)) / steps, 1]), [b - edge, 1], [b, 0.72], [b, 0]];
  const down = line(t0, t1, bevel / radius, rows), turn = line(p0, p1, bevel / radius / Math.sin((t0 + t1) / 2), columns), position: number[] = [], index: number[] = [];
  for (const back of [false, true]) for (const [t, u] of down) for (const [p, w] of turn) {
    const a = (t - t0) / (t1 - t0), b = (p - p0) / (p1 - p0), over = Math.max(0, cut - Math.min(a, 1 - a) * 1.6 - Math.min(b, 1 - b) * 2.2);
    position.push(...outwards(t + (a < 0.5 ? 1 : -1) * over * (t1 - t0) * 0.32, p + (b < 0.5 ? 1 : -1) * over * (p1 - p0) * 0.24).multiplyScalar(radius + (back ? 0 : high * Math.min(u, w))).toArray());
  }
  const wide = turn.length, all = wide * down.length;
  for (const back of [0, all]) for (let i = 0; i < down.length - 1; i += 1) for (let j = 0; j < wide - 1; j += 1) {
    const a = back + i * wide + j, b = a + 1, c = a + wide, d = c + 1;
    index.push(...(back ? [a, b, c, b, d, c] : [a, c, b, b, c, d]));
  }
  const shape = new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
  shape.setIndex(index);
  shape.computeVertexNormals();
  return shape;
}

// ---- parts
type Spin = NonNullable<BuiltPart["spin"]>;
type Options = { /** Where it goes when everything is taken apart. */ out?: THREE.Vector3; spin?: Spin; shell?: boolean; /** Goes away with the shell when the object is cut open, because it would stand before the core. */ front?: boolean; glow?: Geometry[]; light?: string; extra?: Surface[] };
const spinning = (axis: THREE.Vector3, speed: number, pivot = v(0, 0, 0)): Spin => ({ axis: axis.clone().normalize(), pivot, speed });
const bare = (shape: Geometry) => {
  const plain = shape.index ? shape.toNonIndexed() : shape;
  for (const name of Object.keys(plain.attributes)) if (name !== "position" && name !== "normal") plain.deleteAttribute(name);
  return plain;
};
const surface = (geometry: Geometry, more: Partial<Surface> = {}): Surface => ({ geometry, color: new THREE.Color(1, 1, 1), map: null, vertexColors: false, emissive: new THREE.Color(0), emissiveMap: null, opacity: 1, cut: 0, ...more });
/** One part: all its metal in one surface that carries the colors, and all that glows in another. */
function part(name: string, pieces: Piece[], { out, spin, shell = false, front = false, glow = [], light = "#4aa8ff", extra = [] }: Options = {}): BuiltPart {
  const surfaces: Surface[] = [...extra];
  if (pieces.length) surfaces.push(surface(mergeGeometries(pieces.map(({ shape, color }) => {
    const plain = bare(shape), tone = new THREE.Color(color), { count } = plain.attributes.position;
    return plain.setAttribute("color", new THREE.BufferAttribute(Float32Array.from({ length: count * 3 }, (_, at) => tone.toArray()[at % 3]), 3));
  }))!, { vertexColors: true, veil: shell }));
  if (glow.length) surfaces.push(surface(mergeGeometries(glow.map(bare))!, { color: new THREE.Color(light).multiplyScalar(0.4), emissive: new THREE.Color(light) }));
  const size = new THREE.Box3();
  for (const { geometry } of surfaces) { geometry.computeBoundingBox(); size.union(geometry.boundingBox!); }
  // What turns needs room for all of its way.
  if (spin) { const reach = size.getBoundingSphere(new THREE.Sphere()); spin.pivot.addScaledVector(spin.axis, reach.center.clone().sub(spin.pivot).dot(spin.axis)); size.union(new THREE.Box3().setFromCenterAndSize(spin.pivot, v(1, 1, 1).multiplyScalar(2 * reach.center.distanceTo(spin.pivot) + reach.radius))); }
  return { name, inside: !shell && !front, surfaces, lines: null, box: size, away: v(0, 0, 0), out, spin };
}

/** The heart of each: a window into another space, and the light that leaks out of it. Both are painted by Hologram.tsx. */
function heart(name: string, kind: 1 | 2, window: Geometry, reach: number): BuiltPart {
  return part(name, [], { extra: [surface(bare(window), { portal: kind }), surface(bare(new THREE.IcosahedronGeometry(reach, 5)), { portal: (kind + 2) as 3 | 4 })], out: v(0, 0, 0) });
}
/** The edges of a solid as thin rods, with a knot at each corner. */
function cage(solid: Geometry, radius: number, knot: number): Geometry[] {
  const { position } = new THREE.EdgesGeometry(solid).attributes, corners = new Map<string, THREE.Vector3>(), rods: Geometry[] = [];
  for (let at = 0; at < position.count; at += 2) {
    const [a, b] = [0, 1].map((end) => new THREE.Vector3().fromBufferAttribute(position as THREE.BufferAttribute, at + end));
    rods.push(rod(a, b, radius, 6));
    for (const corner of [a, b]) corners.set(corner.toArray().map((value) => value.toFixed(3)).join(), corner);
  }
  return knot ? [...rods, ...[...corners.values()].map(({ x, y, z }) => moved(new THREE.IcosahedronGeometry(knot, 1), x, y, z))] : rods;
}
/** A thread that winds around a ring and comes back to where it began. */
const knotted = (radius: number, tube: number, p: number, q: number, wide: number) => pipe(Array.from({ length: 160 }, (_, step) => {
  const at = (step / 160) * TURN, r = radius * (1 + wide * Math.cos(q * at));
  return v(r * Math.cos(p * at), r * Math.sin(p * at), radius * wide * Math.sin(q * at));
}), tube, 260, true, 5);

function nokto(): BuiltPart[] {
  const parts: BuiltPart[] = [], blue = "#4aa8ff";
  // ---- the armor: each plate rides on a piston of its own
  const rings = ["Front", "Upper front", "Middle", "Rear", "Tail"];
  BANDS.forEach(([from, to, count, high], band) => {
    const step = TURN / count, gap = (1.4 * DEGREE) / Math.sin(((from + to) / 2) * DEGREE);
    for (let at = 0; at < count; at += 1) {
      const seed = band * 31 + at, p0 = at * step + band * 0.21, p1 = p0 + step - gap, wide = p1 - p0, steel = luck(seed), kind = Math.floor(luck(seed + 7) * 4);
      const color = steel > 0.72 ? PALE : steel > 0.4 ? STEEL : DARK, down: [number, number] = [from * DEGREE, to * DEGREE], ta = (from + (to - from) * 0.24) * DEGREE, tb = (to - (to - from) * 0.24) * DEGREE, middle = ((from + to) / 2) * DEGREE;
      const pieces = [piece(color, plate(down, [p0, p1], 1, high))], glow: Geometry[] = [], way = outwards(middle, p0 + wide / 2);
      if (kind === 0) pieces.push(piece(color === DARK ? STEEL : DARK, plate([ta, tb], [p0 + wide * 0.2, p1 - wide * 0.2], 1 + high - 0.006, 0.026, 0.012, 0.4, 3, 5)));
      if (kind === 1) for (let slot = 0; slot < 4; slot += 1) pieces.push(piece(BLACK, plate([ta, tb], [p0 + wide * (0.26 + slot * 0.13), p0 + wide * (0.32 + slot * 0.13)], 1 + high - 0.005, 0.014, 0.004, 0, 3, 1)));
      if (kind === 2) glow.push(plate([middle - 0.011, middle + 0.011], [p0 + wide * 0.24, p1 - wide * 0.24], 1 + high - 0.002, 0.01, 0.003, 0, 1, 5));
      // Bolts in the corners, a stiff rib behind, and the piston.
      for (const [a, b] of [[0.24, 0.2], [0.24, 0.8], [0.76, 0.2], [0.76, 0.8]]) { const spot = outwards((from + (to - from) * a) * DEGREE, p0 + wide * b); pieces.push(piece(CHROME, along(new THREE.CylinderGeometry(0.011, 0.011, 0.014, 6), spot, spot.clone().multiplyScalar(1 + high + 0.003)))); }
      pieces.push(piece(BLACK, rod(way.clone().multiplyScalar(0.86), way.clone().multiplyScalar(0.94), 0.034, 10)), piece(CHROME, rod(way.clone().multiplyScalar(0.92), way.clone().multiplyScalar(1.01), 0.017, 8)));
      parts.push(part(`${rings[band]} armor plate ${at + 1}`, pieces, { shell: true, glow, light: blue, out: way.clone().multiplyScalar(0.62 + luck(seed + 3) * 0.22) }));
    }
  });
  // ---- the eye, from the front to the back
  const z = Math.cos(38 * DEGREE) * 1.13, R = RIM, eye = (step: number) => v(0, 0, step);
  const bolts = around(18, () => moved(new THREE.CylinderGeometry(0.0125, 0.0125, 0.018, 6).rotateX(Math.PI / 2), R - 0.042, 0, z + 0.026));
  parts.push(part("Lens dome", [], { shell: true, out: eye(2.05), extra: [surface(bare(new THREE.SphereGeometry(0.72, 40, 14, 0, TURN, 0, Math.asin(LIDS / 0.72)).rotateX(Math.PI / 2).translate(0, 0, z - 0.03 - Math.sqrt(0.72 ** 2 - LIDS ** 2))), { color: new THREE.Color("#9cc8ff"), opacity: 0.16, veil: true })] }));
  parts.push(part("Lens housing", [piece(STEEL, turned([[R - 0.08, -0.14], [R, -0.14], [R + 0.004, -0.02], [R - 0.012, 0.012], [R - 0.07, 0.03], [R - 0.08, -0.012], [R - 0.08, -0.14]]).translate(0, 0, z)), ...around(96, () => moved(box(0.03, 0.013, 0.075), R + 0.004, 0, z - 0.055)).map((shape) => piece(BLACK, shape)), ...bolts.map((shape) => piece(CHROME, shape))], { out: eye(0.85), shell: true }));
  parts.push(part("Focus dial", [piece(DARK, turned([[R - 0.183, -0.05], [R - 0.086, -0.05], [R - 0.088, 0.02], [R - 0.095, 0.026], [R - 0.175, 0], [R - 0.183, -0.008], [R - 0.183, -0.05]]).translate(0, 0, z))], { front: true, out: eye(1.15), spin: spinning(Z, 0.25), light: blue, glow: around(72, (at) => moved(box(at % 6 ? 0.028 : 0.056, 0.0055, 0.006), R - (at % 6 ? 0.112 : 0.126), 0, z + (at % 6 ? 0.021 : 0.017))) }));
  parts.push(part("Aperture ring", [piece(CHROME, turned([[LIDS - 0.016, -0.2], [R - 0.188, -0.2], [R - 0.19, -0.004], [LIDS, 0.004], [LIDS - 0.016, -0.02], [LIDS - 0.016, -0.2]]).translate(0, 0, z))], { front: true, out: eye(1.4), glow: [moved(hoop(R - 0.187, 0.006, 6, 120), 0, 0, z + 0.002)], light: blue }));
  const wing = new THREE.Shape();
  wing.moveTo(0, 0.02); wing.quadraticCurveTo(LIDS * 0.5, 0.13, LIDS * 0.98, -LIDS * 0.22); wing.lineTo(LIDS * 1.02, -LIDS * 0.44); wing.quadraticCurveTo(LIDS * 0.5, -LIDS * 0.34, 0, -0.09);
  parts.push(part("Iris with twelve blades", around(12, (at) => new THREE.ExtrudeGeometry(wing, { depth: 0.006, bevelEnabled: false, curveSegments: 8 }).rotateX(0.06).rotateZ(Math.PI - 0.62).translate(LIDS + 0.03, 0, z - 0.06 + (at % 2) * 0.008)).map((shape, at) => piece(at % 2 ? STEEL : DARK, shape)), { front: true, out: eye(1.62), spin: spinning(Z, -0.12) }));
  parts.push(part("Rear lens", [piece(BLACK, moved(hoop(0.36, 0.022, 6), 0, 0, 0.72))], { front: true, out: eye(1.36), extra: [surface(bare(new THREE.SphereGeometry(0.36, 32, 12).scale(1, 1, 0.22).translate(0, 0, 0.72)), { color: new THREE.Color("#8fd0ff"), opacity: 0.2, veil: true })] }));
  parts.push(part("Focus motor", [piece(GOLD, moved(gear(0.52, 60, 0.05, { hole: 0.44 }), 0, 0, 0.66))], { front: true, out: eye(1.08), spin: spinning(Z, 0.5) }));
  for (const [at, turn] of [0.6, 2.7, 4.8].entries()) {
    const pivot = v(Math.cos(turn) * 0.625, Math.sin(turn) * 0.625, 0.66);
    parts.push(part(`Focus pinion ${at + 1}`, [piece(CHROME, gear(0.075, 10, 0.06, { hole: 0.02 }).translate(...pivot.toArray())), piece(BLACK, rod(pivot.clone().setZ(0.38), pivot.clone().setZ(0.62), 0.055, 12)), piece(COPPER, moved(hoop(0.056, 0.012, 6, 20), pivot.x, pivot.y, 0.46))], { front: true, out: v(pivot.x * 0.8, pivot.y * 0.8, 0.9), spin: spinning(Z, -3.5, pivot) }));
  }
  parts.push(part("Light sensor", [piece(BLACK, moved(box(0.4, 0.4, 0.03), 0, 0, 0.5)), piece(GOLD, moved(box(0.34, 0.34, 0.012), 0, 0, 0.52)), ...Array.from({ length: 36 }, (_, at) => piece(GOLD, moved(box(0.02, 0.05, 0.012), ((at % 18) - 8.5) * 0.021, at < 18 ? 0.215 : -0.215, 0.5)))], { front: true, out: eye(0.82), light: "#7ad7ff", glow: Array.from({ length: 49 }, (_, at) => moved(box(0.034, 0.034, 0.006), ((at % 7) - 3) * 0.044, (Math.floor(at / 7) - 3) * 0.044, 0.53)) }));
  // ---- the frame that carries everything
  parts.push(part("Inner frame", [...Array.from({ length: 6 }, (_, at) => piece(at % 3 ? DARK : STEEL, new THREE.TorusGeometry(0.93, 0.017, 6, 72, Math.PI * 1.44).rotateZ(-Math.PI * 0.72).rotateY(Math.PI / 2 + Math.PI).rotateZ((at / 6) * TURN))), ...[0.35, -0.1, -0.55].map((height) => piece(STEEL, moved(hoop(Math.sqrt(0.93 ** 2 - height ** 2), 0.02, 6), 0, 0, height))), ...around(24, () => moved(box(0.03, 0.05, 0.07), 0.925, 0, -0.1)).map((shape) => piece(CHROME, shape))], { out: v(0, 0, -0.55) }));
  for (const [at, radius, axis, tilt, speed] of [[1, 0.84, X, 0.5, 0.35], [2, 0.765, Y, 0.9, -0.5], [3, 0.69, v(1, 1, 0), 1.3, 0.7]] as Array<[number, number, THREE.Vector3, number, number]>) {
    const ring = [piece(at === 2 ? STEEL : DARK, turned([[radius - 0.022, -0.03], [radius + 0.022, -0.03], [radius + 0.022, 0.03], [radius - 0.022, 0.03], [radius - 0.022, -0.03]])), ...around(at === 1 ? 60 : 36, () => moved(box(0.02, 0.022, 0.05), radius + 0.026, 0, 0)).map((shape) => piece(CHROME, shape)), ...around(2, () => rod(v(radius - 0.05, 0, 0), v(radius + 0.06, 0, 0), 0.028, 10)).map((shape) => piece(GOLD, shape))];
    for (const { shape } of ring) shape.rotateX(tilt).rotateZ(at);
    parts.push(part(`Gyroscope ring ${at}`, ring, { spin: spinning(axis, speed), out: v(at === 1 ? -0.5 : at === 2 ? 0.5 : 0, at === 3 ? 0.55 : -0.3, 0), light: blue, glow: around(12, () => moved(box(0.008, 0.02, 0.03), radius - 0.024, 0, 0)).map((shape) => shape.rotateX(tilt).rotateZ(at)) }));
  }
  // ---- the machine room behind the core
  const back = -0.62, planets = 4, sun = 0.13, planet = 0.105;
  parts.push(part("Ring gear", [piece(STEEL, moved(gear(0.37, 56, 0.07, { inner: true }), 0, 0, back)), ...around(8, () => moved(box(0.05, 0.05, 0.09), 0.44, 0, back)).map((shape) => piece(DARK, shape))], { out: v(0, 0, -1.05) }));
  parts.push(part("Sun gear", [piece(GOLD, moved(gear(sun, 20, 0.08), 0, 0, back)), piece(CHROME, rod(v(0, 0, back - 0.12), v(0, 0, back + 0.2), 0.024, 10))], { out: v(0, 0, -1.3), spin: spinning(Z, 1.9) }));
  for (let at = 0; at < planets; at += 1) {
    const turn = (at / planets) * TURN, pivot = v(Math.cos(turn) * (sun + planet + 0.02), Math.sin(turn) * (sun + planet + 0.02), back);
    parts.push(part(`Planet gear ${at + 1}`, [piece(COPPER, gear(planet, 16, 0.06, { spokes: 4 }).translate(...pivot.toArray()))], { out: v(Math.cos(turn) * 0.42, Math.sin(turn) * 0.42, -1.05), spin: spinning(Z, -2.3, pivot) }));
  }
  parts.push(part("Turbine", [...around(18, () => box(0.26, 0.008, 0.1).rotateX(0.7).translate(0.21, 0, -0.8)).map((shape, at) => piece(at % 2 ? CHROME : STEEL, shape)), piece(BLACK, moved(new THREE.SphereGeometry(0.08, 20, 12), 0, 0, -0.8)), piece(DARK, moved(hoop(0.345, 0.014, 6), 0, 0, -0.8))], { out: v(0, 0, -1.6), spin: spinning(Z, 3.2) }));
  for (let at = 0; at < 6; at += 1) {
    const turn = (at / 6) * TURN + 0.26, place = (r: number, more: number, height: number) => v(Math.cos(turn + more) * r, Math.sin(turn + more) * r, height);
    const clamp = place(0.86, 0.16, 0.05);
    parts.push(part(`Coolant pipe ${at + 1}`, [piece(COPPER, pipe([place(0.3, 0, -0.84), place(0.52, 0.05, -0.74), place(0.76, 0.1, -0.42), place(0.86, 0.16, 0), place(0.78, 0.3, 0.32), place(0.62, 0.38, 0.5)], 0.02, 36)), piece(CHROME, moved(new THREE.SphereGeometry(0.036, 10, 8), clamp.x, clamp.y, clamp.z)), piece(BLACK, moved(new THREE.SphereGeometry(0.034, 10, 8), ...place(0.62, 0.38, 0.5).toArray()))], { out: place(0.55, 0.1, -0.1) }));
    const root = place(0.62, 0.55, -0.42);
    parts.push(part(`Energy cell ${at + 1}`, [piece(BLACK, rod(root.clone().add(v(0, 0, -0.13)), root.clone().add(v(0, 0, 0.13)), 0.06, 14)), piece(GOLD, rod(root.clone().add(v(0, 0, 0.13)), root.clone().add(v(0, 0, 0.17)), 0.03, 10)), ...[-0.14, 0.14].map((height) => piece(CHROME, moved(hoop(0.056, 0.01, 6, 20), root.x, root.y, root.z + height)))], { out: place(0.7, 0.55, -0.5), light: blue, glow: [-0.06, 0, 0.06].map((height) => moved(hoop(0.061, 0.008, 5, 20), root.x, root.y, root.z + height)) }));
    const board = (shape: Geometry) => shape.rotateZ(turn + 0.9);
    parts.push(part(`Memory board ${at + 1}`, [piece(BOARD, board(moved(box(0.2, 0.012, 0.34), 0.62, 0, 0.14))), ...Array.from({ length: 6 }, (_, chip) => piece(BLACK, board(moved(box(0.055, 0.03, 0.075), 0.575 + (chip % 2) * 0.085, 0.012, 0.04 + Math.floor(chip / 2) * 0.1)))), piece(GOLD, board(moved(box(0.02, 0.016, 0.32), 0.726, 0, 0.14)))], { out: place(0.75, 0.9, 0.12), light: "#6fe0ff", glow: [0, 1, 2].map((trace) => board(moved(box(0.14, 0.004, 0.006), 0.62, 0.009, 0.09 + trace * 0.05))) }));
  }
  parts.push(part("Cables", Array.from({ length: 10 }, (_, at) => { const turn = at * 0.628 + 0.1, spot = (r: number, more: number, height: number) => v(Math.cos(turn + more) * r, Math.sin(turn + more) * r, height); return piece(at % 3 ? BLACK : COPPER, pipe([spot(0.2, 0, 0.47), spot(0.46, 0.2, 0.42), spot(0.6, 0.4 + luck(at) * 0.3, 0.1), spot(0.5, 0.7, -0.3), spot(0.28, 0.9, -0.55)], 0.011, 30, false, 5)); }), { out: v(0, -0.9, 0.3) }));
  // ---- the core
  parts.push(part("Containment cage", cage(new THREE.IcosahedronGeometry(0.51, 0), 0.007, 0.024).map((shape, at) => piece(at < 30 ? CHROME : GOLD, shape)), { spin: spinning(v(0.4, 1, 0.2), 0.3), out: v(0, 0.95, 0) }));
  parts.push(part("Field emitters", Array.from({ length: 12 }, (_, at) => { const { position } = new THREE.IcosahedronGeometry(1, 0).attributes, spot = [...new Map(Array.from({ length: position.count }, (_, corner) => { const point = new THREE.Vector3().fromBufferAttribute(position as THREE.BufferAttribute, corner); return [point.toArray().map((value) => value.toFixed(2)).join(), point] as const; })).values()][at]; return piece(DARK, rod(spot.clone().multiplyScalar(0.6), spot.clone().multiplyScalar(0.5), 0.045, 8, 0.012)); }), { spin: spinning(v(0.4, 1, 0.2), 0.3), out: v(0, 0.95, 0), light: "#bfe6ff" }));
  parts.push(part("Folded cube", [], { glow: tesseract(0.45, 0.0045), light: "#8fd4ff", spin: spinning(v(1, 0.7, 0.3), 0.55), out: v(0, -0.62, 0) }));
  parts.push(part("Endless thread", [], { glow: [knotted(0.4, 0.005, 3, 8, 0.2)], light: "#ffb45e", spin: spinning(v(0.2, 1, 0.5), -0.8), out: v(0.62, 0, 0) }));
  parts.push(part("Floating shards", around(16, (at) => new THREE.OctahedronGeometry(0.02 + luck(at + 40) * 0.022).scale(0.6, 0.6, 1.8).rotateX(luck(at + 5) * 3).translate(0.4 + luck(at + 11) * 0.05, 0, (luck(at + 21) - 0.5) * 0.12)).map((shape, at) => piece(at % 3 ? BLACK : CHROME, shape)), { spin: spinning(v(0.3, 0.2, 1), 1.1), out: v(-0.62, 0, 0) }));
  parts.push(heart("The core: a window into another space", 1, new THREE.IcosahedronGeometry(0.28, 12), 0.66));
  return parts;
}

/** A cube in a cube, their corners joined: the shadow of a cube with four dimensions. */
function tesseract(size: number, radius: number): Geometry[] {
  const half = size / Math.sqrt(3), corner = (at: number, scale: number) => v((at & 1 ? 1 : -1) * scale, (at & 2 ? 1 : -1) * scale, (at & 4 ? 1 : -1) * scale), rods: Geometry[] = [];
  for (let at = 0; at < 8; at += 1) {
    rods.push(rod(corner(at, half), corner(at, half * 0.72), radius, 5));
    for (const bit of [1, 2, 4]) if (!(at & bit)) for (const scale of [half, half * 0.72]) rods.push(rod(corner(at, scale), corner(at | bit, scale), radius, 5));
  }
  return rods;
}

// ---- Vektra
type Point = [number, number];
/** The part of a flat outline on the side of a line where a * x + b * y < c. */
function clip(outline: Point[], a: number, b: number, c: number): Point[] {
  return outline.flatMap((point, at) => {
    const next = outline[(at + 1) % outline.length], from = a * point[0] + b * point[1] - c, to = a * next[0] + b * next[1] - c, share = from / (from - to);
    return [...(from <= 0 ? [point] : []), ...(from * to < 0 ? [[point[0] + (next[0] - point[0]) * share, point[1] + (next[1] - point[1]) * share] as Point] : [])];
  });
}
/** A blade: a flat outline with some thickness, and a smaller face on top. */
function blade(outline: Point[], high: number, inset: number) {
  const middle = outline.reduce((sum, [x, y]) => [sum[0] + x / outline.length, sum[1] + y / outline.length] as Point, [0, 0]), least = Math.min(...outline.map(([x, y]) => Math.hypot(x - middle[0], y - middle[1]))) || 1, share = Math.max(0.3, 1 - inset / least);
  const smaller = outline.map(([x, y]): Point => [middle[0] + (x - middle[0]) * share, middle[1] + (y - middle[1]) * share]), position: number[] = [];
  outline.forEach((point, at) => {
    const next = (at + 1) % outline.length, a = [...point, 0], b = [...outline[next], 0], c = [...smaller[at], high], d = [...smaller[next], high];
    position.push(...a, ...b, ...c, ...b, ...d, ...c, ...c, ...d, ...middle, high, ...b, ...a, ...middle, 0);
  });
  const shape = new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
  shape.computeVertexNormals();
  return shape;
}

function vektra(): BuiltPart[] {
  const parts: BuiltPart[] = [], red = "#ff3a2c", hot = "#ff9a5a";
  const normals = FACES.map(({ n }) => new THREE.Vector3(...n));
  // ---- the crystal shell: each side is cut into slanted blades
  FACES.forEach(({ far }, face) => {
    const n = normals[face], right = new THREE.Vector3().crossVectors(Y, n).normalize(), up = new THREE.Vector3().crossVectors(n, right);
    let whole: Point[] = [[-3, -3], [3, -3], [3, 3], [-3, 3]];
    FACES.forEach((other, at) => { if (at !== face) whole = clip(whole, right.dot(normals[at]), up.dot(normals[at]), other.far - far * n.dot(normals[at]) - 0.03); });
    // The front makes room for the lens.
    const front = n.z > 0.6 && Math.abs(n.x) < 0.1;
    for (const side of front ? (n.y ? [[-1, 0, -0.36], [1, 0, -0.36], [0, Math.sign(-n.y), -0.42]] : [[-1, 0, -0.35], [1, 0, -0.35]]) : [[0, 0, 1]]) {
      const area = clip(front && side[0] === 0 ? clip(clip(whole, 1, 0, 0.34), -1, 0, 0.34) : whole, side[0], side[1], side[2]);
      if (area.length < 3) continue;
      const slant = face % 2 ? 0.55 : -0.55, spots = area.map(([x, y]) => y + x * slant), low = Math.min(...spots), high = Math.max(...spots), count = Math.max(1, Math.round((high - low) / 0.34));
      for (let at = 0; at < count; at += 1) {
        const from = low + ((high - low) * at) / count, to = low + ((high - low) * (at + 1)) / count, strip = clip(clip(area, slant, 1, to - 0.012), -slant, -1, -from - 0.012);
        if (strip.length < 3) continue;
        const seed = face * 5 + 3 + at * 3.7, steel = luck(seed), place = (shape: Geometry) => shape.applyMatrix4(new THREE.Matrix4().makeBasis(right, up, n).setPosition(n.clone().multiplyScalar(far)));
        const middle = strip.reduce((sum, [x, y]) => sum.add(v(x / strip.length, y / strip.length, 0)), v(0, 0, 0)), pieces = [piece(steel > 0.62 ? GUN : steel > 0.25 ? BLACK : RUST, place(blade(strip, 0.09 + steel * 0.04, 0.045)))];
        // A hinge and a lever behind each blade.
        pieces.push(piece(CHROME, place(rod(v(middle.x - 0.05, middle.y, -0.03), v(middle.x + 0.05, middle.y, -0.03), 0.014))), piece(DARK, place(rod(v(middle.x, middle.y, -0.02), v(middle.x, middle.y - 0.05, -0.13), 0.011))));
        const glow = steel > 0.55 ? [place(rod(v(middle.x - 0.07, middle.y + 0.07 * slant, 0.1 + steel * 0.04), v(middle.x + 0.07, middle.y - 0.07 * slant, 0.1 + steel * 0.04), 0.008, 5))] : [];
        const out = n.clone().multiplyScalar(0.55 + luck(seed + 2) * 0.25).addScaledVector(up, (at - (count - 1) / 2) * 0.16);
        parts.push(part(`Shell blade ${parts.length + 1}`, pieces, { shell: true, glow, light: red, out }));
      }
    }
  });
  // ---- the slit: an almond that bends back at both ends
  const bend = (y: number) => 0.82 - 0.52 * y * y, rim = (level: number, more = 0) => Array.from({ length: 64 }, (_, at) => {
    const turn = (at / 64) * TURN, y = Math.sin(turn) * SLIT.high * Math.sqrt(level), wide = Math.max(0, level - (y / SLIT.high) ** 2) * SLIT.wide * Math.sign(Math.cos(turn));
    return v(wide, y, bend(y) + more);
  });
  parts.push(part("Lens frame", [piece(GUN, pipe(rim(1.3, -0.01), 0.032, 128, true, 6)), piece(BLACK, pipe(rim(1.4, -0.09), 0.036, 128, true, 6)), ...rim(1.3, 0.024).filter((_, at) => at % 4 === 2).map(({ x, y, z }) => piece(CHROME, moved(new THREE.CylinderGeometry(0.012, 0.012, 0.016, 6).rotateX(Math.PI / 2), x, y, z)))], { shell: true, out: v(0, 0, 0.85) }));
  parts.push(part("Slit edge", [piece(CHROME, pipe(rim(1.04, -0.01), 0.013, 128, true, 6))], { front: true, out: v(0, 0, 1.2), glow: [pipe(rim(0.98, 0), 0.0065, 128, true, 5)], light: red }));
  const lids = Array.from({ length: 22 }, (_, at) => { const y = ((at - 10.5) / 11) * SLIT.high * 0.97, wide = (1 - (y / SLIT.high) ** 2) * SLIT.wide; return [-1, 1].map((side) => piece(at % 2 ? GUN : BLACK, moved(box(Math.max(0.02, wide * 0.72), 0.046, 0.008).rotateY(side * 0.35), side * wide * 0.62, y, bend(y) - 0.07))); }).flat();
  parts.push(part("Eyelid blades", lids, { front: true, out: v(0, 0, 1.5) }));
  parts.push(part("Slit pupil", [], { glow: [pipe([v(0, -0.5, bend(0.5) - 0.1), v(0, -0.25, bend(0.25) - 0.09), v(0, 0, bend(0) - 0.085), v(0, 0.25, bend(0.25) - 0.09), v(0, 0.5, bend(0.5) - 0.1)], 0.017, 40, false, 6)], light: hot, front: true, out: v(0, 0, 1.75) }));
  parts.push(part("Prism stack", Array.from({ length: 9 }, (_, at) => piece(at % 2 ? COPPER : STEEL, moved(new THREE.CylinderGeometry(0.1, 0.1, 0.05, 3), 0, (at - 4) * 0.105, 0.56))), { front: true, out: v(0, 0, 1.02), light: red, glow: Array.from({ length: 8 }, (_, at) => moved(new THREE.CylinderGeometry(0.07, 0.07, 0.02, 3), 0, (at - 3.5) * 0.105, 0.56)) }));
  for (const side of [-1, 1]) parts.push(part(side < 0 ? "Left aiming piston" : "Right aiming piston", [piece(BLACK, rod(v(side * 0.36, -0.3, 0.3), v(side * 0.33, 0, 0.42), 0.042, 10)), piece(CHROME, rod(v(side * 0.33, 0, 0.42), v(side * 0.27, 0.34, 0.6), 0.02, 8)), piece(GOLD, moved(new THREE.SphereGeometry(0.036, 10, 8), side * 0.27, 0.34, 0.6)), piece(GOLD, moved(new THREE.SphereGeometry(0.045, 10, 8), side * 0.36, -0.3, 0.3))], { out: v(side * 0.75, 0, 0.55) }));
  // ---- the spine, above and below the core
  for (const up of [1, -1]) for (let at = 0; at < 4; at += 1) {
    const height = up * (0.52 + at * 0.13), wide = 0.2 - at * 0.036, sharp = Array.from({ length: 6 }, (_, tooth) => box(0.09, 0.03, 0.02).translate(wide + 0.03, 0, 0).rotateY((tooth / 6) * TURN + at * 0.3).translate(0, height, 0));
    parts.push(part(`${up > 0 ? "Upper" : "Lower"} vertebra ${at + 1}`, [piece(GUN, moved(new THREE.CylinderGeometry(wide * (up > 0 ? 0.8 : 1), wide * (up > 0 ? 1 : 0.8), 0.07, 6), 0, height, 0)), piece(CHROME, moved(new THREE.CylinderGeometry(0.035, 0.035, 0.13, 8), 0, height, 0)), ...sharp.map((shape) => piece(RUST, shape))], { out: v(0, up * (0.32 + at * 0.24), 0), spin: spinning(Y, (at % 2 ? -1 : 1) * 0.6), light: red, glow: [moved(hoop(wide * 0.9, 0.009, 5, 24).rotateX(Math.PI / 2), 0, height + 0.037, 0)] }));
  }
  for (const [at, height] of [-0.27, 0, 0.27].entries()) {
    const triangle = (radius: number, y: number) => Array.from({ length: 9 }, (_, step) => { const turn = (step / 9) * TURN, r = radius * (step % 3 ? 0.76 : 1); return v(Math.sin(turn) * r, y, Math.cos(turn) * r); });
    const coil = [...Array.from({ length: 4 }, (_, wind) => piece(COPPER, pipe(triangle(0.5 + (wind % 2) * 0.034, height - 0.024 + Math.floor(wind / 2) * 0.034), 0.017, 90, true, 6))), ...[0, 3, 6].map((corner) => { const { x, y, z } = triangle(0.52, height)[corner]; return piece(BLACK, box(0.11, 0.11, 0.09).rotateY((corner / 9) * TURN).translate(x, y, z)); })];
    parts.push(part(`Reactor coil ${at + 1}`, coil, { out: v(at === 1 ? -0.95 : 0.8, height * 2.2, -0.35), spin: spinning(Y, at === 1 ? -0.35 : 0.35), light: hot, glow: [0, 3, 6].map((corner) => { const { x, y, z } = triangle(0.585, height)[corner]; return box(0.05, 0.05, 0.012).rotateY((corner / 9) * TURN).translate(x, y, z); }) }));
  }
  parts.push(part("Lattice frame", FACES.slice(0, 6).flatMap((_, side) => {
    const spot = (turn: number, r: number, y: number) => v(Math.sin(turn) * r, y, Math.cos(turn) * r), turn = ((side + 0.5) * Math.PI) / 3, next = turn + Math.PI / 3;
    return [piece(GUN, rod(spot(turn, 0.76, -0.24), spot(turn, 0.76, 0.24), 0.02, 6)), ...[1, -1].flatMap((up) => [piece(STEEL, rod(spot(turn, 0.76, up * 0.24), v(0, up * 1.18, 0), 0.016, 6)), piece(GUN, rod(spot(turn, 0.76, up * 0.24), spot(next, 0.76, up * 0.24), 0.014, 6))]), piece(RUST, rod(spot(turn, 0.75, -0.22), spot(next, 0.75, 0.22), 0.009, 5))];
  }), { out: v(0, 0, -0.6) }));
  for (let at = 0; at < 4; at += 1) {
    const turn = Math.PI + (at - 1.5) * 0.62, root = v(Math.sin(turn) * 0.6, 0, Math.cos(turn) * 0.6), high = (y: number) => root.clone().setY(y);
    parts.push(part(`Heat sink ${at + 1}`, [piece(BLACK, rod(high(-0.2), high(0.2), 0.03, 6)), ...Array.from({ length: 11 }, (_, fin) => piece(fin % 2 ? GUN : STEEL, moved(new THREE.CylinderGeometry(0.075, 0.075, 0.012, 6), root.x, (fin - 5) * 0.036, root.z)))], { out: root.clone().multiplyScalar(1.1) }));
  }
  for (const up of [1, -1]) parts.push(part(up > 0 ? "Upper conduits" : "Lower conduits", Array.from({ length: 6 }, (_, at) => { const turn = (at / 6) * TURN + 0.4, spot = (more: number, r: number, y: number) => v(Math.sin(turn + more) * r, up * y, Math.cos(turn + more) * r); return piece(at % 2 ? COPPER : BLACK, pipe([spot(0, 0.1, 0.98), spot(0.3, 0.3, 0.78), spot(0.6, 0.5, 0.5), spot(0.8, 0.62, 0.25), spot(1, 0.6, 0)], 0.013, 32, false, 5)); }), { out: v(-0.5, up * 0.7, -0.3) }));
  // ---- the core
  for (const [at, radius, axis, speed] of [[1, 0.44, v(0.2, 1, 0), 0.9], [2, 0.36, v(1, 0.3, 0.4), -1.2], [3, 0.29, v(0.3, 0.5, 1), 1.6]] as Array<[number, number, THREE.Vector3, number]>) {
    const corners = [0, 1, 2].map((corner) => v(Math.cos((corner / 3) * TURN) * radius, Math.sin((corner / 3) * TURN) * radius, 0));
    const shapes = corners.flatMap((corner, index) => [rod(corner, corners[(index + 1) % 3], 0.009, 4), along(new THREE.ConeGeometry(0.026, 0.11, 4), corner, corner.clone().multiplyScalar(1.06))]);
    for (const shape of shapes) shape.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(Z, axis.clone().normalize()));
    parts.push(part(`Binding triangle ${at}`, [], { glow: shapes, light: at === 2 ? hot : red, spin: spinning(at === 2 ? Y : X, speed), out: v(at === 1 ? 0 : at === 2 ? 0.62 : -0.62, at === 1 ? -0.7 : 0, 0.2) }));
  }
  parts.push(part("Broken orbit", Array.from({ length: 22 }, (_, at) => new THREE.TetrahedronGeometry(0.018 + luck(at + 60) * 0.034).rotateX(at).translate(0.42 + luck(at + 13) * 0.1, (luck(at + 9) - 0.5) * 0.14, 0).rotateY((at / 22) * TURN)).map((shape, at) => piece(at % 4 ? BLACK : RUST, shape)), { spin: spinning(v(0.25, 1, 0.1), 0.75), out: v(0, 0.75, 0.1) }));
  parts.push(heart("The core: a star that never finished dying", 2, new THREE.OctahedronGeometry(1, 0).scale(0.17, 0.36, 0.17), 0.62));
  return parts;
}

/** All parts of one of them, not yet on the projector. */
export const blueprint = (who: "nokto" | "vektra"): BuiltPart[] => (who === "nokto" ? nokto() : vektra());
