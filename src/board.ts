/**
 * What can stand on the board. The page has no end: positions are in units of about one pixel at normal size, 0,0 is where
 * the first lesson starts, x goes right and y goes down.
 */
import { SIMS, dialsOf, isSim, valuesOf } from "./sims.ts";
import type { Dial, SimKind } from "./sims.ts";

export const WIDE = 1600, HIGH = 900;
/** Far enough for a year of lessons, and near enough for numbers to stay exact. */
const EDGE = 200_000;
export const INKS = ["white", "main", "accent", "green", "red", "yellow", "blue", "pink"] as const;
/** A name that follows the theme, or a color of its own like #ff8800. */
export type Ink = string;
export type Point = [x: number, y: number];
type Base = { id?: string; ink: Ink; /** Drawn by the user. */ mine?: boolean; /** The color that a bucket has poured into it. */ paint?: Ink };
export type Writing = Base & { kind: "text" | "code" | "formula"; x: number; y: number; size: number; text: string };
export type Shape =
  | Base & { kind: "line" | "arrow"; x1: number; y1: number; x2: number; y2: number; width?: number }
  | Base & { kind: "box"; x: number; y: number; w: number; h: number; fill: boolean; width?: number }
  | Base & { kind: "circle"; x: number; y: number; rx: number; ry: number; fill: boolean; width?: number }
  | Base & { kind: "path"; points: Point[]; closed: boolean; width?: number; fill?: boolean }
  /** What an eraser left of a drawing. */
  | Base & { kind: "bits"; lines: Point[][]; width?: number };
/** A graph that is worked out, not guessed. */
export type Plot = Base & { kind: "plot"; x: number; y: number; w: number; h: number; f: string; from: number; to: number; low?: number; high?: number; /** Letters in the formula that can be changed by hand. */ dials?: Dial[] };
/** Something that moves, or a body that turns, with dials to play with (sims.ts). `h` is without the dials, which stand below it. */
export type Sim = Base & { kind: "sim"; of: SimKind; x: number; y: number; w: number; h: number; dials: Dial[]; /** For a surface: its height, a formula of x and y. */ f?: string; turn?: [number, number] };
/** Marked as important. It always lies behind everything else. */
export type Mark = Base & { kind: "highlight"; points?: Point[]; width?: number; x?: number; y?: number; w?: number; h?: number };
export type Stroke = Writing | Shape | Plot | Sim | Mark;
/**
 * What a lesson is made of, besides strokes with a place of their own: something that finds its place in the column, a
 * drawing whose parts belong together, and a mark that is tied to something by its name. boardLayout.ts places them.
 */
export type Element = Stroke | { kind: "flow"; stroke: Writing | Plot | Sim; side: boolean } | { kind: "figure"; draw: Stroke[] } | { kind: "tie"; mark: "highlight" | "circle" | "box" | "arrow" | "line"; on: string; to?: string; ink: Ink };
/** One thing he says, and what he draws meanwhile. `section` begins a new part, `clear` wipes the board first, `erase` takes single things away. */
export type Lesson = { say: string; draw: Element[]; clear: boolean; erase: string[]; section: string; /** Results that a computer can test (check.ts). */ check: unknown[] };

const number = (value: unknown, low: number, high: number) => { const real = Number(value ?? NaN); return Number.isFinite(real) ? Math.max(low, Math.min(high, Math.round(real * 10) / 10)) : NaN; };
const at = (value: unknown) => number(value, -EDGE, EDGE);

/** Only what can be drawn. */
export function strokeOf(raw: any): Stroke | null {
  if (!raw || typeof raw !== "object") return null;
  const base: Base = { ink: INKS.includes(raw.ink) || /^#[0-9a-f]{6}$/i.test(raw.ink) ? raw.ink : raw.kind === "highlight" ? "yellow" : "white", ...(typeof raw.id === "string" ? { id: raw.id.slice(0, 24) } : {}), ...(raw.mine === true ? { mine: true } : {}) };
  const fits = (values: number[]) => values.every(Number.isFinite);
  const line = (points: unknown, most = 600) => (Array.isArray(points) ? points : []).slice(0, most).map((point: any): Point => [at(point?.[0]), at(point?.[1])]).filter(fits);
  const width = Number(raw.width) > 0 ? { width: number(raw.width, 1, 120) } : {};
  switch (raw.kind) {
    case "text": case "code": case "formula": {
      const lines = String(raw.text ?? "").replace(/\r/g, "").split("\n").map((text) => (raw.kind === "code" ? text.trimEnd() : text.replace(/\s+/g, " ").trim()).slice(0, 160)).slice(0, 60);
      const text = lines.join("\n").replace(/^\n+|\n+$/g, ""), place = [at(raw.x), at(raw.y)];
      if (!text.trim() || !fits(place)) return null;
      return { ...base, kind: raw.kind, x: place[0], y: place[1], size: number(raw.size ?? (raw.kind === "code" ? 28 : 44), 10, 400) || 44, text };
    }
    case "line": case "arrow": {
      const ends = [at(raw.x1), at(raw.y1), at(raw.x2), at(raw.y2)];
      return fits(ends) && Math.hypot(ends[2] - ends[0], ends[3] - ends[1]) > 3 ? { ...base, kind: raw.kind, x1: ends[0], y1: ends[1], x2: ends[2], y2: ends[3], ...width } : null;
    }
    case "box": {
      const box = [at(raw.x), at(raw.y), number(raw.w, 4, EDGE), number(raw.h, 4, EDGE)];
      return fits(box) ? { ...base, kind: "box", x: box[0], y: box[1], w: box[2], h: box[3], fill: raw.fill === true, ...width } : null;
    }
    case "circle": {
      const round = [at(raw.x), at(raw.y), number(raw.rx ?? raw.r, 2, EDGE), number(raw.ry ?? raw.r ?? raw.rx, 2, EDGE)];
      return fits(round) ? { ...base, kind: "circle", x: round[0], y: round[1], rx: round[2], ry: round[3], fill: raw.fill === true, ...width } : null;
    }
    case "path": { const points = line(raw.points); return points.length > 1 ? { ...base, kind: "path", points, closed: raw.closed === true, ...(raw.fill === true ? { fill: true } : {}), ...width } : null; }
    case "bits": { const lines = (Array.isArray(raw.lines) ? raw.lines : []).slice(0, 300).map((part: unknown) => line(part)).filter((part: Point[]) => part.length > 1); return lines.length ? { ...base, kind: "bits", lines, ...width } : null; }
    case "highlight": {
      const points = line(raw.points), box = [at(raw.x), at(raw.y), number(raw.w, 4, EDGE), number(raw.h, 4, EDGE)];
      if (points.length > 1) return { ...base, kind: "highlight", points, width: number(raw.width ?? 34, 4, 200) || 34 };
      return fits(box) ? { ...base, kind: "highlight", x: box[0], y: box[1], w: box[2], h: box[3] } : null;
    }
    case "plot": {
      const box = [at(raw.x), at(raw.y), number(raw.w ?? 600, 80, 4000), number(raw.h ?? 420, 80, 4000), Number(raw.from ?? -5), Number(raw.to ?? 5)];
      const f = String(raw.f ?? "").replace(/^\s*(?:y|f\s*\(x\))\s*=\s*/i, "").slice(0, 120);
      const dials = dialsOf(raw.dials, null);
      if (!fits(box) || box[5] <= box[4]) return null;
      try { formulaOf(f, dials.map(({ name }) => name)); } catch { return null; }
      const [low, high] = [Number(raw.low), Number(raw.high)];
      return { ...base, kind: "plot", x: box[0], y: box[1], w: box[2], h: box[3], f, from: box[4], to: box[5], ...(high > low ? { low, high } : {}), ...(dials.length ? { dials } : {}) };
    }
    case "sim": {
      const box = [at(raw.x), at(raw.y), number(raw.w ?? 620, 200, 4000), number(raw.h ?? 420, 200, 4000)];
      if (!fits(box) || !isSim(raw.of)) return null;
      const surface = raw.of === "surface", dials = dialsOf(raw.dials ?? raw.set, surface ? null : SIMS[raw.of as SimKind].dials), f = String(raw.f ?? "").replace(/^\s*(?:z|f\s*\(x\s*,\s*y\))\s*=\s*/i, "").slice(0, 120);
      if (surface) try { formulaOf(f, ["y", ...dials.map(({ name }) => name)]); } catch { return null; }
      const turn = Array.isArray(raw.turn) ? raw.turn.slice(0, 2).map(Number) : [];
      return { ...base, kind: "sim", of: raw.of, x: box[0], y: box[1], w: box[2], h: box[3], dials, ...(surface ? { f } : {}), ...(turn.length === 2 && fits(turn) ? { turn: turn as [number, number] } : {}) };
    }
    default: return null;
  }
}

const TIES = ["highlight", "circle", "box", "arrow", "line"] as const;
function elementOf(raw: any): Element | null {
  if (!raw || typeof raw !== "object") return null;
  if (raw.kind === "figure") { const draw = (Array.isArray(raw.draw) ? raw.draw : []).slice(0, 80).map(strokeOf).filter((stroke: Stroke | null): stroke is Stroke => stroke !== null); const id = typeof raw.id === "string" ? raw.id.slice(0, 24) : ""; return draw.length ? { kind: "figure", draw: id ? draw.map((stroke: Stroke) => ({ id, ...stroke })) : draw } : null; }
  const on = raw.on ?? raw.from, mark = TIES.find((kind) => kind === raw.kind);
  if (mark && typeof on === "string") return { kind: "tie", mark, on: on.slice(0, 24), ...(typeof raw.to === "string" ? { to: raw.to.slice(0, 24) } : {}), ink: INKS.includes(raw.ink) ? raw.ink : mark === "highlight" ? "yellow" : "accent" };
  if (["text", "code", "formula", "plot", "sim"].includes(raw.kind) && raw.x === undefined && raw.y === undefined) {
    const stroke = strokeOf({ ...raw, x: 0, y: 0, ...(raw.kind === "sim" ? { w: 620, h: 420 } : raw.kind === "plot" ? { w: raw.w ?? 560, h: raw.h ?? 360 } : { size: Math.min(64, Number(raw.size) || (raw.kind === "code" ? 27 : raw.kind === "formula" ? 46 : 38)) }) }) as Writing | Plot | Sim | null;
    return stroke && { kind: "flow", stroke, side: raw.side === true };
  }
  return strokeOf(raw);
}

/** The lessons in an answer of one JSON object per line. While it is still being written, the last line is left alone. */
export function lessonsOf(raw: string, done: boolean): Lesson[] {
  const lines = raw.split("\n");
  if (!done) lines.pop();
  return lines.flatMap((line) => {
    // Some models wrap the lines in an array after all.
    const text = line.trim().replace(/^[[,\s]+(?=\{)/, "").replace(/\}[\],\s]+$/, "}");
    let data: any;
    try { data = JSON.parse(text); } catch { return []; }
    if (!data || typeof data !== "object") return [];
    const say = String(data.say ?? "").trim().slice(0, 600);
    const draw = (Array.isArray(data.draw) ? data.draw : []).slice(0, 60).map(elementOf).filter((element: Element | null): element is Element => element !== null);
    const erase = (Array.isArray(data.erase) ? data.erase : []).filter((id: unknown): id is string => typeof id === "string").slice(0, 60);
    const section = typeof data.section === "string" ? data.section.replace(/\s+/g, " ").trim().slice(0, 80) : "";
    return say || draw.length || erase.length || section ? [{ say, draw, clear: data.clear === true, erase, section, check: (Array.isArray(data.check) ? data.check : []).slice(0, 12) }] : [];
  });
}

// ------------------------------------------------------------------------------------------- graphs

const CALLS: Record<string, (x: number) => number> = { sin: Math.sin, cos: Math.cos, tan: Math.tan, asin: Math.asin, acos: Math.acos, atan: Math.atan, sqrt: Math.sqrt, abs: Math.abs, exp: Math.exp, ln: Math.log, log: Math.log10, floor: Math.floor, ceil: Math.ceil };
/** "2x^2 - sin(x)" as something that can be worked out. It knows arithmetic and nothing else, so no text can do harm. `letters` are other names that it may contain, each one letter long. */
export function formulaOf(source: string, letters: string[] = []): (x: number, values?: Record<string, number>) => number {
  const given: Record<string, number> = {};
  const tokens = source.toLowerCase().replace(/π/g, "pi").replace(/[−–]/g, "-").replace(/[×·]/g, "*").replace(/÷/g, "/").replace(/²/g, "^2").replace(/³/g, "^3").match(/\d+(?:\.\d+)?|\.\d+|[a-z]+|[-+*/^()|]|\S/g)?.flatMap((token) => (letters.length && /^[a-z]{2,}$/.test(token) && token !== "pi" && !Object.hasOwn(CALLS, token) && [...token].every((letter) => letter === "x" || letters.includes(letter)) ? [...token] : [token])) ?? [];
  let next = 0;
  type Part = (x: number) => number;
  const fail = (): never => { throw new Error(`Not a formula: ${source}`); };
  const sum = (): Part => { let left = product(); while (tokens[next] === "+" || tokens[next] === "-") { const plus = tokens[next++] === "+", a = left, b = product(); left = (x) => (plus ? a(x) + b(x) : a(x) - b(x)); } return left; };
  const product = (): Part => {
    let left = sign();
    for (;;) {
      const token = tokens[next];
      if (token === "*" || token === "/") { next += 1; const a = left, b = sign(); left = token === "*" ? (x) => a(x) * b(x) : (x) => a(x) / b(x); }
      // "2x" and "3(x + 1)" leave the sign out.
      else if (token && /^[a-z\d.(]/.test(token)) { const a = left, b = power(); left = (x) => a(x) * b(x); }
      else return left;
    }
  };
  const sign = (): Part => { if (tokens[next] === "-") { next += 1; const a = sign(); return (x) => -a(x); } if (tokens[next] === "+") next += 1; return power(); };
  const power = (): Part => { const base = atom(); if (tokens[next] !== "^") return base; next += 1; const up = sign(); return (x) => base(x) ** up(x); };
  const atom = (): Part => {
    const token = tokens[next++];
    if (token === undefined) return fail();
    if (/^[\d.]/.test(token)) { const value = Number(token); return () => value; }
    if (token === "x") return (x) => x;
    if (letters.includes(token)) return () => given[token] ?? 0;
    if (token === "pi") return () => Math.PI;
    if (token === "e") return () => Math.E;
    if (token === "(") { const inner = sum(); if (tokens[next++] !== ")") fail(); return inner; }
    if (token === "|") { const inner = sum(); if (tokens[next++] !== "|") fail(); return (x) => Math.abs(inner(x)); }
    if (Object.hasOwn(CALLS, token)) { const call = CALLS[token], inner = atom(); return (x) => call(inner(x)); }
    return fail();
  };
  const whole = sum();
  if (next < tokens.length) fail();
  return letters.length ? (x, values) => { Object.assign(given, values); return whole(x); } : (x) => whole(x);
}

/** The range of a graph and its line, broken where the function jumps or has no value. */
export function plotLines({ f, from, to, low, high, x, y, w, h, dials = [] }: Plot): { low: number; high: number; lines: Point[][] } {
  const rule = formulaOf(f, dials.map(({ name }) => name)), values = valuesOf(dials), value = (at: number) => rule(at, values), steps = 320;
  const all = Array.from({ length: steps + 1 }, (_, index) => value(from + ((to - from) * index) / steps));
  if (low === undefined || high === undefined) {
    // The few wildest values do not decide how everything else looks.
    const sorted = all.filter(Number.isFinite).sort((a, b) => a - b), pick = (share: number) => sorted[Math.min(sorted.length - 1, Math.max(0, Math.round(share * (sorted.length - 1))))] ?? 0;
    low = Math.min(0, pick(0.03)); high = Math.max(0, pick(0.97));
    if (high - low < 1e-6) { low -= 1; high += 1; }
    const room = (high - low) * 0.08; low -= room; high += room;
  }
  const lines: Point[][] = [[]];
  all.forEach((height, index) => {
    const inside = Number.isFinite(height) && height >= low! && height <= high!, line = lines[lines.length - 1], before = line[line.length - 1];
    const point: Point = [x + (w * index) / steps, y + h - ((height - low!) / (high! - low!)) * h];
    if (!inside || (before && Math.abs(point[1] - before[1]) > h * 0.6)) { if (line.length) lines.push([]); }
    if (inside) lines[lines.length - 1].push(point);
  });
  return { low, high, lines: lines.filter((line) => line.length > 1) };
}

// ------------------------------------------------------------------------------------------- where things are

/** A curve through all points, as many short straight ones. A sharp turn stays a corner, so a triangle is one. */
export function smooth(points: Point[], step = 9): Point[] {
  if (points.length < 3) return points;
  const corner = (index: number) => {
    const [a, b, c] = [points[index - 1], points[index], points[index + 1]];
    if (!a || !c) return false;
    const turn = Math.abs(Math.atan2(c[1] - b[1], c[0] - b[0]) - Math.atan2(b[1] - a[1], b[0] - a[0]));
    return Math.min(turn, Math.PI * 2 - turn) > 1.2;
  };
  const out: Point[] = [points[0]];
  for (let index = 0; index < points.length - 1; index += 1) {
    const b = points[index], c = points[index + 1], a = corner(index) ? b : points[index - 1] ?? b, d = corner(index + 1) ? c : points[index + 2] ?? c;
    const parts = Math.max(1, Math.min(40, Math.ceil(Math.hypot(c[0] - b[0], c[1] - b[1]) / step)));
    for (let part = 1; part <= parts; part += 1) {
      const t = part / parts, u = t * t, v = u * t;
      out.push([0, 1].map((axis) => 0.5 * (2 * b[axis] + (c[axis] - a[axis]) * t + (2 * a[axis] - 5 * b[axis] + 4 * c[axis] - d[axis]) * u + (3 * b[axis] - a[axis] - 3 * c[axis] + d[axis]) * v)) as Point);
    }
  }
  return out;
}

/** The same small wobble for the same number, like a hand that is not a machine. */
const wobble = (seed: number) => { const wild = Math.sin(seed * 12.9898) * 43758.5453; return (wild - Math.floor(wild) - 0.5) * 2; };
/** The lines that a hand would draw for a shape. */
export function linesOf(stroke: Shape | Mark, seed = 1): Point[][] {
  const off = (index: number, size = 3) => (stroke.mine ? 0 : wobble(seed * 7 + index) * size);
  switch (stroke.kind) {
    case "line": case "arrow": {
      const { x1, y1, x2, y2 } = stroke, length = Math.hypot(x2 - x1, y2 - y1), bend = Math.min(9, length / 40);
      const middle: Point = [(x1 + x2) / 2 + off(1, bend), (y1 + y2) / 2 + off(2, bend)], line = smooth([[x1, y1], middle, [x2, y2]]);
      if (stroke.kind === "line") return [line];
      const angle = Math.atan2(y2 - y1, x2 - x1), head = Math.min(30, 12 + length / 14), tip = (turn: number): Point => [x2 - Math.cos(angle + turn) * head, y2 - Math.sin(angle + turn) * head];
      return [line, [tip(0.48), [x2, y2], tip(-0.48)]];
    }
    case "box": { const { x, y, w, h } = stroke; return [[[x, y + off(1)], [x + w + off(2), y], [x + w, y + h + off(3)], [x + off(4), y + h], [x, y - (stroke.mine ? 0 : 4)]]]; }
    case "circle": {
      const { x, y, rx, ry } = stroke, start = stroke.mine ? -1.57 : off(1, 0.5) - 1.9, count = 27;
      return [smooth(Array.from({ length: count }, (_, index) => { const angle = start + (index / (count - 1)) * Math.PI * (stroke.mine ? 2 : 2.06), more = 1 + off(index % (count - 1), 0.008); return [x + Math.cos(angle) * rx * more, y + Math.sin(angle) * ry * more] as Point; }))];
    }
    case "path": return [smooth(stroke.closed ? [...stroke.points, stroke.points[0]] : stroke.points)];
    case "bits": return stroke.lines;
    case "highlight": return stroke.points ? [smooth(stroke.points)] : [];
  }
}

export type Box = { x: number; y: number; w: number; h: number };
/** Where something is. Writing is measured roughly here; the board itself measures the real letters. */
export function boxOf(stroke: Stroke): Box {
  switch (stroke.kind) {
    case "text": case "code": case "formula": { const lines = stroke.text.split("\n"), wide = Math.max(...lines.map((line) => line.length)); return { x: stroke.x, y: stroke.y - stroke.size * 0.8, w: wide * stroke.size * (stroke.kind === "code" ? 0.6 : 0.43), h: lines.length * stroke.size * 1.25 }; }
    case "plot": return { x: stroke.x, y: stroke.y, w: stroke.w, h: stroke.h };
    case "sim": return { x: stroke.x, y: stroke.y, w: stroke.w, h: stroke.h + Math.ceil(stroke.dials.length / 2) * 46 };
    case "box": return { x: stroke.x, y: stroke.y, w: stroke.w, h: stroke.h };
    case "highlight": if (!stroke.points) return { x: stroke.x!, y: stroke.y!, w: stroke.w!, h: stroke.h! };
  }
  const points = linesOf(stroke as Shape).flat(), xs = points.map(([x]) => x), ys = points.map(([, y]) => y), x = Math.min(...xs), y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}
export const overlap = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
export const around = (boxes: Box[]): Box | null => {
  if (!boxes.length) return null;
  const x = Math.min(...boxes.map((box) => box.x)), y = Math.min(...boxes.map((box) => box.y));
  return { x, y, w: Math.max(...boxes.map((box) => box.x + box.w)) - x, h: Math.max(...boxes.map((box) => box.y + box.h)) - y };
};

const toLine = ([px, py]: Point, [ax, ay]: Point, [bx, by]: Point) => { const dx = bx - ax, dy = by - ay, t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(px - ax - dx * t, py - ay - dy * t); };
/** Whether a round tip at a point touches something. `box` is the measured one, for writing. */
export function touches(stroke: Stroke, point: Point, reach: number, box: Box = boxOf(stroke)): boolean {
  if (point[0] < box.x - reach - 60 || point[1] < box.y - reach - 60 || point[0] > box.x + box.w + reach + 60 || point[1] > box.y + box.h + reach + 60) return false;
  if (stroke.kind === "text" || stroke.kind === "code" || stroke.kind === "formula" || stroke.kind === "plot" || stroke.kind === "sim" || (stroke.kind === "highlight" && !stroke.points)) return point[0] > box.x - reach && point[1] > box.y - reach && point[0] < box.x + box.w + reach && point[1] < box.y + box.h + reach;
  const half = ((stroke as Shape).width ?? 5) / 2;
  return linesOf(stroke as Shape).some((line) => line.some((from, index) => index > 0 && toLine(point, line[index - 1], from) < reach + half));
}

/** What is left when a round eraser goes over it: the same thing, bits of it, or nothing. */
export function erased(stroke: Stroke, point: Point, reach: number, box?: Box): Stroke | null {
  if (!touches(stroke, point, reach, box)) return stroke;
  if (stroke.kind === "text" || stroke.kind === "code" || stroke.kind === "formula" || stroke.kind === "plot" || stroke.kind === "sim" || (stroke.kind === "highlight" && !stroke.points)) return null;
  const left: Point[][] = [];
  for (const line of linesOf(stroke as Shape)) {
    let part: Point[] = [];
    const keep = () => { if (part.length > 1) left.push(part); part = []; };
    line.forEach((to, index) => {
      if (!index) { if (Math.hypot(to[0] - point[0], to[1] - point[1]) > reach) part.push(to); return; }
      const from = line[index - 1], pieces = Math.max(1, Math.ceil(Math.hypot(to[0] - from[0], to[1] - from[1]) / Math.max(3, reach / 3)));
      for (let piece = 1; piece <= pieces; piece += 1) {
        const spot: Point = [from[0] + ((to[0] - from[0]) * piece) / pieces, from[1] + ((to[1] - from[1]) * piece) / pieces];
        if (Math.hypot(spot[0] - point[0], spot[1] - point[1]) > reach) { if (piece === pieces || !part.length) part.push(spot); } else { if (piece > 1 && part.length) part.push([from[0] + ((to[0] - from[0]) * (piece - 1)) / pieces, from[1] + ((to[1] - from[1]) * (piece - 1)) / pieces]); keep(); }
      }
    });
    keep();
  }
  if (!left.length) return null;
  const { ink, width, id, mine } = stroke as Shape;
  if (stroke.kind === "highlight") return left.length === 1 ? { ...stroke, points: left[0] } : { ...stroke, points: left.reduce((long, part) => (part.length > long.length ? part : long)) };
  return { kind: "bits", lines: left, ink, ...(width ? { width } : {}), ...(id ? { id } : {}), ...(mine ? { mine } : {}) };
}

/** Moves and stretches something: every point goes from the old box to the new one. */
export function fitted(stroke: Stroke, from: Box, to: Box): Stroke {
  const sx = to.w / (from.w || 1), sy = to.h / (from.h || 1), x = (value: number) => to.x + (value - from.x) * sx, y = (value: number) => to.y + (value - from.y) * sy, line = (points: Point[]) => points.map(([px, py]): Point => [x(px), y(py)]);
  switch (stroke.kind) {
    case "text": case "code": case "formula": return { ...stroke, x: x(stroke.x), y: y(stroke.y), size: Math.max(8, stroke.size * sy) };
    case "line": case "arrow": return { ...stroke, x1: x(stroke.x1), y1: y(stroke.y1), x2: x(stroke.x2), y2: y(stroke.y2) };
    case "box": case "plot": case "sim": return { ...stroke, x: x(stroke.x), y: y(stroke.y), w: stroke.w * sx, h: stroke.h * sy };
    case "circle": return { ...stroke, x: x(stroke.x), y: y(stroke.y), rx: stroke.rx * sx, ry: stroke.ry * sy };
    case "path": return { ...stroke, points: line(stroke.points) };
    case "bits": return { ...stroke, lines: stroke.lines.map(line) };
    case "highlight": return stroke.points ? { ...stroke, points: line(stroke.points) } : { ...stroke, x: x(stroke.x!), y: y(stroke.y!), w: stroke.w! * sx, h: stroke.h! * sy };
  }
}

/** What the AI gets to read of the board: every point rounded, long lines thinned out, and for a highlight the words under it. */
export function boardText(strokes: Stroke[]): object[] {
  const thin = (points: Point[], most = 20) => points.filter((_, index) => index % Math.max(1, Math.ceil(points.length / most)) === 0 || index === points.length - 1).map(([x, y]) => [Math.round(x), Math.round(y)]);
  return strokes.map((stroke) => {
    const { width: _width, ...rest } = stroke as Shape & { width?: number };
    if (stroke.kind === "path") return { ...rest, points: thin(stroke.points) };
    if (stroke.kind === "bits") return { ...rest, lines: stroke.lines.slice(0, 6).map((line) => thin(line, 8)) };
    if (stroke.kind !== "highlight") return rest;
    const box = boxOf(stroke), grown = stroke.points ? { x: box.x - stroke.width! / 2, y: box.y - stroke.width! / 2, w: box.w + stroke.width!, h: box.h + stroke.width! } : box;
    return { kind: "highlight", id: stroke.id, ink: stroke.ink, mine: stroke.mine, ...Object.fromEntries(Object.entries(grown).map(([key, value]) => [key, Math.round(value)])), important: strokes.filter((other) => other.kind !== "highlight" && overlap(boxOf(other), grown)).map((other) => ("text" in other ? other.text : other.kind === "plot" ? `graph of ${other.f}` : `${other.kind} ${other.id ?? ""}`.trim())).slice(0, 12) };
  });
}

/** "Teach me photosynthesis on a whiteboard": what to teach, or null when the board was not asked for. */
export function boardWish(prompt: string): string | null {
  const text = prompt.trim();
  if (/^(?:please |nokto,? )*(?:open|show)(?: me)? (?:the |a )?(?:white|black)?board[.!]?$/i.test(text)) return "";
  if (/\b(?:microsoft|miro|figma|google|excalidraw)\b/i.test(text)) return null;
  const named = /\b(?:white|black|drawing |sketch )board\b|\bon (?:a|the|your) board\b/i.test(text);
  if (named && /\b(?:teach|explain|draw|show|sketch|display|use|write|open|solve|lesson|demonstrate|illustrate)\b/i.test(text)) return text;
  return /^(?:(?:hey|ok|okay|please|nokto|can you|could you)[\s,]+)*(?:teach me|give me a lesson|draw me|sketch|draw)\b/i.test(text) && !/\b(?:hologram|file|document|docx|paint|notepad)\b/i.test(text) ? text : null;
}

/** Whether a point lies inside a closed line. */
export function inside([x, y]: Point, line: Point[]): boolean {
  let odd = false;
  for (let at = 0, before = line.length - 1; at < line.length; before = at, at += 1) {
    const [ax, ay] = line[at], [bx, by] = line[before];
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) odd = !odd;
  }
  return odd;
}
/** The closed line of a shape that a bucket can fill, or null when it is open. */
export function hullOf(stroke: Stroke): Point[] | null {
  if (stroke.kind !== "box" && stroke.kind !== "circle" && stroke.kind !== "path") return null;
  const [line] = linesOf(stroke), first = line[0], last = line[line.length - 1], box = boxOf(stroke);
  return stroke.kind !== "path" || stroke.closed || Math.hypot(first[0] - last[0], first[1] - last[1]) < Math.max(14, Math.hypot(box.w, box.h) * 0.12) ? line : null;
}

/**
 * Pours color into a picture at one spot: `wall` says which pixels are lines. The result is the edge of the filled area, or
 * null when it runs out of the picture.
 */
export function pour(wall: Uint8Array, wide: number, high: number, x: number, y: number): Point[] | null {
  const start = y * wide + x;
  if (x < 1 || y < 1 || x >= wide - 1 || y >= high - 1 || wall[start]) return null;
  const wet = new Uint8Array(wide * high), stack = [start];
  wet[start] = 1;
  while (stack.length) {
    const at = stack.pop()!, column = at % wide;
    if (column === 0 || column === wide - 1 || at < wide || at >= wide * (high - 1)) return null;
    for (const next of [at - 1, at + 1, at - wide, at + wide]) if (!wet[next] && !wall[next]) { wet[next] = 1; stack.push(next); }
  }
  // Walks around the area with one hand on its edge, from its topmost pixel.
  const first = wet.indexOf(1), turns = [1, 1 + wide, wide, wide - 1, -1, -1 - wide, -wide, 1 - wide], edge: Point[] = [];
  let at = first, facing = 0;
  do {
    edge.push([at % wide, Math.floor(at / wide)]);
    let step = 0;
    for (facing = (facing + 6) % 8; step < 8 && !wet[at + turns[facing]]; step += 1) facing = (facing + 1) % 8;
    if (step === 8) break;
    at += turns[facing];
  } while (at !== first && edge.length < 40_000);
  return edge.length > 8 ? edge : null;
}
