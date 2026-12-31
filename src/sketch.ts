/** What a hand has drawn or written. Shapes are recognized right here, without an AI; handwriting goes to one, and comes back as text (electron/board.ts). */
import type { Box, Point, Shape, Stroke, Writing } from "./board.ts";

const far = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const boxOfPoints = (points: Point[]): Box => { const xs = points.map(([x]) => x), ys = points.map(([, y]) => y), x = Math.min(...xs), y = Math.min(...ys); return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y }; };
const toSegment = ([px, py]: Point, [ax, ay]: Point, [bx, by]: Point) => { const dx = bx - ax, dy = by - ay, t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(px - ax - dx * t, py - ay - dy * t); };
/** Only the corners of a line. */
export function corners(points: Point[], reach: number): Point[] {
  if (points.length < 3) return points;
  const [a, z] = [points[0], points[points.length - 1]];
  let most = 0, at = 0;
  points.forEach((point, index) => { const off = toSegment(point, a, z); if (off > most) { most = off; at = index; } });
  return most <= reach ? [a, z] : [...corners(points.slice(0, at + 1), reach).slice(0, -1), ...corners(points.slice(at), reach)];
}
/** Points at even distances, so that slow parts of a line do not count more. */
function even(points: Point[], count: number): Point[] {
  const whole = points.reduce((sum, point, index) => sum + (index ? far(point, points[index - 1]) : 0), 0), step = whole / (count - 1), out: Point[] = [points[0]];
  let left = step;
  for (let index = 1; index < points.length; index += 1) {
    let from = points[index - 1];
    for (let length = far(from, points[index]); length >= left && out.length < count; length = far(from, points[index])) { const t = left / (length || 1); from = [from[0] + (points[index][0] - from[0]) * t, from[1] + (points[index][1] - from[1]) * t]; out.push(from); left = step; }
    left -= far(from, points[index]);
  }
  while (out.length < count) out.push(points[points.length - 1]);
  return out;
}

/** The clean form of a line drawn by hand: a straight line, an arrow, a triangle, a box, a circle. Null when it is none of these. */
export function cleaned(raw: Point[], look: { ink: string; width?: number }): Shape | null {
  if (raw.length < 4) return null;
  const points = even(raw, 72), box = boxOfPoints(points), size = Math.hypot(box.w, box.h), [a, z] = [points[0], points[points.length - 1]], length = points.reduce((sum, point, index) => sum + (index ? far(point, points[index - 1]) : 0), 0);
  if (size < 24) return null;
  const round = (value: number) => Math.round(value * 10) / 10, base = { ...look, mine: true };
  const straight = (from: Point, to: Point) => {
    // Nearly level and nearly upright lines become exactly that.
    const turn = Math.abs(Math.atan2(to[1] - from[1], to[0] - from[0])), level = Math.min(turn, Math.PI - turn) < 0.07, upright = Math.abs(turn - Math.PI / 2) < 0.07;
    return { x1: round(from[0]), y1: round(from[1]), x2: round(upright ? from[0] : to[0]), y2: round(level ? from[1] : to[1]) };
  };
  if (length < far(a, z) * 1.06) return { ...base, kind: "line", ...straight(a, z) };
  const turns = corners(points, size * 0.06);
  // An arrow in one go: a long line, and at its end the pen goes back and forth.
  if (turns.length >= 3 && turns.length <= 5) {
    const long = far(turns[0], turns[1]), head = turns.slice(2);
    if (long > size * 0.72 && head.every((point) => far(point, turns[1]) < long * 0.45) && length < long * 2.3 && far(z, a) > long * 0.55) return { ...base, kind: "arrow", ...straight(turns[0], turns[1]) };
  }
  if (far(a, z) > length * 0.16) return null;
  // Closed. The round one and the one with corners are both tried, and the one that lies closer to the hand wins.
  const cx = box.x + box.w / 2, cy = box.y + box.h / 2, off = (measure: (point: Point) => number) => points.reduce((sum, point) => sum + measure(point), 0) / points.length / size;
  const oval = off(([x, y]) => Math.abs(Math.hypot((x - cx) / (box.w / 2 || 1), (y - cy) / (box.h / 2 || 1)) - 1) * (Math.min(box.w, box.h) / 2));
  // The line may begin in the middle of a side: it is walked from its farthest point.
  const first = points.reduce((best, point, index) => (Math.hypot(point[0] - cx, point[1] - cy) > Math.hypot(points[best][0] - cx, points[best][1] - cy) ? index : best), 0), loop = [...points.slice(first), ...points.slice(0, first), points[first]];
  const edges = corners(loop, size * 0.075).slice(0, -1).filter((point, index, all) => far(point, all[(index + 1) % all.length]) > size * 0.12);
  const sides = off((point) => Math.min(...edges.map((edge, index) => toSegment(point, edge, edges[(index + 1) % edges.length]))));
  if (edges.length === 3 && sides < 0.035 && sides < oval) return { ...base, kind: "path", closed: true, points: edges.map(([x, y]): Point => [round(x), round(y)]) };
  if (edges.length === 4 && sides < 0.035 && sides < oval) {
    const tilt = Math.max(...edges.map((edge, index) => { const next = edges[(index + 1) % 4], turn = Math.abs(Math.atan2(next[1] - edge[1], next[0] - edge[0])) % (Math.PI / 2); return Math.min(turn, Math.PI / 2 - turn); }));
    if (tilt < 0.24) { const square = Math.abs(box.w / box.h - 1) < 0.12 ? (box.w + box.h) / 2 : 0; return { ...base, kind: "box", x: round(box.x), y: round(box.y), w: round(square || box.w), h: round(square || box.h), fill: false }; }
    return { ...base, kind: "path", closed: true, points: edges.map(([x, y]): Point => [round(x), round(y)]) };
  }
  if (oval < 0.05) { const r = Math.abs(box.w / box.h - 1) < 0.18 ? (box.w + box.h) / 4 : 0; return { ...base, kind: "circle", x: round(cx), y: round(cy), rx: round(r || box.w / 2), ry: round(r || box.h / 2), fill: false }; }
  return null;
}

/** Lines of a hand that are neither a shape nor a drawing that he would spoil by reading it: what may be writing. */
export const isScribble = (stroke: Stroke): stroke is Shape => (stroke.kind === "path" && stroke.mine === true && !stroke.closed) || (stroke.kind === "bits" && stroke.mine === true);
/** A piece of writing as the AI has read it. The box goes from 0 to 1000 across the picture: top, left, bottom, right. */
export type ReadLine = { kind: "text" | "formula"; text: string; box: [number, number, number, number] | null };
export function readLines(raw: string): ReadLine[] {
  let data: any;
  try { data = JSON.parse(raw.slice(raw.indexOf("["), raw.lastIndexOf("]") + 1)); } catch { return []; }
  return (Array.isArray(data) ? data : []).slice(0, 40).flatMap((line: any): ReadLine[] => {
    const text = String(line?.text ?? "").trim().slice(0, 300), box = (Array.isArray(line?.box) ? line.box : []).slice(0, 4).map(Number);
    return text ? [{ kind: line.kind === "formula" ? "formula" : "text", text, box: box.length === 4 && box.every((value: number) => value >= 0 && value <= 1000) && box[2] > box[0] && box[3] > box[1] ? box as ReadLine["box"] : null }] : [];
  });
}
/** Where the clean writing goes: over the lines that it was read from. `area` is what the picture showed. */
export function placed(lines: ReadLine[], area: Box, look: { ink: string }): Writing[] {
  return lines.map(({ kind, text, box }, index) => {
    const [top, left, bottom, right] = box ?? [(index / lines.length) * 1000, 0, ((index + 1) / lines.length) * 1000, 1000];
    const high = ((bottom - top) / 1000) * area.h, size = Math.max(26, Math.min(110, Math.min(high * (kind === "formula" ? 0.7 : 0.85), (((right - left) / 1000) * area.w) / Math.max(1, text.replace(/\\[a-z]+/g, "x").length * 0.36))));
    return { kind, text, size: Math.round(size), x: Math.round(area.x + (left / 1000) * area.w), y: Math.round(area.y + (top / 1000) * area.h + (kind === "formula" ? 0 : (high + size * 0.55) / 2)), ink: look.ink, mine: true };
  });
}
