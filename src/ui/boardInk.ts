/** How the things on the board look, finished or half drawn. All sizes are in units of the board. */
import { boxOf, linesOf, plotLines } from "../board";
import type { Box, Ink, Mark, Plot, Point, Shape, Sim, Stroke, Writing } from "../board";
import { DIAL, drawSim, rowsOf } from "./simInk";
import { formula } from "../formula";

export type Drawn = {
  box: Box;
  /** Milliseconds that a hand needs for it. */
  time: number;
  /** Where the pen is after a share of the way. */
  tip: (share: number) => Point;
  /** `heat` is 1 for ink that has just come out of the pen and 0 when it has cooled down. */
  draw: (pen: CanvasRenderingContext2D, share: number, heat: number, /** In seconds, for what moves. */ time?: number) => void;
};
const HAND = '"Caveat Variable", "Cambria Math", "Segoe UI Symbol", cursive', CODE = '"Cascadia Code", Consolas, "DejaVu Sans Mono", monospace';
export const fontOf = (size: number, code = false) => `${code ? 450 : 600} ${size}px ${code ? CODE : HAND}`;
let ruler: CanvasRenderingContext2D | null = null;
const measure = (text: string, font: string) => { ruler ??= document.createElement("canvas").getContext("2d")!; ruler.font = font; return ruler.measureText(text).width; };

const PALETTE: Record<string, string> = { white: "--ink", main: "--a", accent: "--b", green: "#7df0ae", red: "#ff7a70", yellow: "#ffd968", blue: "#6fb1ff", pink: "#ff8fd0" };
export const toneOfInk = (ink: Ink) => { const color = PALETTE[ink] ?? ink; return color.startsWith("--") ? getComputedStyle(document.documentElement).getPropertyValue(color).trim() || "#fff" : color; };
const hot = () => getComputedStyle(document.documentElement).getPropertyValue("--hot").trim() || "#fff";

/** A line as a pen leaves it: it begins and ends thin, and is never quite the same width. */
function ribbon(points: Point[], width: number, even = false): Path2D {
  const path = new Path2D(), left: Point[] = [], right: Point[] = [], count = points.length;
  let run = 0;
  const total = points.reduce((sum, point, index) => (index ? sum + Math.hypot(point[0] - points[index - 1][0], point[1] - points[index - 1][1]) : 0), 0), soft = Math.min(total / 3, width * 5);
  points.forEach((point, index) => {
    const a = points[Math.max(0, index - 1)], b = points[Math.min(count - 1, index + 1)], length = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    if (index) run += Math.hypot(point[0] - points[index - 1][0], point[1] - points[index - 1][1]);
    const ends = even ? 1 : 0.45 + 0.55 * Math.min(1, run / (soft || 1), (total - run) / (soft || 1)), wave = 1 + 0.13 * Math.sin(run / 47 + points[0][0]) + 0.07 * Math.sin(run / 17);
    const half = (width / 2) * ends * wave, nx = (-(b[1] - a[1]) / length) * half, ny = ((b[0] - a[0]) / length) * half;
    left.push([point[0] + nx, point[1] + ny]); right.push([point[0] - nx, point[1] - ny]);
  });
  [...left, ...right.reverse()].forEach(([x, y], index) => (index ? path.lineTo(x, y) : path.moveTo(x, y)));
  path.closePath();
  // Round ends, and round corners where the two sides would cross.
  for (const index of [0, count - 1]) { const [x, y] = points[index], r = (width / 2) * (even ? 1 : 0.45); path.moveTo(x + r, y); path.arc(x, y, r, 0, Math.PI * 2); }
  for (let index = 1; index < count - 1; index += 1) {
    const [a, b, c] = [points[index - 1], points[index], points[index + 1]], turn = Math.abs(Math.atan2(c[1] - b[1], c[0] - b[0]) - Math.atan2(b[1] - a[1], b[0] - a[0]));
    if (Math.min(turn, Math.PI * 2 - turn) > 0.6) { path.moveTo(b[0] + width / 2, b[1]); path.arc(b[0], b[1], width / 2, 0, Math.PI * 2); }
  }
  return path;
}

/** The part of a set of lines that has been drawn after a share of the way, and where the pen is. */
function progress(lines: Point[][]) {
  const lengths = lines.map((line) => line.map((point, index) => (index ? Math.hypot(point[0] - line[index - 1][0], point[1] - line[index - 1][1]) : 0)));
  const total = lengths.flat().reduce((sum, length) => sum + length, 0) || 1;
  const until = (share: number) => {
    let left = total * share;
    const out: Point[][] = [];
    for (let line = 0; line < lines.length && left > 0; line += 1) {
      const part: Point[] = [lines[line][0]];
      for (let index = 1; index < lines[line].length; index += 1) {
        const length = lengths[line][index], a = lines[line][index - 1], b = lines[line][index];
        if (length > left) { const t = left / length; part.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); left = 0; break; }
        part.push(b); left -= length;
      }
      if (part.length > 1) out.push(part);
    }
    return out;
  };
  return { total, until, tip: (share: number): Point => { const done = until(Math.max(0.0001, share)), line = done[done.length - 1] ?? lines[0]; return line[line.length - 1]; } };
}

/** Fills a path, with a glow around it while it is hot. */
function fill(pen: CanvasRenderingContext2D, path: Path2D, tone: string, heat: number) {
  pen.fillStyle = tone;
  pen.fill(path);
  if (heat <= 0.01) return;
  const glow = hot(), alpha = pen.globalAlpha;
  pen.save();
  pen.globalCompositeOperation = "lighter"; pen.lineJoin = "round"; pen.strokeStyle = tone;
  pen.globalAlpha = alpha * heat * 0.12; pen.lineWidth = 22; pen.stroke(path);
  pen.globalAlpha = alpha * heat * 0.24; pen.lineWidth = 9; pen.stroke(path);
  pen.globalAlpha = alpha * heat * 0.75; pen.fillStyle = glow; pen.fill(path);
  pen.restore();
}

function shape(stroke: Shape): Drawn {
  const lines = linesOf(stroke).filter((line) => line.length > 1), width = stroke.width ?? 5, tone = toneOfInk(stroke.ink), { total, until, tip } = progress(lines);
  const whole = lines.map((line) => ribbon(line, width, stroke.mine)), area = new Path2D(), box = boxOf(stroke), filled = "fill" in stroke && stroke.fill;
  if (filled || stroke.paint) lines[0]?.forEach(([x, y], index) => (index ? area.lineTo(x, y) : area.moveTo(x, y)));
  return {
    box, time: Math.min(1800, Math.max(220, total / 1.05)), tip,
    draw: (pen, share, heat) => {
      if (stroke.paint) { pen.globalAlpha = 0.62; pen.fillStyle = toneOfInk(stroke.paint); pen.fill(area); pen.globalAlpha = 1; }
      else if (filled && share > 0.55) { pen.globalAlpha = 0.2 * Math.min(1, (share - 0.55) / 0.45); pen.fillStyle = tone; pen.fill(area); pen.globalAlpha = 1; }
      if (!width) return;
      for (const path of share >= 1 ? whole : until(share).map((line) => ribbon(line, width, stroke.mine))) fill(pen, path, tone, heat);
    },
  };
}

function mark(stroke: Mark): Drawn {
  const tone = toneOfInk(stroke.ink), box = boxOf(stroke);
  if (!stroke.points) return { box, time: 520, tip: (share) => [box.x + box.w * share, box.y + box.h / 2], draw: (pen, share) => { pen.globalAlpha = 0.34; pen.fillStyle = tone; pen.beginPath(); pen.roundRect(box.x, box.y, box.w * share, box.h, Math.min(10, box.h / 4)); pen.fill(); pen.globalAlpha = 1; } };
  const [line] = linesOf(stroke), { total, until, tip } = progress([line]), width = stroke.width ?? 34, half = width / 2;
  return {
    box: { x: box.x - half, y: box.y - half, w: box.w + width, h: box.h + width }, time: Math.max(250, total / 1.4), tip,
    draw: (pen, share) => {
      pen.save();
      Object.assign(pen, { globalAlpha: 0.34, strokeStyle: tone, lineWidth: width, lineCap: "square", lineJoin: "round" });
      for (const part of share >= 1 ? [line] : until(share)) { pen.beginPath(); part.forEach(([x, y], index) => (index ? pen.lineTo(x, y) : pen.moveTo(x, y))); pen.stroke(); }
      pen.restore();
    },
  };
}

type Letters = { text: string; x: number; y: number; font: string; tone: string };
const WORDS = /(#(?![0-9a-f]{3,6}\b).*$|\/\/.*$)|("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`[^`]*`)|\b(\d+(?:\.\d+)?)\b|\b(and|as|async|await|bool|break|case|catch|char|class|const|continue|def|do|double|elif|else|except|false|False|finally|float|for|from|function|if|import|in|int|is|lambda|let|new|None|not|null|or|pass|print|private|public|return|self|static|string|String|struct|switch|this|throw|True|true|try|var|void|while|with|yield)\b/g;

function writing(stroke: Writing): Drawn {
  const { size, x, y } = stroke, tone = toneOfInk(stroke.ink), code = stroke.kind === "code", font = fontOf(size, code), runs: Letters[] = [], rules: Point[][] = [];
  let box: Box;
  if (stroke.kind === "formula") {
    // Several lines stand one below the other.
    let top = 0, wide = 0, first = 0;
    stroke.text.split("\n").forEach((line, index) => {
      const set = formula(line, size, (text, scale) => measure(text, fontOf(scale))), base = index ? top + set.up + size * 0.25 : size * 0.27;
      if (!index) first = base - set.up;
      runs.push(...set.runs.map((run) => ({ text: run.text, x: x + run.x, y: y + base + run.y, font: fontOf(run.size), tone })));
      rules.push(...set.lines.map((part) => part.map(([px, py]): Point => [x + px, y + base + py])));
      top = base + set.down; wide = Math.max(wide, set.w);
    });
    box = { x, y: y + first, w: wide, h: top - first };
  } else {
    const lines = stroke.text.split("\n"), step = size * (code ? 1.45 : 1.12);
    lines.forEach((line, index) => {
      const at = y + index * step;
      if (!code) { runs.push({ text: line, x, y: at, font, tone }); return; }
      let from = 0;
      const put = (text: string, color: string) => { if (text.trim()) runs.push({ text, x: x + measure(line.slice(0, from), font), y: at, font, tone: color }); from += text.length; };
      for (const match of line.matchAll(WORDS)) { put(line.slice(from, match.index), tone); put(match[0], match[1] ? toneOfInk("white") + "99" : toneOfInk(match[2] ? "green" : match[3] ? "yellow" : "accent")); }
      put(line.slice(from), tone);
    });
    box = { x, y: y - size * 0.8, w: Math.max(...lines.map((line) => measure(line, font))), h: (lines.length - 1) * step + size * 1.08 };
    if (code) box = { x: box.x - size * 0.6, y: box.y - size * 0.45, w: box.w + size * 1.2, h: box.h + size * 0.9 };
  }
  // Each letter has its own moment.
  const letters = runs.flatMap(({ text, x: left, y: base, font: own, tone: color }) => [...text].map((letter, index, all) => ({ letter, x: left + measure(all.slice(0, index).join(""), own), y: base, font: own, tone: color })).filter(({ letter }) => letter.trim()));
  const count = letters.length || 1, bars = rules.map((line) => ribbon(line, Math.max(2.5, size * 0.055)));
  const frame = (pen: CanvasRenderingContext2D, alpha: number) => { if (!code) return; pen.globalAlpha = alpha; pen.fillStyle = "#00000066"; pen.beginPath(); pen.roundRect(box.x, box.y, box.w, box.h, 14); pen.fill(); pen.globalAlpha = 1; };
  return {
    box, time: 200 + count * (code ? 34 : 46),
    tip: (share) => { const at = Math.min(count - 1, Math.floor(share * count)), letter = letters[at]; return letter ? [letter.x + (share * count - at) * size * 0.4, letter.y - size * (0.2 + 0.2 * Math.sin(share * count * 5))] : [x, y]; },
    draw: (pen, share, heat) => {
      frame(pen, Math.min(1, share * 6));
      if (share >= 1 && heat <= 0.01) {
        for (const run of runs) { pen.font = run.font; pen.fillStyle = run.tone; pen.fillText(run.text, run.x, run.y); }
      } else {
        const glow = hot(), written = share * (count + 5);
        letters.forEach((item, index) => {
          const own = Math.max(0, Math.min(1, (written - index) / 5));
          if (!own) return;
          const warm = Math.max(heat, share < 1 ? Math.max(0, 1 - (written - index) / 26) : 0);
          pen.font = item.font;
          pen.globalAlpha = own; pen.fillStyle = item.tone; pen.fillText(item.letter, item.x, item.y + (1 - own) * size * 0.16);
          if (warm < 0.02) return;
          pen.save();
          pen.globalCompositeOperation = "lighter"; pen.strokeStyle = item.tone; pen.lineJoin = "round";
          pen.globalAlpha = own * warm * 0.16; pen.lineWidth = size * 0.3; pen.strokeText(item.letter, item.x, item.y);
          pen.globalAlpha = own * warm * 0.7; pen.fillStyle = glow; pen.fillText(item.letter, item.x, item.y + (1 - own) * size * 0.16);
          pen.restore();
        });
        pen.globalAlpha = 1;
      }
      bars.forEach((bar, index) => { if (share >= (index + 1) / (bars.length + 1) || share >= 1) fill(pen, bar, tone, heat); });
    },
  };
}

const nice = (span: number) => { const raw = span / 6, power = 10 ** Math.floor(Math.log10(raw)), rest = raw / power; return (rest < 1.5 ? 1 : rest < 3.5 ? 2 : rest < 7.5 ? 5 : 10) * power; };
function plot(stroke: Plot): Drawn {
  const { x, y, w, h, from, to } = stroke, { low, high, lines } = plotLines(stroke), tone = toneOfInk(stroke.ink), ink = toneOfInk("white");
  const px = (value: number) => x + ((value - from) / (to - from)) * w, py = (value: number) => y + h - ((value - low) / (high - low)) * h;
  const zeroX = Math.min(x + w, Math.max(x, px(0))), zeroY = Math.min(y + h, Math.max(y, py(0))), { until, tip, total } = progress(lines.length ? lines : [[[x, y], [x + 1, y]]]), curve = lines.map((line) => ribbon(line, 6));
  const axes = [ribbon([[x - 12, zeroY], [x + w / 2, zeroY], [x + w + 22, zeroY]], 3.4), ribbon([[zeroX, y + h + 12], [zeroX, y + h / 2], [zeroX, y - 22]], 3.4), ribbon([[x + w + 8, zeroY - 8], [x + w + 22, zeroY], [x + w + 8, zeroY + 8]], 3.4), ribbon([[zeroX - 8, y - 8], [zeroX, y - 22], [zeroX + 8, y - 8]], 3.4)];
  const ticks = (a: number, b: number) => { const step = nice(b - a), out: number[] = []; for (let value = Math.ceil(a / step) * step; value <= b + step * 1e-6; value += step) if (Math.abs(value) > step * 1e-6) out.push(Number(value.toPrecision(6))); return out; };
  return {
    box: { x: x - 30, y: y - 30, w: w + 60, h: h + 60 + rowsOf(stroke.dials) * DIAL }, time: 700 + Math.min(1700, total / 0.9), tip: (share) => (share < 0.25 ? [x + w * share * 4, zeroY] : tip((share - 0.25) / 0.75)),
    draw: (pen, share, heat) => {
      const grid = Math.min(1, share * 4);
      pen.strokeStyle = ink; pen.lineWidth = 1; pen.globalAlpha = 0.14 * grid;
      pen.beginPath();
      for (const value of ticks(from, to)) { pen.moveTo(px(value), y); pen.lineTo(px(value), y + h); }
      for (const value of ticks(low, high)) { pen.moveTo(x, py(value)); pen.lineTo(x + w, py(value)); }
      pen.stroke();
      pen.globalAlpha = grid;
      for (const axis of axes) fill(pen, axis, ink, 0);
      pen.font = fontOf(26); pen.fillStyle = ink; pen.globalAlpha = 0.8 * grid;
      pen.textAlign = "center";
      for (const value of ticks(from, to)) pen.fillText(String(value).replace("-", "−"), px(value), zeroY + 26);
      pen.fillText("x", x + w + 24, zeroY + 28);
      pen.textAlign = "right";
      for (const value of ticks(low, high)) pen.fillText(String(value).replace("-", "−"), zeroX - 10, py(value) + 8);
      pen.fillText("y", zeroX - 16, y - 12);
      pen.textAlign = "left"; pen.globalAlpha = 1;
      const drawn = Math.max(0, (share - 0.25) / 0.75);
      for (const path of drawn >= 1 ? curve : until(drawn).map((line) => ribbon(line, 6))) fill(pen, path, tone, heat);
    },
  };
}

function sim(stroke: Sim): Drawn {
  const box = boxOf(stroke);
  return { box, time: 900, tip: (share) => [stroke.x + stroke.w * (0.5 + 0.5 * Math.sin(share * 30)), stroke.y + stroke.h * share], draw: (pen, share, _heat, time = 0) => drawSim(pen, stroke, share, time) };
}

export function drawnOf(stroke: Stroke): Drawn {
  switch (stroke.kind) {
    case "text": case "code": case "formula": return writing(stroke);
    case "plot": return plot(stroke);
    case "highlight": return mark(stroke);
    case "sim": return sim(stroke);
    default: return shape(stroke);
  }
}
