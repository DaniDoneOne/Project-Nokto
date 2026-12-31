/**
 * Things on the board that move and can be played with: what they are, which dials they have, and what nature or geometry
 * says about them. How they look is in ui/simInk.ts. Nothing in here is guessed by an AI, so the numbers can be trusted.
 */
export type Dial = { name: string; low: number; high: number; value: number };
type Known = Dial & { unit?: string };
const dial = (name: string, low: number, high: number, value: number, unit = ""): Known => ({ name, low, high, value, unit });
const G = dial("gravity", 1, 25, 9.8, "m/s²");
export const SIMS = {
  pendulum: { title: "Pendulum", dials: [dial("length", 0.2, 3, 1, "m"), G, dial("start", -170, 170, 40, "°"), dial("damping", 0, 1, 0)] },
  spring: { title: "Mass on a spring", dials: [dial("mass", 0.1, 5, 1, "kg"), dial("stiffness", 1, 60, 12, "N/m"), dial("stretch", -1, 1, 0.7, "m"), dial("damping", 0, 3, 0.1)] },
  throw: { title: "Throw", dials: [dial("speed", 2, 40, 16, "m/s"), dial("angle", 5, 85, 45, "°"), G, dial("height", 0, 20, 0, "m")] },
  orbit: { title: "Orbit", dials: [dial("speed", 0.5, 1.3, 1, "× circular"), dial("mass", 0.5, 3, 1, "suns")] },
  waves: { title: "Two waves", dials: [dial("height 1", 0, 1, 0.8), dial("length 1", 0.5, 4, 2, "m"), dial("height 2", 0, 1, 0.8), dial("length 2", 0.5, 4, 1.7, "m")] },
  cube: { title: "Cube", dials: [dial("side", 0.5, 5, 2)] },
  sphere: { title: "Sphere", dials: [dial("radius", 0.5, 5, 2)] },
  cylinder: { title: "Cylinder", dials: [dial("radius", 0.5, 5, 1.5), dial("height", 0.5, 8, 3)] },
  cone: { title: "Cone", dials: [dial("radius", 0.5, 5, 1.5), dial("height", 0.5, 8, 3)] },
  pyramid: { title: "Pyramid", dials: [dial("side", 0.5, 6, 2.5), dial("height", 0.5, 8, 2.5)] },
  prism: { title: "Triangular prism", dials: [dial("side", 0.5, 6, 2), dial("height", 0.5, 8, 3)] },
  torus: { title: "Ring", dials: [dial("radius", 1, 5, 2), dial("tube", 0.2, 2, 0.7)] },
  surface: { title: "Surface", dials: [] },
} satisfies Record<string, { title: string; dials: Known[] }>;
export type SimKind = keyof typeof SIMS;
export const isSim = (value: unknown): value is SimKind => typeof value === "string" && Object.hasOwn(SIMS, value);
/** The ones that have a shape, and turn. */
export const isSolid = (of: SimKind) => !["pendulum", "spring", "throw", "orbit", "waves"].includes(of);
export const unitOf = (of: SimKind | undefined, name: string) => (of && (SIMS[of].dials as Known[]).find((known) => known.name === name)?.unit) || "";
const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

/** Numbers that a dial may have, from what an AI or a file says: `[lowest, highest, now]`, or only the one for now. */
export function dialsOf(raw: unknown, known: Dial[] | null): Dial[] {
  const given: Record<string, unknown> = Array.isArray(raw) ? Object.fromEntries(raw.map((one) => [one?.name, [one?.low, one?.high, one?.value]])) : raw && typeof raw === "object" ? raw as Record<string, unknown> : {};
  const read = (name: string, value: unknown, basis?: Dial): Dial | null => {
    const [low, high, now] = (Array.isArray(value) ? value : [basis?.low, basis?.high, value]).map(Number);
    if (![low, high].every(Number.isFinite) || high <= low || Math.abs(low) > 1e6 || Math.abs(high) > 1e6) return basis ?? null;
    return { name, low: basis ? clamp(low, basis.low, basis.high) : low, high: basis ? clamp(high, basis.low, basis.high) : high, value: clamp(Number.isFinite(now) ? now : basis?.value ?? (low + high) / 2, basis?.low ?? low, basis?.high ?? high) };
  };
  if (known) return known.map(({ name, low, high, value }) => { const basis = { name, low, high, value }, next = name in given ? read(name, given[name], basis) ?? basis : basis; return next.high > next.low ? next : basis; });
  // In a graph a dial is one letter. x runs along the axis, and e is a number of its own.
  return Object.entries(given).filter(([name]) => /^[a-df-wz]$/.test(name)).slice(0, 4).flatMap(([name, value]) => read(name, value) ?? []);
}
export const valuesOf = (dials: Dial[]): Record<string, number> => Object.fromEntries(dials.map(({ name, value }) => [name, value]));

// ------------------------------------------------------------------------------------------- physics

/** One step of a movement, exact enough to go on for hours. */
function rungeKutta([x, v]: [number, number], pull: (x: number, v: number) => number, dt: number): [number, number] {
  const a = pull(x, v), v2 = v + (a * dt) / 2, b = pull(x + (v * dt) / 2, v2), v3 = v + (b * dt) / 2, c = pull(x + (v2 * dt) / 2, v3), v4 = v + c * dt, d = pull(x + v3 * dt, v4);
  return [x + (dt / 6) * (v + 2 * v2 + 2 * v3 + v4), v + (dt / 6) * (a + 2 * b + 2 * c + d)];
}
const RAD = Math.PI / 180;
/** Angle and speed of a pendulum after some seconds. */
export function swing(state: [number, number], { length, gravity, damping }: Record<string, number>, seconds: number) {
  const steps = Math.max(1, Math.ceil(seconds / 0.004));
  for (let step = 0; step < steps; step += 1) state = rungeKutta(state, (a, w) => -(gravity / length) * Math.sin(a) - damping * w, seconds / steps);
  return state;
}
/** The time of one swing, for any height: with the average of Gauss, not only for small ones. */
export function periodOf({ length, gravity, start }: Record<string, number>) {
  let a = 1, b = Math.cos((start * RAD) / 2);
  for (let round = 0; round < 12; round += 1) [a, b] = [(a + b) / 2, Math.sqrt(a * b)];
  return (2 * Math.PI * Math.sqrt(length / gravity)) / a;
}
export function bounce(state: [number, number], { mass, stiffness, damping }: Record<string, number>, seconds: number) {
  const steps = Math.max(1, Math.ceil(seconds / 0.004));
  for (let step = 0; step < steps; step += 1) state = rungeKutta(state, (x, v) => (-stiffness * x - damping * v) / mass, seconds / steps);
  return state;
}
/** Where a thrown ball lands, how high it gets, and how long it flies. There is no air. */
export function flight({ speed, angle, gravity, height }: Record<string, number>) {
  const up = speed * Math.sin(angle * RAD), along = speed * Math.cos(angle * RAD), seconds = (up + Math.sqrt(up * up + 2 * gravity * height)) / gravity;
  return { seconds, far: along * seconds, top: height + (up * up) / (2 * gravity), at: (t: number) => [along * t, height + up * t - (gravity * t * t) / 2] as [number, number] };
}
/** The way of a planet that starts at distance 1, sideways, with its speed measured by that of a circle. */
export function orbitOf({ speed, mass }: Record<string, number>) {
  const long = 1 / (2 - speed * speed), out = speed > 1, round = Math.abs(speed * speed - 1), seconds = 2 * Math.PI * Math.sqrt(long ** 3 / mass);
  return { long, round, seconds, near: long * (1 - round), far: long * (1 + round),
    /** By Kepler: equal areas in equal times. The sun stands at 0,0. */
    at: (t: number): [number, number] => {
      const mean = (t / seconds) * 2 * Math.PI + (out ? 0 : Math.PI);
      let e = mean;
      for (let round_ = 0; round_ < 30; round_ += 1) e -= (e - round * Math.sin(e) - mean) / (1 - round * Math.cos(e));
      const x = long * (Math.cos(e) - round), y = long * Math.sqrt(1 - round * round) * Math.sin(e);
      return out ? [x, y] : [-x, -y];
    } };
}
/** Two waves that run to the right through the same water, and what comes out of both. */
export const waveAt = (values: Record<string, number>, x: number, t: number): [number, number, number] => {
  const one = values["height 1"] * Math.sin((2 * Math.PI * (x - t)) / values["length 1"]), two = values["height 2"] * Math.sin((2 * Math.PI * (x - t * 0.7)) / values["length 2"]);
  return [one, two, one + two];
};

// ------------------------------------------------------------------------------------------- shapes

export type Mesh = { points: number[][]; faces: number[][]; /** Whether the lines between the faces are real edges. */ edges: boolean };
/** A round body from its outline (radius, height), or one with few sides. */
function turnedMesh(outline: Array<[number, number]>, sides: number, edges: boolean, closed = false): Mesh {
  const points = outline.flatMap(([r, y]) => Array.from({ length: sides }, (_, side) => { const turn = ((side + 0.5) / sides) * Math.PI * 2; return [Math.cos(turn) * r, y, Math.sin(turn) * r]; })), faces: number[][] = [];
  const rows = closed ? outline.length : outline.length - 1;
  for (let row = 0; row < rows; row += 1) for (let side = 0; side < sides; side += 1) { const a = row * sides, b = ((row + 1) % outline.length) * sides, next = (side + 1) % sides; faces.push([a + side, b + side, b + next, a + next]); }
  if (!closed) for (const row of [0, outline.length - 1]) if (outline[row][0] > 1e-6) faces.push(Array.from({ length: sides }, (_, side) => row * sides + side));
  return { points, faces, edges };
}
/** A solid in a box from -1 to 1, with its true proportions, and what a computer knows about it. */
export function solidOf(of: SimKind, v: Record<string, number>): { mesh: Mesh; facts: string[] } {
  const n = (value: number) => String(Number(value.toPrecision(4))), root2 = Math.SQRT2;
  const make = (mesh: Mesh, volume: string, V: number, area: string, A: number) => {
    const size = Math.max(...mesh.points.map((point) => Math.hypot(...point)));
    return { mesh: { ...mesh, points: mesh.points.map((point) => point.map((value) => value / size)) }, facts: [`V = ${volume} = ${n(V)}`, `A = ${area} = ${n(A)}`] };
  };
  switch (of) {
    case "sphere": return make(turnedMesh(Array.from({ length: 13 }, (_, row) => [Math.sin((row / 12) * Math.PI) * v.radius, -Math.cos((row / 12) * Math.PI) * v.radius]), 24, false), "4/3 π r³", (4 / 3) * Math.PI * v.radius ** 3, "4 π r²", 4 * Math.PI * v.radius ** 2);
    case "cylinder": return make(turnedMesh([[v.radius, -v.height / 2], [v.radius, v.height / 2]], 32, false), "π r² h", Math.PI * v.radius ** 2 * v.height, "2 π r (r + h)", 2 * Math.PI * v.radius * (v.radius + v.height));
    case "cone": return make(turnedMesh([[v.radius, -v.height / 2], [0, v.height / 2]], 32, false), "1/3 π r² h", (Math.PI * v.radius ** 2 * v.height) / 3, "π r (r + s)", Math.PI * v.radius * (v.radius + Math.hypot(v.radius, v.height)));
    case "pyramid": return make(turnedMesh([[v.side / root2, -v.height / 2], [0, v.height / 2]], 4, true), "1/3 a² h", (v.side ** 2 * v.height) / 3, "a² + 2 a s", v.side ** 2 + 2 * v.side * Math.hypot(v.height, v.side / 2));
    case "prism": return make(turnedMesh([[v.side / Math.sqrt(3), -v.height / 2], [v.side / Math.sqrt(3), v.height / 2]], 3, true), "√3/4 a² h", (Math.sqrt(3) / 4) * v.side ** 2 * v.height, "√3/2 a² + 3 a h", (Math.sqrt(3) / 2) * v.side ** 2 + 3 * v.side * v.height);
    case "torus": return make(turnedMesh(Array.from({ length: 14 }, (_, row) => [v.radius + Math.cos((row / 14) * Math.PI * 2) * Math.min(v.tube, v.radius), Math.sin((row / 14) * Math.PI * 2) * Math.min(v.tube, v.radius)]), 28, false, true), "2 π² R r²", 2 * Math.PI ** 2 * v.radius * Math.min(v.tube, v.radius) ** 2, "4 π² R r", 4 * Math.PI ** 2 * v.radius * Math.min(v.tube, v.radius));
    default: return make(turnedMesh([[v.side / root2, -v.side / 2], [v.side / root2, v.side / 2]], 4, true), "a³", v.side ** 3, "6 a²", 6 * v.side ** 2);
  }
}
/** A mountain range out of a formula of x and y. */
export function surfaceOf(height: (x: number, y: number) => number, reach: number, grid: number): Mesh & { low: number; high: number } {
  const raw = Array.from({ length: (grid + 1) ** 2 }, (_, index) => { const x = ((index % (grid + 1)) / grid) * 2 - 1, y = (Math.floor(index / (grid + 1)) / grid) * 2 - 1, z = height(x * reach, y * reach); return [x, Number.isFinite(z) ? z : NaN, y]; });
  const all = raw.map(([, z]) => z).filter(Number.isFinite), low = all.length ? Math.min(...all) : 0, high = all.length ? Math.max(...all) : 1, size = high - low || 1, faces: number[][] = [];
  for (let row = 0; row < grid; row += 1) for (let column = 0; column < grid; column += 1) { const a = row * (grid + 1) + column, face = [a, a + 1, a + grid + 2, a + grid + 1]; if (face.every((corner) => Number.isFinite(raw[corner][1]))) faces.push(face); }
  return { points: raw.map(([x, z, y]) => [x * 0.72, ((z - low) / size - 0.5) * 0.9, y * 0.72]), faces, edges: true, low, high };
}
/** Turned around the upright axis, then towards the eye. */
export function seenFrom([x, y, z]: number[], [turn, tilt]: [number, number]): number[] {
  const a = Math.cos(turn), b = Math.sin(turn), c = Math.cos(tilt), d = Math.sin(tilt), side = x * a + z * b, deep = -x * b + z * a;
  return [side, y * c - deep * d, y * d + deep * c];
}
