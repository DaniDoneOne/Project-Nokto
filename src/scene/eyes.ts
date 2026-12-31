/**
 * The bodies of NOKTO and Vektra, cube by cube. Space is divided into cells; for each one a plain rule says what is there,
 * and only cells that touch empty space are kept, because nobody sees the others.
 */
import * as THREE from "three";

/** What a cube is. The shader (eyeMaterial) knows how each kind looks and moves. */
export const DARK = 0, MID = 1, PALE = 2, CHROME = 3, BLACK = 4, SLOT = 5, CORE = 6, LID = 7, DIAL = 8, TICK = 9;
/** `out` is where the plate goes that this cube belongs to, when the plates open. */
type Cell = { kind: number; out?: [number, number, number] };
type Rule = (x: number, y: number, z: number) => Cell | null;

/** The rules are written for a ball of 1.13; the body is 1.42 in size, like all others. */
export const SIZE = 1.42 / 1.13;
const luck = (seed: number) => { const wild = Math.sin(seed * 127.1 + 311.7) * 43758.5453; return wild - Math.floor(wild); };
const DEGREE = Math.PI / 180, TURN = Math.PI * 2;

/** The rings of armor, from the lens to the back: from, to (degrees from the axis), how many plates, how thick. */
export const BANDS = [[40, 61, 12, 0.13], [64, 88, 14, 0.12], [91, 118, 12, 0.13], [121, 146, 9, 0.12], [149, 172, 5, 0.12]] as const;
/** The edge of the lens, and of the lids inside it. */
export const RIM = Math.sin(38 * DEGREE) * 1.13, LIDS = RIM - 0.2;

const nokto: Rule = (x, y, z) => {
  const far = Math.hypot(x, y, z), flat = Math.hypot(x, y);
  if (z > 0 && flat < RIM + 0.03) {
    if (z < 0.66 || z > 0.96) return null;
    const angle = Math.atan2(y, x), at = (angle / TURN + 1) % 1;
    if (flat > RIM - 0.085) return z < 0.925 ? { kind: (at * 36) % 1 < 0.2 && flat > RIM - 0.03 ? BLACK : MID } : null;
    if (flat > RIM - 0.185) return z < 0.90 - (RIM - 0.085 - flat) * 0.25 ? { kind: (at * 60) % 1 < 0.3 && (flat > RIM - 0.125 || (at * 12) % 1 < 0.08) ? TICK : DIAL } : null;
    if (flat > LIDS - 0.012) return z < 0.885 ? { kind: CHROME } : null;
    return z > 0.79 && z < 0.83 ? { kind: LID } : null;
  }
  if (far < 0.985) return { kind: CORE };
  const down = Math.acos(z / far) / DEGREE, band = BANDS.findIndex(([from, to]) => down >= from && down < to);
  if (band < 0) return null;
  const [from, to, count, high] = BANDS[band], step = TURN / count, turn = (Math.atan2(y, x) - band * 0.21 + TURN * 2) % TURN, plate = Math.floor(turn / step), seed = band * 31 + plate;
  // Where in the plate: 0 to 1 both ways, and the room to its edge.
  const wide = step * Math.sin(((from + to) / 2) * DEGREE), a = (down - from) / (to - from), b = turn / step - plate;
  const room = Math.min(b, 1 - b) * wide - 0.028, reach = Math.min(a, 1 - a) * (to - from) * DEGREE;
  // The corners are cut off, and the edges are lower than the middle.
  if (room < 0 || room + reach < 0.07 || far > 1 + high * Math.min(1, 0.62 + 6 * Math.min(room, reach))) return null;
  const middle = ((from + to) / 2) * DEGREE, spin = band * 0.21 + (plate + 0.5) * step;
  const out: Cell["out"] = [Math.sin(middle) * Math.cos(spin), Math.sin(middle) * Math.sin(spin), Math.cos(middle)];
  const steel = luck(seed), metal = steel > 0.72 ? PALE : steel > 0.4 ? MID : DARK, look = Math.floor(luck(seed + 7) * 4), top = far > 1 + high * 0.72;
  if (top && look === 0 && a > 0.26 && a < 0.74 && b > 0.24 && b < 0.76) return { kind: metal === DARK ? MID : DARK, out };
  if (top && look === 1 && a > 0.26 && a < 0.74 && b > 0.24 && b < 0.76 && (b * 8) % 1 < 0.45) return { kind: BLACK, out };
  if (top && look === 2 && Math.abs(a - 0.5) < 0.065 && b > 0.24 && b < 0.76) return { kind: SLOT, out };
  return { kind: metal, out };
};

/** Vektra is a crystal with two points: six sides around, six slanted ones above and below, each cut into blades. In front sits a curved lens with a slit. */
export const FACES = [...[0, 1, 2, 3, 4, 5].map((side) => [side, 0, 0.72] as const), ...[0, 1, 2, 3, 4, 5].map((side) => [side, 1, 0.74] as const), ...[0, 1, 2, 3, 4, 5].map((side) => [side, -1, 0.74] as const)].map(([side, up, far]) => {
  const turn = (side * Math.PI) / 3, lean = up * 35 * DEGREE;
  return { n: [Math.sin(turn) * Math.cos(lean), Math.sin(lean), Math.cos(turn) * Math.cos(lean)] as const, far };
});
/** The slit is as wide as this at a height, as a share of its widest place. */
export const SLIT = { high: 0.62, wide: 0.27 };
const vektra: Rule = (x, y, z) => {
  const lens = Math.abs(x) / SLIT.wide + (y / SLIT.high) ** 2;
  if (z > 0 && lens < 1.42) {
    const off = z - (0.82 - 0.52 * y * y);
    if (off < -0.2) return z < 0.3 ? { kind: CORE } : null;
    if (lens > 1.1) return off < 0.05 - 0.25 * Math.abs(lens - 1.26) ? { kind: MID } : null;
    if (lens > 0.95) return off < 0 ? { kind: CHROME } : null;
    return off > -0.09 && off < -0.05 ? { kind: LID } : null;
  }
  let best = -9, next = -9, face = 0;
  FACES.forEach(({ n, far }, index) => { const at = x * n[0] + y * n[1] + z * n[2] - far; if (at > best) { next = best; best = at; face = index; } else if (at > next) next = at; });
  if (best > 0.13) return null;
  if (best < 0) return { kind: CORE };
  // How far the nearest edge of the face is, and the slanted cuts that split each face into blades.
  const { n } = FACES[face], edge = best - next, cut = (Math.abs(y) * 1.1 - (Math.abs(x) + Math.abs(z)) * 0.5 + 9) * 2.1, blade = Math.floor(cut), gap = Math.min(cut - blade, 1 - cut + blade);
  if (edge < 0.045 || gap < 0.075 || best > 0.05 + Math.min(edge, gap * 0.5) * 0.7) return null;
  const steel = luck(face * 5 + 3 + blade * 3.7), out: Cell["out"] = [n[0], n[1] + (blade % 2 ? 0.12 : -0.12), n[2]];
  if (gap > 0.42 && edge > 0.10 && steel > 0.7) return { kind: SLOT, out };
  return { kind: steel > 0.62 ? MID : steel > 0.2 ? DARK : BLACK, out };
};

/** The lens is what people look at, so its cubes are half as large. */
const fine = (kind: number) => kind === CHROME || kind >= LID;

/** All cubes of a body. `cell` is the size of one, in the units of the body. `aLook` is a random number, the kind, and the size as a share of `cell`. */
export function eyeGeometry(who: "eye" | "slit", cell: number): THREE.BufferGeometry {
  const rule = who === "eye" ? nokto : vektra, position: number[] = [], out: number[] = [], look: number[] = [];
  /** `lens` keeps to the box around the lens, and there to what belongs to it. */
  const fill = (size: number, lens: boolean) => {
    const step = size / SIZE, side = Math.ceil((lens ? 0.72 : 1.34) / step), back = lens ? Math.floor(0.4 / step) : -side, front = lens ? Math.ceil(1 / step) : side;
    const wide = side * 2 + 1, deep = front - back + 1, cells = new Array<Cell | null>(wide * wide * deep).fill(null), slot = (x: number, y: number, z: number) => ((x + side) * wide + y + side) * deep + z - back;
    for (let x = -side; x <= side; x += 1) for (let y = -side; y <= side; y += 1) for (let z = back; z <= front; z += 1) { const found = rule(x * step, y * step, z * step); cells[slot(x, y, z)] = found && fine(found.kind) === lens ? found : null; }
    for (let x = 1 - side; x < side; x += 1) for (let y = 1 - side; y < side; y += 1) for (let z = back + 1; z < front; z += 1) {
      const at = slot(x, y, z), found = cells[at];
      if (!found || (cells[at + 1] && cells[at - 1] && cells[at + deep] && cells[at - deep] && cells[at + wide * deep] && cells[at - wide * deep])) continue;
      // Of the lens only the front is ever seen.
      if (lens && cells[at + 1]) continue;
      position.push(x * size, y * size, z * size);
      out.push(...(found.out ?? [0, 0, 0]));
      look.push(luck(at * 0.731 + (lens ? 9 : 5)), found.kind, size / cell);
    }
  };
  fill(cell, false);
  fill(cell / 2, true);
  // What hides others is drawn first, from the front to the back, so that the graphics card can skip what is behind it.
  const order = Array.from({ length: look.length / 3 }, (_, index) => index).sort((a, b) => Number(look[a * 3 + 1] === CORE) - Number(look[b * 3 + 1] === CORE) || position[b * 3 + 2] - position[a * 3 + 2]);
  const geometry = new THREE.BufferGeometry();
  for (const [name, values] of [["position", position], ["aOut", out], ["aLook", look]] as const) geometry.setAttribute(name, new THREE.Float32BufferAttribute(order.flatMap((index) => [values[index * 3], values[index * 3 + 1], values[index * 3 + 2]]), 3));
  return geometry;
}
