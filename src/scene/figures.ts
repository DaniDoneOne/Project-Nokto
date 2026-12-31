/**
 * What the two eyes turn into: things that everyone knows, built cube by cube. Each is a plain rule that says whether a spot
 * belongs to it (1), glows (2) or is empty (0). Everything fits into a ball of about 1.5.
 */
export type Figure = { name: string; /** Thin from the side, so it sways instead of spinning. */ flat?: boolean; at: (x: number, y: number, z: number) => 0 | 1 | 2 };

const { hypot, atan2, abs, cos, sin, max, min, PI, sqrt, round, floor } = Math, TURN = PI * 2;
const angle = (y: number, x: number) => (atan2(y, x) + TURN) % TURN;
/** Turned by an angle: the first and the second coordinate. */
const turned = (a: number, b: number, by: number): [number, number] => [a * cos(by) - b * sin(by), a * sin(by) + b * cos(by)];
/** How far a spot is from a line between two places. */
const line = (p: number[], a: number[], b: number[]) => { const way = b.map((v, i) => v - a[i]), t = min(1, max(0, p.reduce((sum, v, i) => sum + (v - a[i]) * way[i], 0) / way.reduce((sum, v) => sum + v * v, 0))); return hypot(...p.map((v, i) => v - a[i] - way[i] * t)); };
const inside = (x: number, y: number, corners: number[][]) => corners.reduce((is, [ax, ay], i) => { const [bx, by] = corners[(i + 1) % corners.length]; return ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax ? !is : is; }, false);
/** A closed path as points, for shapes that follow a curve. */
const path = (count: number, at: (t: number) => number[]) => Array.from({ length: count }, (_, i) => at((i / count) * TURN));
const near = (points: number[][], x: number, y: number, z: number) => { let best = 9; for (const [a, b, c] of points) { const far = (a - x) ** 2 + (b - y) ** 2 + (c - z) ** 2; if (far < best) best = far; } return sqrt(best); };
const KNOT = path(150, (t) => [(1 + 0.42 * cos(3 * t)) * cos(2 * t), (1 + 0.42 * cos(3 * t)) * sin(2 * t), 0.5 * sin(3 * t)].map((v) => v * 0.98));
const ENDLESS = path(110, (t) => [(1.4 * cos(t)) / (1 + sin(t) ** 2), (1.5 * sin(t) * cos(t)) / (1 + sin(t) ** 2), 0.16 * sin(t)]);
const STAR = Array.from({ length: 10 }, (_, i) => { const r = i % 2 ? 0.58 : 1.45, a = (i / 10) * TURN + PI / 2; return [cos(a) * r, sin(a) * r]; });
const BOLT = [[0.25, 1.45], [-0.75, -0.1], [-0.08, -0.1], [-0.35, -1.45], [0.8, 0.28], [0.12, 0.28], [0.75, 1.45]];

export const FIGURES: Figure[] = [
  { name: "DNA", at: (x, y, z) => {
    if (abs(y) > 1.5) return 0;
    const by = y * 2.35, [a, b] = turned(x, z, -by), r = 0.66;
    if (hypot(a - r, b) < 0.17 || hypot(a + r, b) < 0.17) return 1;
    return abs(b) < 0.075 && abs(a) < r && abs(((y + 9) % 0.3) - 0.15) < 0.05 ? 2 : 0;
  } },
  { name: "gear", flat: true, at: (x, y, z) => {
    const r = hypot(x, y), tooth = (angle(y, x) / TURN) * 10 % 1;
    if (abs(z) > 0.24 || r > 1.45 || r < 0.34) return 0;
    if (r > 1.12) return tooth > 0.22 && tooth < 0.78 ? 1 : 0;
    if (r > 0.86) return 1;
    if (r < 0.52) return r < 0.42 ? 2 : 1;
    return abs(((angle(y, x) / TURN) * 5) % 1 - 0.5) < 0.13 / r && abs(z) < 0.16 ? 1 : 0;
  } },
  { name: "planet", at: (x, y, z) => {
    const [b, c] = turned(y, z, 0.42), r = hypot(x, y, z), ring = hypot(x, c);
    if (r < 0.80) return abs(b - 0.18) < 0.05 || abs(b + 0.28) < 0.04 ? 2 : 1;
    return abs(b) < 0.035 && ring > 1.0 && ring < 1.48 && abs(ring - 1.27) > 0.035 ? 2 : 0;
  } },
  { name: "rocket", at: (x, y, z) => {
    const r = hypot(x, z), wide = y > 0.45 ? 0.40 * sqrt(max(0, 1 - ((y - 0.45) / 1.0) ** 2)) : 0.40 - max(0, -0.35 - y) * 0.16;
    if (y > -0.95 && y < 1.45 && r < wide) return z > 0.2 && hypot(x, y - 0.42) < 0.17 ? 2 : 1;
    const fin = min(abs(x), abs(z));
    if (y > -1.15 && y < -0.35 && fin < 0.055 && r < 0.36 + (-0.35 - y) * 0.72) return 1;
    return y <= -0.95 && y > -1.5 && r < 0.27 * (1 - (-0.95 - y) / 0.6) ? 2 : 0;
  } },
  { name: "heart", at: (x, y, z) => { const a = x * 0.92, b = y * 0.92 + 0.12, c = z * 1.5, q = a * a + 2.25 * c * c * 0.45 + b * b - 1; return q ** 3 - a * a * b ** 3 - 0.1 * c * c * b ** 3 < 0 ? 1 : 0; } },
  { name: "hourglass", at: (x, y, z) => {
    const r = hypot(x, z), h = abs(y), wide = 0.09 + 0.62 * min(1, h / 0.95) ** 1.5;
    if (h > 1.12) return h < 1.32 && r < 0.92 ? 1 : 0;
    if ([0, 1, 2, 3].some((i) => hypot(x - cos((i * PI) / 2 + 0.78) * 0.80, z - sin((i * PI) / 2 + 0.78) * 0.80) < 0.075)) return 1;
    const sand = y > 0 ? y < 0.62 && r < wide - 0.05 : r < min(wide - 0.05, (-0.42 - y) * 1.1);
    return sand || r < 0.045 ? 2 : 0;
  } },
  { name: "atom", at: (x, y, z) => {
    if ([[0.13, 0.1, 0.1], [-0.15, 0.06, -0.08], [0.02, -0.16, 0.1], [0, 0.05, 0.2], [0.05, 0.12, -0.17], [-0.08, -0.1, -0.14]].some(([a, b, c]) => hypot(x - a, y - b, z - c) < 0.17)) return 2;
    for (let i = 0; i < 3; i += 1) {
      const [a, b] = turned(x, y, (i * PI) / 3), [c, d] = turned(b, z, 1.18), e = (1.4 * cos(0.9 + i * 2.1)), f = 0.62 * sin(0.9 + i * 2.1);
      if (abs(d) < 0.05 && abs(hypot(a / 1.4, c / 0.62) - 1) < 0.055) return 1;
      if (hypot(a - e, c - f, d) < 0.14) return 2;
    }
    return 0;
  } },
  { name: "endless", flat: true, at: (x, y, z) => (near(ENDLESS, x, y, z) < 0.19 ? 1 : 0) },
  { name: "gem", at: (x, y, z) => {
    const sides = 8, a = ((angle(z, x) + PI / sides) % (TURN / sides)) - PI / sides, r = hypot(x, z) * cos(a), top = 0.62;
    const wide = y > 0.22 ? 1.3 - (y - 0.22) * 1.25 : 1.3 * (1 - (0.22 - y) / 1.55);
    if (y > top || r > wide || y < -1.33) return 0;
    return y > 0.18 && y < 0.25 ? 2 : 1;
  } },
  { name: "light bulb", at: (x, y, z) => {
    const r = hypot(x, z), wide = y > 0.2 ? sqrt(max(0, 0.82 ** 2 - (y - 0.48) ** 2)) : y > -0.45 ? 0.38 + 0.395 * ((y + 0.45) / 0.65) ** 1.4 : 0;
    if (y > -0.45 && r < 0.05 + 0.02 && y < 0.3) return 2;
    if (y > 0.2 && y < 0.5 && hypot(abs(x) - 0.2, z) < 0.09) return 2;
    // Glass that one looks through: only every other rib of it is there.
    if (y > -0.45 && y < 1.32 && r < wide && r > wide - 0.09) return floor((angle(z, x) / TURN) * 14) % 2 || y > 1.2 ? 1 : 0;
    if (y <= -0.45 && y > -1.12) return r < 0.40 - (floor((y + 9) * 9) % 2 ? 0.05 : 0) ? 1 : 0;
    return y <= -1.12 && y > -1.3 && r < 0.2 ? 1 : 0;
  } },
  { name: "star", flat: true, at: (x, y, z) => (inside(x, y, STAR) && abs(z) < 0.34 * max(0.25, 1 - hypot(x, y) / 1.35) ? 1 : 0) },
  { name: "lightning", flat: true, at: (x, y, z) => (abs(z) < 0.2 && inside(x, y, BOLT) ? (abs(z) < 0.07 ? 2 : 1) : 0) },
  { name: "knot", at: (x, y, z) => (near(KNOT, x, y, z) < 0.2 ? 1 : 0) },
  { name: "pyramid", at: (x, y, z) => {
    const step = floor((y + 1.05) / 0.2) * 0.2, wide = 1.3 - step * 0.66;
    if (y > 0.72) return y < 1.35 && max(abs(x), abs(z)) < (1.35 - y) * 0.62 ? 2 : 0;
    return y > -1.05 && y < 0.55 && max(abs(x), abs(z)) < wide ? (z > 0 && abs(x) < 0.15 && y < -0.55 ? 2 : 1) : 0;
  } },
  { name: "galaxy", flat: true, at: (x, y, z) => {
    const [b, c] = turned(y, z, 0.95), r = hypot(x, c), arm = (((angle(c, x) - 2.6 * Math.log(r + 0.12)) / PI) % 1 + 1) % 1;
    if (hypot(x, b * 1.7, c) < 0.34) return 2;
    return r < 1.5 && abs(b) < 0.10 * (1 - r / 2) && min(arm, 1 - arm) < 0.17 ? 1 : 0;
  } },
  { name: "music", flat: true, at: (x, y, z) => {
    if (abs(z) > 0.2) return 0;
    for (const side of [-1, 1]) {
      const [a, b] = turned(x - side * 0.62 + 0.2, y + 0.95 - side * 0.14, -0.35);
      if (hypot(a / 0.38, b / 0.27) < 1) return 1;
      if (abs(x - side * 0.62 - 0.1) < 0.075 && y > -0.95 + side * 0.14 && y < 1.02 + side * 0.14) return 1;
    }
    const beam = y - 0.86 - x * 0.22;
    return abs(x - 0.1) < 0.69 && beam > -0.02 && beam < 0.3 ? 2 : 0;
  } },
];
/** So many cubes at most. Fewer and larger ones are easier to read than many small ones. */
export const SEATS = 128 * 128;

export type Built = { count: number; cell: number; data: Float32Array };
/** The skin of a figure on a lattice: for each cube its place, and in the fourth number its direction and whether it glows. */
export function buildFigure({ at }: Figure): Built {
  for (let cell = 0.05; ; cell *= 1.12) {
    const most = Math.ceil(1.56 / cell), wide = most * 2 + 1, cells = new Uint8Array(wide ** 3), slot = (x: number, y: number, z: number) => ((x + most) * wide + y + most) * wide + z + most;
    for (let x = 1 - most; x < most; x += 1) for (let y = 1 - most; y < most; y += 1) for (let z = 1 - most; z < most; z += 1) cells[slot(x, y, z)] = at(x * cell, y * cell, z * cell);
    const out: number[] = [];
    for (let x = 1 - most; x < most; x += 1) for (let y = 1 - most; y < most; y += 1) for (let z = 1 - most; z < most; z += 1) {
      const here = slot(x, y, z);
      if (!cells[here] || (cells[here + 1] && cells[here - 1] && cells[here + wide] && cells[here - wide] && cells[here + wide * wide] && cells[here - wide * wide])) continue;
      // It faces where the emptiness around it is.
      const n = [0, 0, 0];
      for (let a = -2; a <= 2; a += 1) for (let b = -2; b <= 2; b += 1) for (let c = -2; c <= 2; c += 1) if (abs(x + a) <= most && abs(y + b) <= most && abs(z + c) <= most && !cells[slot(x + a, y + b, z + c)]) { n[0] += a; n[1] += b; n[2] += c; }
      const long = hypot(n[0], n[1], n[2]) || 1, [a, b, c] = n.map((v) => round((v / long) * 63) + 64);
      out.push(x * cell, y * cell, z * cell, (((a * 128 + b) * 128 + c) * 2 + (cells[here] === 2 ? 1 : 0)));
    }
    if (out.length / 4 > SEATS) continue;
    const data = new Float32Array(SEATS * 4);
    data.set(out);
    return { count: out.length / 4, cell, data };
  }
}
