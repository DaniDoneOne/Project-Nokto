/** Draws what can be played with on the board. Each keeps what is happening in it under its name, so that a dial changes it while it moves. */
import { formulaOf } from "../board";
import type { Point, Sim } from "../board";
import { SIMS, bounce, flight, isSolid, orbitOf, periodOf, seenFrom, solidOf, surfaceOf, swing, valuesOf, waveAt } from "../sims";
import type { Mesh } from "../sims";
import { light } from "../pace";
import { fontOf, toneOfInk } from "./boardInk";

/** Rows of dials under it, each with two. */
export const DIAL = 46;
export const rowsOf = (dials: unknown[] | undefined) => Math.ceil((dials?.length ?? 0) / 2);

type Life = { at: number; key: string; pair: [number, number]; trail: number[]; begun: number; /** The user holds it. */ held: boolean };
const lives = new Map<string, Life>();
const lifeOf = (sim: Sim, key: string, start: [number, number], time: number): Life => {
  const name = sim.id ?? "";
  let life = lives.get(name);
  if (!life || life.key !== key || time < life.at) { life = { at: time, key, pair: start, trail: [], begun: time, held: life?.held ?? false }; if (lives.size > 80) lives.clear(); lives.set(name, life); }
  return life;
};
export const hold = (id: string | undefined, held: boolean) => { const life = lives.get(id ?? ""); if (life) life.held = held; };
const RAD = Math.PI / 180, TITLE = 40;
const n = (value: number) => String(Number(value.toPrecision(3))).replace("-", "−");

/** What a hand does to it: where the pointer is, from the top left corner. Gives what changes. */
export function grab(sim: Sim, [x, y]: Point, [fromX, fromY]: Point, before: Sim): Partial<Sim> {
  const set = (values: Record<string, number>) => ({ dials: sim.dials.map((dial) => (dial.name in values ? { ...dial, value: Math.min(dial.high, Math.max(dial.low, values[dial.name])) } : dial)) });
  if (isSolid(sim.of)) { const [turn, tilt] = before.turn ?? [0.6, 0.45]; return { turn: [turn + (x - fromX) * 0.011, Math.max(-1.4, Math.min(1.4, tilt + (y - fromY) * 0.011))] }; }
  const { w, h } = sim;
  if (sim.of === "pendulum") return set({ start: Math.atan2(x - w / 2, y - TITLE - (h - TITLE) * 0.3) / RAD });
  if (sim.of === "spring") return set({ stretch: (y - TITLE - (h - TITLE) * 0.5) / ((h - TITLE) * 0.3) });
  if (sim.of === "throw") { const dx = Math.max(1, x - 40), dy = h - 44 - y; return set({ angle: Math.atan2(dy, dx) / RAD, speed: (Math.hypot(dx, dy) / Math.hypot(w, h)) * 52 }); }
  return {};
}

type Pen = CanvasRenderingContext2D;
const line = (pen: Pen, points: Point[], tone: string, width: number, alpha = 1) => { pen.globalAlpha = alpha; pen.strokeStyle = tone; pen.lineWidth = width; pen.lineCap = pen.lineJoin = "round"; pen.beginPath(); points.forEach(([x, y], index) => (index ? pen.lineTo(x, y) : pen.moveTo(x, y))); pen.stroke(); pen.globalAlpha = 1; };
const ball = (pen: Pen, x: number, y: number, r: number, tone: string) => {
  const shine = pen.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r); shine.addColorStop(0, "#fff"); shine.addColorStop(0.35, tone); shine.addColorStop(1, `color-mix(in srgb, ${tone} 45%, #000)`);
  pen.fillStyle = shine; pen.beginPath(); pen.arc(x, y, r, 0, 7); pen.fill();
};
const say = (pen: Pen, text: string, x: number, y: number, size = 28, tone = toneOfInk("white"), align: CanvasTextAlign = "left") => { pen.font = fontOf(size); pen.fillStyle = tone; pen.textAlign = align; pen.fillText(text, x, y); pen.textAlign = "left"; };

/** A body out of faces: the far ones first, so that the near ones cover them. */
function body(pen: Pen, mesh: Mesh, turn: [number, number], cx: number, cy: number, r: number, tone: string, paint?: (face: number[]) => string) {
  const seen = mesh.points.map((point) => seenFrom(point, turn)), ink = toneOfInk("white");
  const faces = mesh.faces.map((face) => {
    const corners = face.map((corner) => seen[corner]), normal = [0, 0, 0];
    // From all corners, because at a tip two of them are the same.
    corners.forEach(([x, y, z], index) => { const [x2, y2, z2] = corners[(index + 1) % corners.length]; normal[0] += (y - y2) * (z + z2); normal[1] += (z - z2) * (x + x2); normal[2] += (x - x2) * (y + y2); });
    const long = Math.hypot(...normal) || 1, way = normal[2] < 0 ? -1 : 1;
    return { face, corners, deep: corners.reduce((sum, [, , z]) => sum + z, 0) / corners.length, lit: Math.max(0, ((normal[0] * -0.4 + normal[1] * 0.75 + normal[2] * 0.55) / long) * way) };
  }).sort((one, two) => one.deep - two.deep);
  pen.lineJoin = "round";
  for (const { face, corners, lit } of faces) {
    pen.beginPath(); corners.forEach(([x, y], index) => (index ? pen.lineTo(cx + x * r, cy - y * r) : pen.moveTo(cx + x * r, cy - y * r))); pen.closePath();
    const color = paint ? paint(face) : tone;
    pen.globalAlpha = 1; pen.fillStyle = `color-mix(in srgb, ${color} ${Math.round(16 + lit * 62)}%, #06090e)`; pen.fill();
    pen.strokeStyle = mesh.edges ? ink : pen.fillStyle; pen.globalAlpha = mesh.edges ? (paint ? 0.22 : 0.9) : 1; pen.lineWidth = mesh.edges && !paint ? 3 : 1; pen.stroke();
  }
  pen.globalAlpha = 1;
}

const read = new Map<string, ReturnType<typeof formulaOf>>();
/** The formula of a surface. Reading it takes longer than using it, so it is kept. */
function heightOf({ f = "0", dials }: Sim) {
  const letters = dials.map(({ name }) => name), key = `${f}|${letters}`, values = valuesOf(dials), rule = read.get(key) ?? formulaOf(f, ["y", ...letters]);
  read.set(key, rule);
  return (x: number, y: number) => rule(x, { ...values, y });
}

/** Everything about one of them at a moment. `time` is in seconds. */
export function drawSim(pen: Pen, sim: Sim, share: number, time: number) {
  const { x, y, w, h } = sim, v = valuesOf(sim.dials), tone = toneOfInk(sim.ink === "white" ? "accent" : sim.ink), ink = toneOfInk("white"), soft = toneOfInk("main"), top = y + TITLE, high = h - TITLE;
  pen.save();
  pen.globalAlpha = share;
  pen.fillStyle = "#00000055"; pen.beginPath(); pen.roundRect(x, y, w, h + rowsOf(sim.dials) * DIAL, 16); pen.fill();
  pen.beginPath(); pen.roundRect(x, y, w, h, 16); pen.clip();
  say(pen, sim.of === "surface" ? `z = ${sim.f}` : SIMS[sim.of].title, x + 18, y + 33, 30, soft);
  if (share < 1) { pen.beginPath(); pen.rect(x, y, w, h * share); pen.clip(); }
  if (sim.of === "pendulum") {
    const life = lifeOf(sim, `${v.start}`, [v.start * RAD, 0], time), [cx, cy] = [x + w / 2, top + high * 0.3], r = high * 0.6 * Math.sqrt(v.length / 3) * 0.95 + high * 0.03;
    if (!life.held) life.pair = swing(life.pair, v, Math.min(0.1, time - life.at)); else life.pair = [v.start * RAD, 0];
    life.at = time;
    const [angle, speed] = life.pair, bx = cx + Math.sin(angle) * r, by = cy + Math.cos(angle) * r;
    line(pen, [[cx - 70, cy], [cx + 70, cy]], ink, 5); line(pen, [[cx, cy], [cx, cy + r]], ink, 1.5, 0.25);
    pen.globalAlpha = 0.3; pen.strokeStyle = tone; pen.lineWidth = 2; pen.beginPath(); pen.arc(cx, cy, r, Math.PI / 2 - Math.abs(v.start) * RAD, Math.PI / 2 + Math.abs(v.start) * RAD); pen.stroke(); pen.globalAlpha = 1;
    line(pen, [[cx, cy], [bx, by]], ink, 3); ball(pen, bx, by, 20, tone);
    // Where the energy is: in the height or in the speed.
    const whole = v.gravity * v.length * (1 - Math.cos(v.start * RAD)) || 1, up = (v.gravity * v.length * (1 - Math.cos(angle))) / whole, fast = ((v.length * speed) ** 2 / 2) / whole;
    for (const [index, [part, name, color]] of ([[up, "height", "yellow"], [fast, "speed", "green"]] as const).entries()) { const bx_ = x + 22, y_ = y + h - 52 + index * 26; pen.fillStyle = toneOfInk(color); pen.globalAlpha = 0.85; pen.fillRect(bx_ + 66, y_ - 11, Math.min(1, part) * 130, 11); pen.globalAlpha = 1; say(pen, name, bx_, y_, 22); }
    say(pen, `T = ${periodOf(v).toFixed(2)} s`, x + w - 18, y + h - 18, 30, ink, "right");
  } else if (sim.of === "spring") {
    const life = lifeOf(sim, `${v.stretch}`, [v.stretch, 0], time);
    if (!life.held) life.pair = bounce(life.pair, v, Math.min(0.1, time - life.at)); else life.pair = [v.stretch, 0];
    if (time > life.at) { life.trail.push(life.pair[0]); if (life.trail.length > 260) life.trail.shift(); }
    life.at = time;
    const cx = x + w * 0.2, rest = top + high * 0.5, by = rest + life.pair[0] * high * 0.3, size = 22 + Math.cbrt(v.mass) * 14, coils = 10, from = top + 14, to = by - size;
    line(pen, [[cx - 60, from], [cx + 60, from]], ink, 5);
    line(pen, [[cx, from], ...Array.from({ length: coils * 2 }, (_, at): Point => [cx + (at % 2 ? 22 : -22), from + ((at + 1) / (coils * 2 + 1)) * (to - from)]), [cx, to]], ink, 3);
    pen.fillStyle = tone; pen.beginPath(); pen.roundRect(cx - size, by - size, size * 2, size * 2, 8); pen.fill();
    line(pen, [[x + w * 0.38, rest], [x + w - 20, rest]], ink, 1.5, 0.35);
    line(pen, life.trail.map((value, at): Point => [x + w - 24 - (life.trail.length - at) * ((w * 0.58) / 260), rest + value * high * 0.3]), tone, 3.5);
    say(pen, `T = ${(2 * Math.PI * Math.sqrt(v.mass / v.stiffness)).toFixed(2)} s`, x + w - 18, y + h - 18, 30, ink, "right");
  } else if (sim.of === "throw") {
    const way = flight(v), life = lifeOf(sim, JSON.stringify(v), [0, 0], time), room = Math.min((w - 90) / Math.max(way.far, 12), (high - 90) / Math.max(way.top, 6)), ground = y + h - 44, left = x + 40, place = ([a, b]: [number, number]): Point => [left + a * room, ground - b * room];
    life.at = time;
    const t = Math.min(way.seconds, (time - life.begun) % (way.seconds + 0.9)), now = place(way.at(t));
    line(pen, [[x + 12, ground], [x + w - 12, ground]], ink, 3, 0.7);
    if (v.height > 0) line(pen, [[left, ground], [left, ground - v.height * room]], ink, 8, 0.4);
    pen.setLineDash([4, 10]); line(pen, Array.from({ length: 60 }, (_, step) => place(way.at((step / 59) * way.seconds))), tone, 3, 0.7); pen.setLineDash([]);
    const start = place([0, v.height]), a = v.angle * RAD; line(pen, [start, [start[0] + Math.cos(a) * v.speed * 3.2, start[1] - Math.sin(a) * v.speed * 3.2]], toneOfInk("green"), 5);
    ball(pen, now[0], now[1] - 8, 13, tone);
    say(pen, `${n(way.far)} m far`, x + w - 18, y + h - 12, 28, ink, "right"); say(pen, `${n(way.top)} m high, ${n(way.seconds)} s`, x + 40, y + h - 12, 28);
  } else if (sim.of === "orbit") {
    const way = orbitOf(v), out = v.speed > 1, life = lifeOf(sim, `${v.speed}`, [0, 0], time), r = Math.min(w * 0.42 / Math.max(1, way.long), high * 0.42 / Math.max(1, way.long * Math.sqrt(1 - way.round ** 2)));
    // A change of mass keeps the planet where it is on its way.
    life.pair = [(life.pair[0] + Math.min(0.1, time - life.at) * 1.6 / way.seconds) % 1, 0]; life.at = time;
    const middle = (out ? -1 : 1) * way.long * way.round, cx = x + w / 2 - middle * r, cy = top + high * 0.48, place = (share_: number): Point => { const [a, b] = way.at(share_ * way.seconds); return [cx + a * r, cy - b * r]; }, now = place(life.pair[0]);
    line(pen, Array.from({ length: 121 }, (_, step) => place(step / 120)), ink, 2, 0.35);
    // Equal areas in equal times.
    pen.globalAlpha = 0.28; pen.fillStyle = tone; pen.beginPath(); pen.moveTo(cx, cy); for (let step = 0; step <= 16; step += 1) pen.lineTo(...place(life.pair[0] - 0.09 * (1 - step / 16))); pen.fill(); pen.globalAlpha = 1;
    ball(pen, cx, cy, 16 + v.mass * 6, toneOfInk("yellow")); ball(pen, now[0], now[1], 11, tone);
    say(pen, `year ${n(way.seconds / (2 * Math.PI))}, farthest ${n(way.far)}, nearest ${n(way.near)}`, x + w - 18, y + h - 16, 26, ink, "right");
  } else if (sim.of === "waves") {
    const rows = [0.18, 0.42, 0.75], colors = [toneOfInk("blue"), toneOfInk("green"), tone];
    for (const row of [0, 1, 2]) {
      const middle = top + high * rows[row], tall = high * 0.085;
      line(pen, [[x + 16, middle], [x + w - 16, middle]], ink, 1.2, 0.25);
      line(pen, Array.from({ length: 141 }, (_, step): Point => [x + 16 + (step / 140) * (w - 32), middle - waveAt(v, (step / 140) * 10, time)[row] * tall]), colors[row], row === 2 ? 5 : 3);
    }
    say(pen, "both together", x + 18, top + high * 0.55, 24, tone);
  } else {
    const life = lifeOf(sim, "", [0, 0], time);
    if (!life.held) life.pair = [life.pair[0] + Math.min(0.1, time - life.at) * 0.35, 0];
    life.at = time;
    const [turn, tilt] = sim.turn ?? [0.6, 0.45], view: [number, number] = [turn + life.pair[0], tilt];
    if (sim.of === "surface") {
      const grid = light.get() ? 14 : 24, mesh = surfaceOf(heightOf(sim), 3, grid), colors = ["#3b6fe0", "#3fc7d8", "#7df0ae", "#ffd968", "#ff8a5c"];
      body(pen, mesh, view, x + w / 2, top + high * 0.5, Math.min(w, high) * 0.62, tone, (face) => colors[Math.min(4, Math.floor(((face.reduce((sum, corner) => sum + mesh.points[corner][1], 0) / face.length) / 0.9 + 0.5) * 5))] ?? colors[0]);
      say(pen, `x and y from −3 to 3, z from ${n(mesh.low)} to ${n(mesh.high)}`, x + 18, y + h - 16, 24);
    } else {
      const { mesh, facts } = solidOf(sim.of, v);
      body(pen, mesh, view, x + w / 2, top + high * 0.42, Math.min(w, high) * 0.4, tone);
      facts.forEach((fact, index) => say(pen, fact, x + 18, y + h - 46 + index * 30, 27));
    }
  }
  pen.restore();
}
