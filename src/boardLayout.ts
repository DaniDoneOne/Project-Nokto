/**
 * Where everything on the board goes. The AI only says what belongs together and in which order: it cannot see how wide its
 * letters get, so the places are worked out here. A lesson runs down a column, then goes on in the next one to the right,
 * with a line between them, like the pages of an open notebook. Nothing is ever put on top of something else.
 */
import { around, boxOf, fitted, linesOf, overlap } from "./board.ts";
import type { Box, Lesson, Point, Shape, Stroke, Writing } from "./board.ts";

/** Two columns fill one screen. */
export const COLUMN = 700, GUTTER = 90, PAGE = 800;
const LEFT = 60, COLUMNS = 4;
/** Where the lesson goes on. `low` is the lowest point of this row of columns. */
export type Page = { top: number; column: number; y: number; last: Box | null; low: number; /** Where the latest drawing was meant to be, where it went, and how much smaller it got. */ figure?: { from: Box; to: Box; share: number } };
export type Placed = { stroke: Stroke; box: Box };
/** Measures something with its real letters. */
export type Look = (stroke: Stroke) => Box;

const isWriting = (stroke: Stroke): stroke is Writing => stroke.kind === "text" || stroke.kind === "code" || stroke.kind === "formula";
const isShape = (stroke: Stroke): stroke is Shape => stroke.kind === "box" || stroke.kind === "circle" || (stroke.kind === "path" && stroke.closed);
const grown = ({ x, y, w, h }: Box, by: number): Box => ({ x: x - by, y: y - by, w: w + by * 2, h: h + by * 2 });
const move = (stroke: Stroke, from: Box, to: Box) => fitted(stroke, from, to);
const middle = ({ x, y, w, h }: Box): Point => [x + w / 2, y + h / 2];

/** Whether a straight line runs through a box. */
export function through([ax, ay]: Point, [bx, by]: Point, { x, y, w, h }: Box): boolean {
  let from = 0, to = 1;
  for (const [start, way, low, high] of [[ax, bx - ax, x, x + w], [ay, by - ay, y, y + h]]) {
    if (Math.abs(way) < 1e-9) { if (start < low || start > high) return false; continue; }
    const a = (low - start) / way, b = (high - start) / way;
    from = Math.max(from, Math.min(a, b)); to = Math.min(to, Math.max(a, b));
  }
  return from <= to;
}
/** Whether something would stand on another thing. Of a line only the line itself counts, not the box around it. */
function covers({ stroke, box }: Placed, place: Box): boolean {
  if (stroke.kind === "highlight" || !overlap(box, place)) return false;
  if (isWriting(stroke) || stroke.kind === "plot" || stroke.kind === "sim") return true;
  return linesOf(stroke as Shape).some((line) => line.some((point, index) => index > 0 && through(line[index - 1], point, place)));
}

/** Breaks a text into lines that fit. Words that are longer than a line stay whole. */
export function wrapped(stroke: Writing, wide: number, look: Look): Writing {
  if (stroke.kind !== "text" || look(stroke).w <= wide) return stroke;
  const lines = stroke.text.split("\n").flatMap((text) => {
    const out = [""];
    for (const word of text.split(" ")) { const next = out[out.length - 1] ? `${out[out.length - 1]} ${word}` : word; if (out[out.length - 1] && look({ ...stroke, text: next }).w > wide) out.push(word); else out[out.length - 1] = next; }
    return out;
  });
  return { ...stroke, text: lines.join("\n") };
}
/** Something in a size that fits into a space. */
function sized(stroke: Stroke, wide: number, high: number, look: Look): Placed {
  const next = isWriting(stroke) ? wrapped(stroke, wide, look) : stroke, box = look(next), share = Math.min(1, wide / box.w, high / box.h);
  if (share === 1) return { stroke: next, box };
  const small = isWriting(next) ? { ...next, size: next.size * share } : next.kind === "plot" || next.kind === "sim" ? { ...next, w: next.w * share, h: next.h * share } : move(next, box, { ...box, w: box.w * share, h: box.h * share });
  return { stroke: small, box: look(small) };
}

/** The nearest free place around where something wanted to be, or below everything that is in its way. */
function free(box: Box, there: Placed[]): Box {
  const blocked = (place: Box) => there.some((other) => covers(other, place));
  if (!blocked(box)) return box;
  for (let ring = 1; ring <= 14; ring += 1) for (const [dx, dy] of [[0, 1], [0, -1], [1, 0], [-1, 0], [1, 1], [-1, 1], [1, -1], [-1, -1]]) {
    const place = { ...box, x: box.x + dx * ring * 16, y: box.y + dy * ring * 14 };
    if (!blocked(place)) return place;
  }
  let place = box;
  for (let tries = 0; tries < 400 && blocked(place); tries += 1) place = { ...place, y: place.y + 30 };
  return place;
}

/** Puts the words of a drawing in order: a label sits in the middle of its shape, and no label lies on a line or on another one. */
export function tidied(strokes: Stroke[], look: Look): Placed[] {
  const shapes = strokes.filter(isShape).map((stroke) => ({ stroke, box: look(stroke) })), words = strokes.filter(isWriting);
  const hosts = new Map(words.map((word) => {
    const [x, y] = middle(look(word));
    return [word, shapes.filter(({ box }) => x > box.x && y > box.y && x < box.x + box.w && y < box.y + box.h).sort((a, b) => a.box.w * a.box.h - b.box.w * b.box.h)[0]] as const;
  }));
  const placed: Placed[] = strokes.filter((stroke) => !isWriting(stroke)).map((stroke) => ({ stroke, box: look(stroke) }));
  const done = new Map<Stroke, Placed>(placed.map((item) => [item.stroke, item]));
  // Labels in shapes first: they have only one right place.
  for (const word of [...words].sort((a, b) => Number(!hosts.get(a)) - Number(!hosts.get(b)))) {
    const host = hosts.get(word), alone = host && words.filter((other) => hosts.get(other) === host).length === 1;
    let item: Placed = { stroke: word, box: look(word) };
    if (host && alone) {
      const room = host.stroke.kind === "circle" ? 0.72 : 0.88;
      item = sized(word, host.box.w * room, host.box.h * room, look);
      const [x, y] = middle(host.box), to = { ...item.box, x: x - item.box.w / 2, y: y - item.box.h / 2 };
      item = { stroke: move(item.stroke, item.box, to), box: to };
    } else {
      const to = free(item.box, placed);
      item = { stroke: move(word, item.box, to), box: to };
    }
    placed.push(item);
    done.set(word, item);
  }
  return strokes.map((stroke) => done.get(stroke)!);
}

/** A mark that is tied to something by its name: around it, behind it, or from it to something else. */
function tied({ mark, on, to, ink }: { mark: string; on: string; to?: string; ink: string }, all: Placed[]): Stroke | null {
  const clear = (line: Stroke) => !all.some(({ stroke, box }) => isWriting(stroke) && stroke.id !== on && stroke.id !== to && covers({ stroke: line, box: boxOf(line) }, grown(box, -3)));
  const find = (id: string) => { const own = all.filter(({ stroke }) => stroke.id === id); return around(own.map(({ box }) => box)); };
  const box = find(on), end = to ? find(to) : null;
  if (!box) return null;
  if (mark === "arrow" || mark === "line") {
    if (!end) return null;
    const [a, b] = [middle(box), middle(end)], edge = (from: Point, toward: Point, rim: Box): Point => {
      const dx = toward[0] - from[0], dy = toward[1] - from[1], share = Math.min(rim.w / 2 / (Math.abs(dx) || 1e-9), rim.h / 2 / (Math.abs(dy) || 1e-9), 0.48);
      return [from[0] + dx * share, from[1] + dy * share];
    };
    const [from, until] = [edge(a, b, grown(box, 12)), edge(b, a, grown(end, 12))];
    const straight: Stroke = { kind: mark, x1: from[0], y1: from[1], x2: until[0], y2: until[1], ink };
    // It never crosses out words. Without a clear way it is left out, and what he says has to do.
    return clear(straight) ? straight : null;
  }
  const { x, y, w, h } = grown(box, 10);
  if (mark === "circle") {
    const ring: Stroke = { kind: "circle", x: x + w / 2, y: y + h / 2, rx: w * 0.58 + 6, ry: h * 0.62 + 6, fill: false, ink };
    // Around something with close neighbors it would run through them. Then a marker behind it says the same.
    return clear(ring) ? ring : { kind: "highlight", x, y, w, h, ink };
  }
  return mark === "highlight" ? { kind: "highlight", x, y, w, h, ink } : { kind: "box", x, y, w, h, fill: false, ink };
}

/** Finds a place for everything in one step of a lesson. `view` is what should be seen meanwhile, or null when it does not matter. */
export function arrange(lesson: Lesson, page: Page | null, there: Placed[], look: Look): { strokes: Stroke[]; page: Page | null; view: Box | null } {
  const out: Placed[] = [], all = () => [...there, ...out], add = (stroke: Stroke) => { out.push({ stroke, box: look(stroke) }); };
  let now = page && { ...page }, flowed = false;
  const left = () => LEFT + now!.column * (COLUMN + GUTTER);
  const rule = (x1: number, y1: number, x2: number, y2: number) => add({ kind: "line", x1, y1, x2, y2, ink: "main", width: 2 });
  const row = () => {
    const lowest = around(all().filter(({ stroke }) => stroke.kind !== "highlight").map(({ box }) => box));
    const top = lowest ? Math.max(lowest.y + lowest.h, now?.low ?? -Infinity) + 130 : 60;
    now = { top, column: 0, y: top, last: null, low: top };
    if (lowest) rule(LEFT, top - 65, LEFT + COLUMN * 2 + GUTTER, top - 65);
  };
  const next = () => {
    if (!now || now.column + 1 >= COLUMNS) { row(); return; }
    now = { ...now, column: now.column + 1, y: now.top, last: null };
    rule(left() - GUTTER / 2, now.top - 10, left() - GUTTER / 2, now.top + PAGE - 40);
  };
  /** Down the column, past whatever the user has put there, and into the next one when this one is full. */
  const seat = (w: number, h: number): Box => {
    for (let tries = 0; tries < 300; tries += 1) {
      const box = { x: left(), y: now!.y, w, h };
      if (now!.y > now!.top && now!.y + h > now!.top + PAGE) { next(); continue; }
      const other = all().find((item) => covers(item, grown(box, 6)));
      if (!other) return box;
      now!.y = Math.max(now!.y + 12, other.box.y + other.box.h + 14);
    }
    return { x: left(), y: now!.y, w, h };
  };
  const put = (items: Placed[], gap: number, side = false) => {
    const from = around(items.map(({ box }) => box))!, last = now!.last;
    let to: Box | null = null;
    // A remark stands beside the thing that it belongs to, when there is room.
    if (side && last) { const box = { ...from, x: last.x + last.w + 40, y: last.y + (last.h - from.h) / 2 }; if (box.x + box.w <= left() + COLUMN && !all().some((item) => covers(item, grown(box, 4)))) to = box; }
    to ??= seat(from.w, from.h);
    for (const { stroke, box } of items) { const place = { ...box, x: box.x + to.x - from.x, y: box.y + to.y - from.y }; out.push({ stroke: move(stroke, box, place), box: place }); }
    now!.y = Math.max(now!.y, to.y + to.h + gap);
    now!.low = Math.max(now!.low, now!.y);
    if (!side) now!.last = to;
    flowed = true;
  };
  const begin = () => { if (!now) row(); };
  const boxes = (strokes: Stroke[]) => around(strokes.map(look))!;
  /** Lines and shapes with places of their own, outside of a drawing. Their numbers only mean something beside what they were made for. */
  const isLoose = (element: Lesson["draw"][number]): element is Stroke => element.kind !== "flow" && element.kind !== "figure" && element.kind !== "tie" && element.kind !== "highlight" && element.kind !== "plot" && element.kind !== "sim";
  const figure = (strokes: Stroke[]) => {
    const items = tidied(strokes, look);
    if (!items.length) return;
    begin();
    const size = around(items.map(({ box }) => box))!, share = Math.min(1, COLUMN / size.w, (PAGE - 80) / size.h);
    put(share === 1 ? items : items.map(({ stroke, box }) => { const to = { x: box.x * share, y: box.y * share, w: box.w * share, h: box.h * share }; return { stroke: move(stroke, box, to), box: to }; }), 34);
    now!.figure = { from: size, to: now!.last!, share };
  };
  /** Puts together what belongs together: a line that was written after a drawing, in its measures, becomes a part of it. */
  const draw: Lesson["draw"] = [];
  for (const element of lesson.draw) {
    const before = draw.findLastIndex(({ kind }) => kind === "figure"), host = draw[before], last = draw.at(-1);
    const own = isLoose(element) && there.some(({ stroke, box }) => stroke.mine && overlap(grown(box, 140), look(element)));
    if (!isLoose(element) || own) draw.push(element);
    else if (host?.kind === "figure" && overlap(grown(boxes(host.draw), 170), look(element))) draw[before] = { ...host, draw: [...host.draw, element] };
    else if (last?.kind === "figure" && (last as { loose?: boolean }).loose) last.draw.push(element);
    else draw.push({ kind: "figure", draw: [element], loose: true } as Lesson["draw"][number]);
  }

  if (lesson.section) {
    begin();
    // A new part gets a column of its own, unless this one has hardly been used.
    if (now!.y > now!.top + PAGE * 0.24) next();
    else if (now!.y > now!.top) now!.y += 24;
    const heading = sized({ kind: "text", x: 0, y: 0, size: 48, text: lesson.section, ink: "main" }, COLUMN, 200, look);
    put([heading], 10);
    const { x, y, w, h } = now!.last!;
    rule(x, y + h + 4, x + w, y + h + 4);
    now!.y += 22;
  }
  for (const element of draw) {
    if (element.kind === "flow") {
      begin();
      const { stroke, side } = element, last = now!.last, room = side && last ? left() + COLUMN - last.x - last.w - 40 : 0;
      const fits = side && room > 170 ? sized(stroke, room, 300, look) : null;
      // A remark that would become too small beside the line goes under it.
      const beside = fits && (!isWriting(fits.stroke) || fits.stroke.size > (stroke as Writing).size * 0.7);
      put([beside ? fits : sized(stroke, COLUMN, PAGE - 60, look)], stroke.kind === "plot" || stroke.kind === "sim" ? 30 : stroke.kind === "text" ? 18 : 24, Boolean(beside));
    } else if (element.kind === "figure") {
      const known = now?.figure, size = boxes(element.draw);
      // An addition to the drawing of an earlier step goes where it was meant, if nothing has been written there since.
      if ((element as { loose?: boolean }).loose && known && overlap(grown(known.from, 60), size)) {
        const items = element.draw.map((stroke) => { const box = look(stroke), to = { x: known.to.x + (box.x - known.from.x) * known.share, y: known.to.y + (box.y - known.from.y) * known.share, w: box.w * known.share, h: box.h * known.share }; return { stroke: move(stroke, box, to), box: to }; });
        const whole = around(items.map(({ box }) => box))!, words = all().filter(({ stroke }) => isWriting(stroke) || stroke.kind === "plot" || stroke.kind === "sim");
        if (!words.some(({ box }) => items.some((item) => covers(item, box)))) { out.push(...items); now!.y = Math.max(now!.y, whole.y + whole.h + 34); now!.low = Math.max(now!.low, now!.y); continue; }
      }
      figure(element.draw);
    } else if (element.kind === "tie") { const stroke = tied(element, all()); if (stroke) add(stroke); }
    else if (isWriting(element) || element.kind === "plot" || element.kind === "sim") { const box = look(element), to = free(box, all()); out.push({ stroke: move(element, box, to), box: to }); }
    else if (there.some(({ stroke, box }) => stroke.mine && overlap(grown(box, 140), look(element)))) add(element);
  }
  // The column before stays in sight, because the new one goes on from it.
  const view = flowed && now ? { x: LEFT + Math.max(0, now.column - 1) * (COLUMN + GUTTER) - 55, y: now.top - 50, w: 1600, h: 900 } : null;
  return { strokes: out.map(({ stroke }) => stroke), page: now, view };
}
