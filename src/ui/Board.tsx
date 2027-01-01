import { useCallback, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState } from "react";
import type { CSSProperties, PointerEvent as ReactPointerEvent, Ref } from "react";
import { HIGH, WIDE, around, erased, fitted, hullOf, inside, overlap, pour, strokeOf, touches } from "../board";
import type { Box, Ink, Lesson, Plot, Point, Sim, Stroke, Writing } from "../board";
import { arrange } from "../boardLayout";
import type { Page } from "../boardLayout";
import { flow, toneOf } from "../fx/flow";
import { places } from "../scene/places";
import { drawnOf, toneOfInk } from "./boardInk";
import type { Drawn } from "./boardInk";
import { due, light } from "../pace";
import { SIMS, isSolid, unitOf } from "../sims";
import type { SimKind } from "../sims";
import { cleaned, isScribble, placed } from "../sketch";
import type { ReadLine } from "../sketch";
import { post } from "../api";
import { grab, hold } from "./simInk";
import LearningMap from "./LearningMap";
import Icon from "./Icon";
import type { IconName } from "./Icon";
import Rim from "./Rim";

export type BoardHandle = {
  /** Draws one step. Resolves when the last line stands. */
  draw: (lesson: Lesson) => Promise<void>;
  /** What comes next is about something new: it gets a row of its own. */
  begin: () => void;
  strokes: () => Stroke[];
  /** What can be seen now, or everything there is, as a picture in base64. */
  picture: (type: "image/png" | "image/jpeg", all?: boolean) => Promise<string>;
  /** Which part of the board can be seen. */
  view: () => string;
  wipe: () => void;
  /** Everything that was ever learned here. */
  map: () => void;
};
/** Something on the board. `born` and `time` are when the pen begins and how long it takes, on the clock of the board. */
type Item = { key: number; stroke: Stroke; look: Drawn; born: number; time: number };
type Tool = "select" | "pen" | "mark" | "eraser" | "bucket" | "text" | "shape";
type Kit = { tool: Tool; ink: Ink; markInk: Ink; pen: number; mark: number; eraser: number; text: number; marking: "pen" | "box"; erasing: "round" | "whole"; shape: "line" | "arrow" | "box" | "circle"; /** Handwriting becomes text by itself. */ reads: boolean };
const TOOLS: Array<[tool: Tool, icon: IconName, name: string]> = [["select", "select", "Select and move"], ["pen", "pen", "Pen"], ["mark", "marker", "Highlighter"], ["eraser", "eraser", "Eraser"], ["bucket", "bucket", "Fill"], ["text", "letters", "Text"], ["shape", "shapes", "Shapes"]];
const COLORS: Array<[ink: Ink, name: string]> = [["white", "White"], ["main", "Main"], ["accent", "Accent"], ["yellow", "Yellow"], ["green", "Green"], ["blue", "Blue"], ["pink", "Pink"], ["red", "Red"]];
const SIZES = { pen: [2, 40], mark: [12, 120], eraser: [10, 160], text: [18, 160] } as const;
const KIT: Kit = { tool: "pen", ink: "yellow", markInk: "yellow", pen: 6, mark: 38, eraser: 40, text: 48, marking: "pen", erasing: "round", shape: "arrow", reads: false };
const SAVED = "nokto.board", TOOLBOX = "nokto.board.tools";
/** Milliseconds that fresh ink needs to cool down, and that a particle needs from NOKTO to the tip of the pen. */
const COOLING = 1300, FLIGHT = 420;
/** Milliseconds that the pen has to rest before a line becomes a clean shape, and before handwriting is read. */
const REST = 480, READ = 1900;
const isSim = (stroke: Stroke): stroke is Sim => stroke.kind === "sim";
const hasDials = (stroke: Stroke): stroke is Sim | (Plot & Required<Pick<Plot, "dials">>) => (stroke.kind === "sim" || stroke.kind === "plot") && Boolean(stroke.dials?.length);
const load = <T,>(key: string, otherwise: T): T => { try { return JSON.parse(localStorage.getItem(key) ?? "") ?? otherwise; } catch { return otherwise; } };
const save = (key: string, value: unknown) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* full: the board still works, it is only not there next time */ } };
const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const isWriting = (stroke: Stroke): stroke is Writing => stroke.kind === "text" || stroke.kind === "code" || stroke.kind === "formula";

/** The mouse pointer for each tool, in its color and size. */
function cursorOf(kit: Kit, zoom: number): string {
  const picture = (size: number, middle: number, inner: string) => `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" fill="none" stroke-linecap="round" stroke-linejoin="round">${inner}</svg>`)}") ${middle} ${middle}, crosshair`;
  // Windows draws pointers up to 128 pixels. Above that the board shows the ring itself.
  const ring = (wide: number, tone: string, sign: string, filled = 0.3) => { const r = Math.min(60, Math.max(1.5, wide / 2)), size = 2 * Math.ceil(Math.max(r + 3, 30)), m = size / 2; return picture(size, m, `<circle cx="${m}" cy="${m}" r="${r}" fill="${tone}" fill-opacity="${filled}" stroke="#000" stroke-opacity=".6" stroke-width="3"/><circle cx="${m}" cy="${m}" r="${r}" stroke="${tone}" stroke-width="1.5"/><g transform="translate(${m + Math.min(r * 0.7, m - 24)} ${m - Math.min(r * 0.7, m - 24) - 22})" stroke="#000" stroke-width="4.5">${sign}</g><g transform="translate(${m + Math.min(r * 0.7, m - 24)} ${m - Math.min(r * 0.7, m - 24) - 22})" stroke="#fff" stroke-width="1.7">${sign}</g>`); };
  switch (kit.tool) {
    case "pen": return ring(kit.pen * zoom, toneOfInk(kit.ink), '<path d="M2 20l1.5-6L15 2.500l4.500 4.500L8 18.500z"/>', 1);
    case "mark": return kit.marking === "box" ? "crosshair" : ring(kit.mark * zoom, toneOfInk(kit.markInk), '<path d="M3 20h8M5 15l9-11 5 4-9 11H6z"/>');
    case "eraser": return ring(kit.eraser * zoom, "#ffffff", '<path d="M3 14l9-10 8 7-7 8H7z"/>', 0.12);
    case "bucket": return picture(44, 10, `<g transform="translate(6 2)" stroke="#000" stroke-width="5"><path d="M12 4l11 11-9 9L3 13zM12 4L9 1"/></g><g transform="translate(6 2)" stroke="#fff" stroke-width="1.800"><path d="M12 4l11 11-9 9L3 13zM12 4L9 1" fill="#0b0f14"/><path d="M5 14h17l-8 9z" fill="${toneOfInk(kit.ink)}" stroke="none"/></g><circle cx="10" cy="10" r="3" fill="${toneOfInk(kit.ink)}" stroke="#000"/>`);
    case "text": return "text";
    case "shape": return "crosshair";
    default: return "default";
  }
}

/**
 * NOKTO's board: a page without an end. He draws on it with light while he talks, and the view follows his hand until you
 * move it yourself. You can draw, write, mark and erase on it too.
 */
export default function Board({ ref, busy, sources, onSave, onTeach, onDuel, onPractice, onDo, onClose }: { onDuel: (topic: string) => void; onPractice: (skill: string) => void; onDo: (wish: string) => void; ref: Ref<BoardHandle>; busy: boolean; sources: Array<{ title: string; url: string }>; onSave: () => void; onTeach: (wish: string) => void; onClose: () => void }) {
  const page = useRef<HTMLDivElement>(null), base = useRef<HTMLCanvasElement>(null), live = useRef<HTMLCanvasElement>(null), paper = useRef<HTMLTextAreaElement>(null);
  const [kit, setKit] = useState<Kit>(() => ({ ...KIT, ...load(TOOLBOX, {}) }));
  const change = (part: Partial<Kit>) => setKit((now) => { const next = { ...now, ...part }; save(TOOLBOX, next); return next; });
  const [follow, setFollow] = useState(true), [zoom, setZoom] = useState(1), [chosen, setChosen] = useState<number | null>(null), [typing, setTyping] = useState<{ at: Point; item: Item | null; text: string } | null>(null);
  const [steps, setSteps] = useState({ back: 0, on: 0 }), [note, setNote] = useState(""), [mapped, setMapped] = useState(false);
  const dialNodes = useRef(new Map<number, HTMLElement>()).current, rest = useRef(0), toRead = useRef(0);
  /** All that changes many times a second and that React need not hear about. */
  const now = useRef({
    page: null as Page | null, supply: 0,
    items: [] as Item[], /** Still glowing. */ warm: [] as Item[], past: [] as Item[][], future: [] as Item[][], count: 1, clock: 0, last: 0, dirty: true,
    view: { x: WIDE / 2, y: HIGH / 2, z: 0 }, aim: null as { x: number; y: number; z: number } | null, size: { w: 1, h: 1, dpr: 1 },
    wait: [] as Array<{ at: number; go: () => void }>, mine: null as { points: Point[]; stroke: Stroke | null; box: Box | null } | null, pointer: null as Point | null, space: false,
  }).current;
  const kitRef = useRef(kit), followRef = useRef(follow), chosenRef = useRef(chosen);
  kitRef.current = kit; followRef.current = follow; chosenRef.current = chosen;

  // ---- between the page and the screen
  const toPage = ([x, y]: Point): Point => [(x - now.size.w / 2) / now.view.z + now.view.x, (y - now.size.h / 2) / now.view.z + now.view.y];
  const toScreen = ([x, y]: Point): Point => [(x - now.view.x) * now.view.z + now.size.w / 2, (y - now.view.y) * now.view.z + now.size.h / 2];
  const normal = () => Math.min(now.size.w / WIDE, now.size.h / HIGH);
  const seen = (): Box => { const [x, y] = toPage([0, 0]); return { x, y, w: now.size.w / now.view.z, h: now.size.h / now.view.z }; };
  const go = (view: { x: number; y: number; z: number }) => { now.view = view; now.dirty = true; setZoom(view.z / (normal() || 1)); };
  /** The user takes the view into his own hands. */
  const steer = (view: { x: number; y: number; z: number }) => { now.aim = null; if (followRef.current) setFollow(false); go(view); };
  const fit = (box: Box | null) => {
    const least = normal();
    if (!box) return { x: WIDE / 2, y: HIGH / 2, z: least };
    const z = Math.min(least, (now.size.w * 0.9) / box.w, (now.size.h * 0.86) / box.h);
    // In normal size the page is laid out like a sheet of paper: what is written begins at the top left.
    return z < least ? { x: box.x + box.w / 2, y: box.y + box.h / 2, z } : { x: box.x - 0.05 * WIDE + now.size.w / z / 2, y: box.y - 0.05 * HIGH + now.size.h / z / 2, z };
  };

  // ---- what is on it
  const make = (stroke: Stroke, born = -1e9, time = 0): Item => ({ key: now.count++, stroke, look: drawnOf(stroke), born, time });
  const keep = useRef(0);
  const set = useCallback((items: Item[]) => {
    now.items = items; now.dirty = true;
    window.clearTimeout(keep.current);
    keep.current = window.setTimeout(() => save(SAVED, now.items.map(({ stroke }) => stroke)), 700);
    setSteps({ back: now.past.length, on: now.future.length });
  }, [now]);
  const remember = () => { now.past = [...now.past.slice(-60), now.items]; now.future = []; };
  const undo = () => { const before = now.past.pop(); if (!before) return; now.future.push(now.items); setChosen(null); set(before); };
  const redo = () => { const after = now.future.pop(); if (!after) return; now.past.push(now.items); setChosen(null); set(after); };
  /** What is taken off the board goes back into NOKTO as dust. */
  const dust = (items: Item[]) => {
    const { left, top } = page.current!.getBoundingClientRect(), view = seen();
    for (const { look, stroke } of items) {
      if (!overlap(look.box, view)) continue;
      const tone = toneOf(toneOfInk(stroke.ink)), many = Math.min(260, 40 + look.time / 8);
      for (let dot = 0; dot < many; dot += 1) { const spot = isWriting(stroke) ? [look.box.x + Math.random() * look.box.w, look.box.y + Math.random() * look.box.h] as Point : look.tip(dot / many), [x, y] = toScreen(spot); if (x > 0 && y > 0 && x < now.size.w && y < now.size.h) flow.point({ x: x + left, y: y + top }, "nokto", Math.random() * 0.25, 0.6 + Math.random() * 0.3, tone, 1.4 + Math.random() * 1.6); }
    }
  };
  const remove = (gone: Item[]) => { if (!gone.length) return; if (gone.length === now.items.length) now.page = null; remember(); dust(gone); set(now.items.filter((item) => !gone.includes(item))); setChosen(null); };
  const put = (stroke: Stroke | null) => { if (!stroke) return null; const item = make({ ...stroke, mine: true, id: `u${now.count}` }); remember(); set([...now.items, item]); return item; };
  const replace = (old: Item, stroke: Stroke) => { const item = { ...make(stroke), key: old.key }; set(now.items.map((one) => (one.key === old.key ? item : one))); return item; };

  useImperativeHandle(ref, () => ({
    begin: () => { now.page = null; },
    draw: async (lesson) => {
      const gone = now.items.filter(({ stroke }) => lesson.clear || (stroke.id && lesson.erase.includes(stroke.id)));
      if (gone.length) { remember(); dust(gone); set(now.items.filter((item) => !gone.includes(item))); await pause(450); }
      if (lesson.clear) now.page = null;
      const { strokes, page: next, view } = arrange(lesson, now.page, now.items.map(({ stroke, look }) => ({ stroke, box: look.box })), (stroke) => drawnOf(stroke).box);
      now.page = next;
      if (!strokes.length) return;
      remember();
      let wait = 0;
      const fresh = strokes.map((stroke) => {
        const item = make({ ...stroke, id: stroke.id ?? `c${now.count}` });
        item.born = wait; item.time = item.look.time;
        wait += item.time + 90;
        return item;
      });
      // Nobody wants to wait long for a drawing that has much in it.
      const squeeze = Math.min(1, 8500 / wait), start = now.clock + FLIGHT;
      for (const item of fresh) { item.born = start + item.born * squeeze; item.time *= squeeze; }
      set([...now.items, ...fresh]);
      const whole = around(fresh.map(({ look }) => look.box))!, sight = seen();
      const hidden = whole.x < sight.x || whole.y < sight.y || whole.x + whole.w > sight.x + sight.w || whole.y + whole.h > sight.y + sight.h || now.view.z < normal() * 0.6;
      if (followRef.current && hidden) now.aim = view ? { x: view.x + view.w / 2, y: view.y + view.h / 2, z: normal() } : fit(whole);
      const end = start + wait * squeeze;
      // The clock of the board stands still while the window is hidden. The lesson goes on all the same.
      await Promise.race([new Promise<void>((resolve) => now.wait.push({ at: end, go: resolve })), pause(wait * squeeze * 1.4 + 3000)]);
    },
    strokes: () => now.items.map(({ stroke }) => stroke),
    view: () => { const { x, y, w, h } = seen(); return `x ${Math.round(x)} to ${Math.round(x + w)}, y ${Math.round(y)} to ${Math.round(y + h)}`; },
    wipe: () => remove(now.items),
    map: () => setMapped(true),
    picture: async (type, all = false) => {
      await document.fonts.load('40px "Caveat Variable"');
      const box = (all && around(now.items.map(({ look }) => look.box))) || seen(), room = all ? 60 : 0, wide = box.w + room * 2, high = box.h + room * 2, scale = Math.min(all ? 2 : 1600 / wide, 4000 / wide, 4000 / high);
      const canvas = document.createElement("canvas"), pen = canvas.getContext("2d")!;
      canvas.width = Math.round(wide * scale); canvas.height = Math.round(high * scale);
      pen.fillStyle = getComputedStyle(document.documentElement).getPropertyValue("--back") || "#05090d";
      pen.fillRect(0, 0, canvas.width, canvas.height);
      pen.setTransform(scale, 0, 0, scale, (room - box.x) * scale, (room - box.y) * scale);
      for (const { look } of layered(now.items)) look.draw(pen, 1, 0);
      return canvas.toDataURL(type, 0.85).split(",")[1];
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), []);

  // ---- the clock: draws what is new, moves the view, and lets the ink flow out of NOKTO
  useLayoutEffect(() => {
    const field = page.current!, under = base.current!.getContext("2d")!, over = live.current!.getContext("2d")!;
    const measure = () => {
      const { width: w, height: h } = field.getBoundingClientRect(), dpr = Math.min(2, window.devicePixelRatio);
      if (!w) return;
      const relative = now.view.z / (normal() || 1);
      now.size = { w, h, dpr };
      for (const canvas of [base.current!, live.current!]) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); }
      if (now.view.z) now.view = { ...now.view, z: relative * normal() };
      now.dirty = true;
    };
    measure();
    now.items = load<unknown[]>(SAVED, []).map(strokeOf).filter((stroke): stroke is Stroke => stroke !== null).map((stroke) => make(stroke));
    go(fit(around(now.items.map(({ look }) => look.box))));
    void document.fonts.load('40px "Caveat Variable"').then(() => { now.items = now.items.map((item) => (isWriting(item.stroke) ? { ...item, look: drawnOf(item.stroke) } : item)); now.dirty = true; });
    const watch = new ResizeObserver(measure);
    watch.observe(field);
    let loop = 0, colors = "";
    const step = (time: number) => {
      loop = requestAnimationFrame(step);
      if (!due(time)) return;
      // A pause of the whole program must not swallow a part of the drawing.
      const dt = Math.min(50, now.last ? time - now.last : 16);
      now.last = time; now.clock += dt;
      const { size: { w, h, dpr }, clock } = now;
      if (now.aim) {
        const ease = 1 - Math.exp(-dt / 230), { x, y, z } = now.view, { aim } = now;
        const next = { x: x + (aim.x - x) * ease, y: y + (aim.y - y) * ease, z: z + (aim.z - z) * ease };
        const there = Math.hypot(aim.x - next.x, aim.y - next.y) * z < 0.4 && Math.abs(aim.z / next.z - 1) < 0.002;
        go(there ? aim : next);
        if (there) now.aim = null;
      }
      const { view } = now, sight = seen(), place = (pen: CanvasRenderingContext2D) => pen.setTransform(view.z * dpr, 0, 0, view.z * dpr, (w / 2 - view.x * view.z) * dpr, (h / 2 - view.y * view.z) * dpr);
      const fresh = now.items.filter(({ born, time: length }) => clock < born + length + COOLING), marking = fresh.some(({ stroke }) => stroke.kind === "highlight") || now.mine?.stroke?.kind === "highlight";
      const theme = document.documentElement.style.getPropertyValue("--ink") + document.documentElement.style.getPropertyValue("--a");
      if (colors !== theme) { if (colors) now.items = now.items.map((item) => ({ ...item, look: drawnOf(item.stroke) })); colors = theme; now.dirty = true; }
      // Ink that has cooled down moves over to the lower layer.
      if (now.warm.some((item) => !fresh.includes(item))) now.dirty = true;
      now.warm = fresh;
      if (now.dirty || marking) {
        now.dirty = false;
        under.setTransform(dpr, 0, 0, dpr, 0, 0);
        under.clearRect(0, 0, w, h);
        // The dots of the page show how it moves.
        let gap = 50; while (gap * view.z < 26) gap *= 2; while (gap * view.z > 56) gap /= 2;
        under.fillStyle = toneOfInk("main"); under.globalAlpha = 0.5;
        const from = toScreen([Math.ceil(sight.x / gap) * gap, Math.ceil(sight.y / gap) * gap]);
        for (let x = from[0]; x < w; x += gap * view.z) for (let y = from[1]; y < h; y += gap * view.z) under.fillRect(x - 0.75, y - 0.75, 1.5, 1.5);
        under.globalAlpha = 1;
        place(under);
        for (const item of layered(now.items)) {
          const highlight = item.stroke.kind === "highlight";
          if (isSim(item.stroke) || !overlap(item.look.box, grown(sight, 90)) || (!highlight && fresh.includes(item))) continue;
          const share = Math.min(1, (clock - item.born) / (item.time || 1));
          if (share > 0) item.look.draw(under, share, 0);
        }
        if (now.mine?.stroke?.kind === "highlight") { under.globalCompositeOperation = "destination-over"; drawnOf(now.mine.stroke).draw(under, 1, 0); under.globalCompositeOperation = "source-over"; }
      }
      over.setTransform(dpr, 0, 0, dpr, 0, 0);
      over.clearRect(0, 0, w, h);
      place(over);
      const { left, top } = field.getBoundingClientRect(), hand = (at: number): { point: Point; item: Item } | null => { const item = now.items.find(({ born, time: length }) => at >= born && at < born + length); return item ? { item, point: item.look.tip((at - item.born) / item.time) } : null; };
      for (const { stroke, look, born, time: length } of fresh) {
        if (clock < born || stroke.kind === "highlight" || isSim(stroke)) continue;
        look.draw(over, Math.min(1, (clock - born) / (length || 1)), Math.max(0, 1 - Math.max(0, clock - born - length) / COOLING) * 0.9);
      }
      // What moves is drawn anew each time, and its dials stay below it.
      for (const { stroke, look, born, time: length } of now.items) if (isSim(stroke) && clock > born && overlap(look.box, sight)) look.draw(over, Math.min(1, (clock - born) / (length || 1)), 0, clock / 1000);
      for (const [key, node] of dialNodes) {
        const item = now.items.find((one) => one.key === key);
        if (!item || !hasDials(item.stroke)) continue;
        const { x, y, h: high } = item.stroke, [sx, sy] = toScreen([x, y + high + (isSim(item.stroke) ? 0 : 30)]);
        node.style.transform = `translate(${sx.toFixed(1)}px, ${sy.toFixed(1)}px) scale(${view.z.toFixed(4)})`; node.style.opacity = clock > item.born + item.time * 0.7 ? "1" : "0";
      }
      const inside = ([x, y]: Point) => x > 2 && y > 2 && x < w - 2 && y < h - 2;
      const pen = hand(clock), soon = hand(clock + FLIGHT);
      if (soon) {
        const [x, y] = toScreen(soon.point), tone = toneOf(toneOfInk(soon.item.stroke.ink));
        // They rise out of the board around the pen now and arrive just when it is there.
        if (inside([x, y])) for (let dot = 0; dot < 3; dot += 1) { const turn = Math.random() * 6.283, far = 50 + Math.random() * 110; flow.point({ x: left + Math.min(w, Math.max(0, x + Math.cos(turn) * far)), y: top + Math.min(h, Math.max(0, y + Math.sin(turn) * far)) }, { x: x + left + (Math.random() - 0.5) * 7, y: y + top + (Math.random() - 0.5) * 7 }, 0, FLIGHT / 1000 + Math.random() * 0.05, tone, 1.1 + Math.random() * 1.3); }
      }
      // He keeps the board supplied: a thin stream into its edge, a little stronger while something is written.
      now.supply += dt;
      if (now.supply > (soon ? 42 : 120) && (soon || !light.get())) {
        now.supply = 0;
        const { nokto: { x: from } } = places, [r, g, b] = toneOf(toneOfInk("main")), side = from < left ? left : from > left + w ? left + w : null;
        flow.point("nokto", side === null ? { x: left + Math.random() * w, y: top } : { x: side, y: top + h * (0.12 + Math.random() * 0.76) }, 0, 1.7 + Math.random() * 0.9, [r * 0.8, g * 0.8, b * 0.8], 1.3 + Math.random() * 1.3);
      }
      if (pen) {
        const [x, y] = toScreen(pen.point), tone = toneOfInk(pen.item.stroke.ink);
        over.setTransform(dpr, 0, 0, dpr, 0, 0);
        over.globalCompositeOperation = "lighter";
        for (const [r, alpha, color] of [[34, 0.35, tone], [11, 0.8, tone], [4.5, 1, "#ffffff"]] as const) { const light = over.createRadialGradient(x, y, 0, x, y, r); light.addColorStop(0, color); light.addColorStop(1, "transparent"); over.globalAlpha = alpha; over.fillStyle = light; over.fillRect(x - r, y - r, r * 2, r * 2); }
        over.globalAlpha = 1; over.globalCompositeOperation = "source-over";
        if (inside([x, y])) if (Math.random() < 0.6) { const turn = Math.random() * 6.283, far = 14 + Math.random() * 36; flow.point({ x: x + left, y: y + top }, { x: x + left + Math.cos(turn) * far, y: y + top + Math.sin(turn) * far + 16 }, 0, 0.35 + Math.random() * 0.3, toneOf(tone), 1 + Math.random() * 1.5); }
      }
      // ---- what the user is doing
      place(over);
      const { mine } = now, { tool, erasing, eraser } = kitRef.current;
      if (mine?.stroke && mine.stroke.kind !== "highlight") drawnOf(mine.stroke).draw(over, 1, 0);
      over.setTransform(dpr, 0, 0, dpr, 0, 0);
      const selected = now.items.find(({ key }) => key === chosenRef.current);
      if (selected) {
        const { x, y, w: wide, h: high } = selected.look.box, [sx, sy] = toScreen([x, y]), room = 8;
        Object.assign(over, { strokeStyle: toneOfInk("accent"), fillStyle: toneOfInk("accent"), lineWidth: 1.5 });
        over.setLineDash([5, 5]); over.strokeRect(sx - room, sy - room, wide * view.z + room * 2, high * view.z + room * 2); over.setLineDash([]);
        over.beginPath(); over.arc(sx + wide * view.z + room, sy + high * view.z + room, 6, 0, 7); over.fill();
      }
      if (tool === "eraser" && now.pointer && erasing === "round" && eraser * view.z > 120) { over.beginPath(); over.arc(...now.pointer, (eraser * view.z) / 2, 0, 7); over.strokeStyle = "#fff"; over.lineWidth = 1.5; over.stroke(); }
      for (const done of now.wait.filter(({ at }) => clock >= at)) { now.wait.splice(now.wait.indexOf(done), 1); done.go(); }
    };
    loop = requestAnimationFrame(step);
    return () => { cancelAnimationFrame(loop); watch.disconnect(); for (const { go: end } of now.wait.splice(0)) end(); save(SAVED, now.items.map(({ stroke }) => stroke)); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ---- the hands of the user
  const local = (event: { clientX: number; clientY: number }): Point => { const { left, top } = page.current!.getBoundingClientRect(); return [event.clientX - left, event.clientY - top]; };
  /** The topmost thing at a place. */
  const under = (point: Point) => [...now.items].reverse().sort((a, b) => Number(a.stroke.kind === "highlight") - Number(b.stroke.kind === "highlight")).find(({ stroke, look }) => touches(stroke, point, 8 / now.view.z, look.box));
  const drag = useRef<((point: Point, event: PointerEvent) => void) | null>(null), drop = useRef<(() => void) | null>(null);
  const open = (at: Point, item: Item | null) => { setChosen(null); setTyping({ at, item, text: item ? (item.stroke as Writing).text : "" }); };
  const finish = () => {
    if (!typing) return;
    const text = paper.current?.value ?? "", { item, at } = typing;
    setTyping(null);
    if (item) { if (text.trim()) { if (text !== typing.text) { remember(); const next = strokeOf({ ...item.stroke, text }); if (next) replace(item, next); } } else remove([item]); now.dirty = true; return; }
    put(strokeOf({ kind: "text", x: at[0], y: at[1] + kit.text * 0.35, size: kit.text, text, ink: kit.ink }));
  };
  const down = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    const from = local(event), start = toPage(from), { view } = now;
    if (typing) { finish(); if (event.button === 0) return; }
    event.currentTarget.setPointerCapture(event.pointerId);
    drop.current = null;
    // The right button, the wheel, or the space bar moves the page.
    if (event.button === 2 || event.button === 1 || now.space) { const { x, y, z } = view; page.current!.dataset.pan = ""; drag.current = (_point, move) => { const to = local(move); steer({ x: x - (to[0] - from[0]) / z, y: y - (to[1] - from[1]) / z, z }); }; drop.current = () => { delete page.current?.dataset.pan; }; return; }
    if (event.button !== 0) return;
    setNote("");
    window.clearTimeout(toRead.current);
    // A hand on something that moves or turns plays with it, whatever tool it holds. Its title moves it.
    const toy = kit.tool === "eraser" ? undefined : [...now.items].reverse().find(({ stroke }) => isSim(stroke) && (isSolid(stroke.of) || ["pendulum", "spring", "throw"].includes(stroke.of)) && start[0] > stroke.x && start[0] < stroke.x + stroke.w && start[1] > stroke.y + 44 && start[1] < stroke.y + stroke.h);
    if (toy) {
      const before = toy.stroke as Sim, spot = ([x, y]: Point): Point => [x - before.x, y - before.y];
      remember(); hold(before.id, true);
      const play = (to: Point) => { const item = now.items.find(({ key }) => key === toy.key); if (item) replace(item, { ...item.stroke, ...grab(item.stroke as Sim, spot(to), spot(start), before) } as Stroke); };
      if (!isSolid(before.of)) play(start);
      drag.current = play;
      drop.current = () => hold(before.id, false);
      return;
    }
    if (kit.tool === "select") {
      const old = now.items.find(({ key }) => key === chosen);
      if (old) {
        const { x, y, w, h } = old.look.box, [cx, cy] = toScreen([x + w, y + h]);
        if (Math.hypot(from[0] - cx - 8, from[1] - cy - 8) < 16) {
          remember();
          // Writing keeps its proportions.
          drag.current = (to) => { let sx = Math.max(0.08, (to[0] - x) / w), sy = Math.max(0.08, (to[1] - y) / h); if (isWriting(old.stroke)) sx = sy = Math.max(sx, sy); replace(old, fitted(old.stroke, old.look.box, { x, y, w: w * sx, h: h * sy })); };
          return;
        }
      }
      const item = under(start) ?? null;
      setChosen(item?.key ?? null);
      if (!item) return;
      let moved = false;
      const { box } = item.look;
      drag.current = (to) => { const dx = to[0] - start[0], dy = to[1] - start[1]; if (!moved && Math.hypot(dx, dy) * now.view.z < 4) return; if (!moved) { moved = true; remember(); } replace(item, fitted(item.stroke, box, { ...box, x: box.x + dx, y: box.y + dy })); };
      return;
    }
    if (kit.tool === "text") { event.preventDefault(); const item = under(start); open(start, item && isWriting(item.stroke) ? item : null); return; }
    if (kit.tool === "bucket") {
      const shape = [...now.items].reverse().filter(({ stroke }) => { const hull = hullOf(stroke); return hull && inside(start, hull); }).sort((a, b) => a.look.box.w * a.look.box.h - b.look.box.w * b.look.box.h)[0];
      const area = pourAt(start);
      // Lines may divide a shape. Then only the part that was clicked is filled.
      if (shape && (!area || Math.abs(sizeOf(area) / sizeOf(hullOf(shape.stroke)!)) > 0.72)) { remember(); replace(shape, { ...shape.stroke, paint: kit.ink }); }
      else if (area) { const item = put({ kind: "path", points: area, closed: true, ink: kit.ink, paint: kit.ink, width: 0 }); if (item) set([item, ...now.items.filter((one) => one !== item)]); }
      else setNote("That area is open. Close its line first, or zoom out until all of it can be seen.");
      return;
    }
    if (kit.tool === "eraser") {
      let begun = false, last = start;
      const rub = (to: Point) => {
        const reach = kit.erasing === "round" ? kit.eraser / 2 : 7 / now.view.z, count = Math.max(1, Math.ceil(Math.hypot(to[0] - last[0], to[1] - last[1]) / Math.max(4, reach * 0.6)));
        let items = now.items;
        const gone: Item[] = [];
        for (let part = 1; part <= count; part += 1) {
          const point: Point = [last[0] + ((to[0] - last[0]) * part) / count, last[1] + ((to[1] - last[1]) * part) / count];
          items = items.flatMap((item) => {
            if (kit.erasing === "whole") { if (!touches(item.stroke, point, reach, item.look.box)) return [item]; gone.push(item); return []; }
            const left = erased(item.stroke, point, reach, item.look.box);
            if (left === item.stroke) return [item];
            if (!left) { gone.push(item); return []; }
            return [{ ...make(left), key: item.key }];
          });
        }
        last = to;
        if (items.length === now.items.length && items.every((item, index) => item === now.items[index])) return;
        if (!begun) { begun = true; remember(); }
        dust(gone);
        set(items);
      };
      rub(start);
      drag.current = rub;
      return;
    }
    const ink = kit.tool === "mark" ? kit.markInk : kit.ink, points: Point[] = [start];
    now.mine = { points, stroke: null, box: null };
    drag.current = (to, move) => {
      if (!now.mine) return;
      const [x, y] = start, square = move.shiftKey, w = to[0] - x, h = to[1] - y;
      if (kit.tool === "pen" || (kit.tool === "mark" && kit.marking === "pen")) {
        // With Shift the line is straight.
        if (square) points.splice(1, points.length, to); else { const last = points[points.length - 1]; if (Math.hypot(to[0] - last[0], to[1] - last[1]) * now.view.z > 2.5) points.push(to); }
        window.clearTimeout(rest.current);
        // Held still at the end, the line becomes what it was meant to be.
        if (kit.tool === "pen" && !square) rest.current = window.setTimeout(() => { const shape = now.mine && cleaned(points, { ink, width: kit.pen }); if (!shape || !now.mine) return; now.mine.stroke = shape; drag.current = null; dust([make({ kind: "path", points: [...points], closed: false, ink })]); }, REST);
        now.mine.stroke = points.length < 2 ? null : kit.tool === "pen" ? { kind: "path", points: [...points], closed: false, ink, width: kit.pen, mine: true } : { kind: "highlight", points: [...points], width: kit.mark, ink, mine: true };
        return;
      }
      if (Math.hypot(w, h) * now.view.z < 5) { now.mine.stroke = null; return; }
      const wide = square ? Math.sign(w || 1) * Math.max(Math.abs(w), Math.abs(h)) : w, high = square ? Math.sign(h || 1) * Math.max(Math.abs(w), Math.abs(h)) : h, box = { x: Math.min(x, x + wide), y: Math.min(y, y + high), w: Math.max(4, Math.abs(wide)), h: Math.max(4, Math.abs(high)) };
      if (kit.tool === "mark") now.mine.stroke = { kind: "highlight", ...box, ink, mine: true };
      else if (kit.shape === "box") now.mine.stroke = { kind: "box", ...box, fill: false, width: kit.pen, ink, mine: true };
      else if (kit.shape === "circle") now.mine.stroke = { kind: "circle", x: box.x + box.w / 2, y: box.y + box.h / 2, rx: box.w / 2, ry: box.h / 2, fill: false, width: kit.pen, ink, mine: true };
      else { const turn = square ? Math.round(Math.atan2(h, w) / (Math.PI / 12)) * (Math.PI / 12) : Math.atan2(h, w), far = Math.hypot(w, h); now.mine.stroke = { kind: kit.shape, x1: x, y1: y, x2: x + Math.cos(turn) * far, y2: y + Math.sin(turn) * far, width: kit.pen, ink, mine: true }; }
    };
    drop.current = () => {
      // A single touch of the pen is a dot.
      const stroke = now.mine?.stroke ?? (kit.tool === "pen" ? { kind: "path" as const, points: [start, [start[0] + 0.8, start[1] + 0.8] as Point], closed: false, ink, width: kit.pen } : null);
      window.clearTimeout(rest.current);
      now.mine = null; now.dirty = true;
      put(stroke);
      if (kit.reads && kit.tool === "pen") toRead.current = window.setTimeout(() => void readRef.current(true), READ);
    };
  };
  /** A free place in what can be seen, or right of everything. */
  const room = (w: number, h: number): Point => {
    const sight = seen(), boxes = now.items.filter(({ stroke }) => stroke.kind !== "highlight").map(({ look }) => look.box);
    for (let y = sight.y + 30; y + h < sight.y + sight.h + 20; y += 40) for (let x = sight.x + 40; x + w < sight.x + sight.w; x += 40) if (!boxes.some((box) => overlap(box, { x, y, w, h }))) return [x, y];
    const all = around(boxes), x = all ? all.x + all.w + 60 : sight.x + 40, y = all?.y ?? sight.y + 40;
    now.aim = { x: x + w / 2, y: y + h / 2, z: normal() }; setFollow(false);
    return [x, y];
  };
  /** Turns what was written by hand into clean text and formulas, in the same place. */
  const read = async (quietly = false) => {
    const ink = now.items.filter(({ stroke, look }) => isScribble(stroke) && overlap(look.box, seen()));
    if (!ink.length) { if (!quietly) setNote("Write something with the pen first."); return; }
    const area = grown(around(ink.map(({ look }) => look.box))!, 24), scale = Math.min(2, 1400 / area.w, 1400 / area.h), sheet = Object.assign(document.createElement("canvas"), { width: Math.round(area.w * scale), height: Math.round(area.h * scale) }), pen = sheet.getContext("2d")!;
    pen.fillStyle = "#fff"; pen.fillRect(0, 0, sheet.width, sheet.height); pen.setTransform(scale, 0, 0, scale, -area.x * scale, -area.y * scale);
    for (const { stroke } of ink) drawnOf({ ...stroke, ink: "#000000" }).draw(pen, 1, 0);
    setNote("Reading");
    try {
      const { lines } = await post<{ lines: ReadLine[] }>("board/read", { picture: sheet.toDataURL("image/jpeg", 0.88).split(",")[1] });
      setNote(lines.length || quietly ? "" : "I could not read that. Write a little larger, or leave more room between the lines.");
      if (!lines.length) return;
      const words = placed(lines, area, { ink: ink[0].stroke.ink }), spots = lines.every(({ box }) => box) ? lines.map(({ box }) => ({ x: area.x + (box![1] / 1000) * area.w, y: area.y + (box![0] / 1000) * area.h, w: ((box![3] - box![1]) / 1000) * area.w, h: ((box![2] - box![0]) / 1000) * area.h })) : [area];
      // A drawing beside the words stays. What was wiped meanwhile does not come back.
      const gone = ink.filter((item) => now.items.includes(item) && spots.some((spot) => { const { x, y, w, h } = item.look.box, wide = grown(spot, 14); return x + w / 2 > wide.x && x + w / 2 < wide.x + wide.w && y + h / 2 > wide.y && y + h / 2 < wide.y + wide.h; }));
      if (!gone.length) return;
      remember(); dust(gone);
      set([...now.items.filter((item) => !gone.includes(item)), ...words.map((word) => ({ ...make({ ...word, id: `u${now.count}` }), born: now.clock + 150, time: 500 }))]);
    } catch (error) { setNote((error as Error).message); }
  };
  const readRef = useRef(read);
  readRef.current = read;
  /** The outline of the area around a point that is enclosed by lines, in the part of the page that can be seen. */
  const pourAt = (point: Point): Point[] | null => {
    const scale = Math.min(1, 900 / now.size.w), wide = Math.round(now.size.w * scale), high = Math.round(now.size.h * scale), zoomed = now.view.z * scale, sheet = Object.assign(document.createElement("canvas"), { width: wide, height: high }), pen = sheet.getContext("2d", { willReadFrequently: true })!;
    pen.setTransform(zoomed, 0, 0, zoomed, wide / 2 - now.view.x * zoomed, high / 2 - now.view.y * zoomed);
    for (const { stroke } of now.items) if (stroke.kind !== "highlight" && !isWriting(stroke) && !(stroke.kind === "path" && stroke.width === 0)) drawnOf(stroke.kind === "plot" ? stroke : { ...stroke, paint: undefined, fill: false, ...(hullOf(stroke) ? { closed: true } : {}) } as Stroke).draw(pen, 1, 0);
    const { data } = pen.getImageData(0, 0, wide, high), wall = new Uint8Array(wide * high), [x, y] = toScreen(point);
    for (let at = 0; at < wall.length; at += 1) wall[at] = Number(data[at * 4 + 3] > 90);
    const edge = pour(wall, wide, high, Math.round(x * scale), Math.round(y * scale));
    // It ends under the line that surrounds it, so that no gap is left.
    return edge && edge.filter((_, index) => index % Math.max(1, Math.floor(edge.length / 500)) === 0).map(([px, py]) => toPage([(px + 0.5) / scale, (py + 0.5) / scale]));
  };
  useEffect(() => {
    const field = page.current!;
    const wheel = (event: WheelEvent) => {
      event.preventDefault();
      const { view } = now;
      if (event.shiftKey) { steer({ ...view, x: view.x + (event.deltaY || event.deltaX) / view.z }); return; }
      const at = local(event), fixed = toPage(at), z = Math.max(normal() * 0.06, Math.min(normal() * 8, view.z * Math.exp(event.deltaY * -0.0013)));
      steer({ x: fixed[0] - (at[0] - now.size.w / 2) / z, y: fixed[1] - (at[1] - now.size.h / 2) / z, z });
    };
    const key = (event: KeyboardEvent) => {
      if ((event.target as HTMLElement).closest("input, textarea, select")) return;
      const letter = event.key.toLowerCase(), item = now.items.find(({ key: id }) => id === chosenRef.current);
      if (event.key === " ") { now.space = event.type === "keydown"; event.preventDefault(); return; }
      if (event.type !== "keydown") return;
      if ((event.ctrlKey || event.metaKey) && letter === "z") { event.preventDefault(); if (event.shiftKey) redo(); else undo(); }
      else if ((event.ctrlKey || event.metaKey) && letter === "y") { event.preventDefault(); redo(); }
      else if (item && (event.key === "Delete" || event.key === "Backspace")) { event.preventDefault(); remove([item]); }
      else if (item && event.key === "Escape") { event.stopPropagation(); setChosen(null); }
    };
    field.addEventListener("wheel", wheel, { passive: false });
    // Before the dashboard hears it: Escape gives up the selection first, and closes the board only then.
    window.addEventListener("keydown", key, true); window.addEventListener("keyup", key, true);
    return () => { field.removeEventListener("wheel", wheel); window.removeEventListener("keydown", key, true); window.removeEventListener("keyup", key, true); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ---- colors and sizes: for the next thing, and for the one that is selected
  const picked = now.items.find(({ key }) => key === chosen), inkKey = kit.tool === "mark" ? "markInk" as const : "ink" as const, ink = picked ? picked.stroke.ink : kit[inkKey];
  const recolor = (next: Ink) => { if (picked) { remember(); replace(picked, { ...picked.stroke, ink: next, ...(picked.stroke.paint ? { paint: next } : {}) }); } if (kit.tool !== "select") change({ [inkKey]: next }); };
  const sizeKey = kit.tool === "mark" ? "mark" as const : kit.tool === "eraser" ? "eraser" as const : kit.tool === "text" ? "text" as const : "pen" as const;
  const choice = (label: string, options: Array<[id: string, name: string]>, value: string, pick: (id: string) => void) => <div className="looks" role="radiogroup" aria-label={label}>{options.map(([id, name]) => <button key={id} role="radio" aria-checked={value === id} onClick={() => pick(id)}>{name}</button>)}</div>;
  const [tx, ty] = typing ? toScreen(typing.item ? [typing.item.look.box.x, typing.item.look.box.y] : typing.at) : [0, 0], typed = typing?.item?.stroke as Writing | undefined, letter = (typed?.size ?? kit.text) * now.view.z;
  return (
    <section className="board pop" aria-label="Board">
      <Rim dense={1.2} />
      <div ref={page} className="page" style={{ cursor: cursorOf(kit, now.view.z || 1) }}>
        <canvas ref={base} />
        <canvas ref={live} role="img" aria-label={`On the board: ${now.items.flatMap(({ stroke }) => (isWriting(stroke) ? [stroke.text] : [])).join(". ") || "nothing is written"}`} onPointerDown={down}
          onPointerMove={(event) => { now.pointer = local(event); for (const move of event.nativeEvent.getCoalescedEvents?.() ?? []) drag.current?.(toPage(local(move)), move); if (drag.current) drag.current(toPage(local(event)), event.nativeEvent); }}
          onLostPointerCapture={() => { drag.current = null; drop.current?.(); drop.current = null; }}
          onDoubleClick={(event) => { const item = under(toPage(local(event))); if (kit.tool === "select" && item && isWriting(item.stroke)) open(toPage(local(event)), item); }}
          onPointerLeave={() => { now.pointer = null; }} />
        {typing && <textarea ref={paper} autoFocus defaultValue={typing.text} aria-label="Text on the board" placeholder="Write here" onBlur={finish} spellCheck={false}
          onKeyDown={(event) => { if (event.key === "Escape") { event.stopPropagation(); event.nativeEvent.stopImmediatePropagation(); finish(); } }}
          className={typed?.kind === "code" ? "code" : ""} style={{ left: tx, top: ty - (typing.item ? 0 : letter * 0.6), fontSize: letter, color: toneOfInk(typed?.ink ?? kit.ink) }} />}
        {now.items.filter(({ stroke }) => hasDials(stroke)).map((item) => {
          const stroke = item.stroke as Sim | Plot, dials = stroke.dials!;
          return <div key={item.key} className="dials" role="group" aria-label="Dials" ref={(node) => { if (node) dialNodes.set(item.key, node); else dialNodes.delete(item.key); }} style={{ width: stroke.w }}>{dials.map((dial) => (
            <label key={dial.name}><span>{dial.name}</span>
              <input type="range" min={dial.low} max={dial.high} step={(dial.high - dial.low) / 200} value={dial.value} onPointerDown={remember}
                onChange={(event) => { const value = Number(event.target.value), latest = now.items.find(({ key }) => key === item.key); if (latest) replace(latest, { ...latest.stroke, dials: (latest.stroke as Sim).dials.map((one) => (one.name === dial.name ? { ...one, value } : one)) } as Stroke); }} />
              <output>{Number(dial.value.toPrecision(3))} {unitOf(isSim(stroke) ? stroke.of : undefined, dial.name)}</output></label>
          ))}</div>;
        })}
        {mapped && <LearningMap onTeach={onTeach} onDuel={onDuel} onPractice={onPractice} onDo={onDo} onClose={() => setMapped(false)} />}
        {note && <p className="board-note" role="status">{note}</p>}
        {sources.length > 0 && <p className="board-sources">From {sources.map(({ title, url }, index) => <span key={url}>{index > 0 && ", "}<a href={url} target="_blank" rel="noreferrer">{title}</a></span>)}</p>}
        {!follow && <button className="quiet board-follow" onClick={() => { setFollow(true); now.aim = fit(around(now.items.slice(-6).map(({ look }) => look.box))); }}>{busy ? "Follow NOKTO’s hand" : "Back to NOKTO’s last drawing"}</button>}
      </div>
      <footer>
        <div className="tools" role="radiogroup" aria-label="Tools">{TOOLS.map(([tool, icon, name]) => <button key={tool} role="radio" aria-checked={kit.tool === tool} aria-label={name} title={name} onClick={() => { if (tool !== "select") setChosen(null); change({ tool }); }}><Icon name={icon} size={19} /></button>)}</div>
        <div className="tools"><button aria-label="Undo" title="Undo, Ctrl Z" disabled={!steps.back} onClick={undo}><Icon name="undo" size={18} /></button><button aria-label="Redo" title="Redo, Ctrl Y" disabled={!steps.on} onClick={redo}><Icon name="redo" size={18} /></button></div>
        <div className="kit">
          {kit.tool === "eraser" ? choice("What it erases", [["round", "By size"], ["whole", "Whole lines"]], kit.erasing, (erasing) => change({ erasing: erasing as Kit["erasing"] }))
            : kit.tool === "mark" ? choice("Highlight with", [["pen", "Marker"], ["box", "Box"]], kit.marking, (marking) => change({ marking: marking as Kit["marking"] }))
            : kit.tool === "shape" ? choice("Shape", [["line", "Line"], ["arrow", "Arrow"], ["box", "Box"], ["circle", "Circle"]], kit.shape, (shape) => change({ shape: shape as Kit["shape"] })) : null}
          {kit.tool === "shape" && <select aria-label="Add something that moves" value="" onChange={(event) => { const of = event.target.value as SimKind, [x, y] = room(660, 540); put(strokeOf({ kind: "sim", of, x, y, ink: "accent", ...(of === "surface" ? { f: "sin(x)*cos(a*y)", dials: { a: [0, 3, 1] } } : {}) })); }}>
            <option value="" disabled>Physics and 3D</option>{Object.entries(SIMS).map(([of, { title }]) => <option key={of} value={of}>{title}</option>)}</select>}
          {kit.tool === "pen" && <><button className="quiet" title="Turns your handwriting into clean text and formulas" onClick={() => void read()}>Read my writing</button><label className="reads" title="Reads it whenever you pause"><input type="checkbox" checked={kit.reads} onChange={(event) => change({ reads: event.target.checked })} />By itself</label></>}
          {kit.tool !== "eraser" && (kit.tool !== "select" || picked) && <div className="inks" role="radiogroup" aria-label="Color">
            {COLORS.map(([id, name]) => <button key={id} role="radio" aria-checked={ink === id} aria-label={name} title={name} style={{ "--c": toneOfInk(id) } as CSSProperties} onClick={() => recolor(id)} />)}
            <label title="Any color" style={{ "--c": ink.startsWith("#") ? ink : "transparent" } as CSSProperties} data-on={ink.startsWith("#") || undefined}><input type="color" aria-label="Any color" value={ink.startsWith("#") ? ink : "#ff8800"} onChange={(event) => recolor(event.target.value)} /></label>
          </div>}
          {kit.tool !== "select" && kit.tool !== "bucket" && !(kit.tool === "eraser" && kit.erasing === "whole") && !(kit.tool === "mark" && kit.marking === "box") && <label className="size"><input type="range" aria-label="Size" min={SIZES[sizeKey][0]} max={SIZES[sizeKey][1]} value={kit[sizeKey]} onChange={(event) => change({ [sizeKey]: Number(event.target.value) })} /><output>{kit[sizeKey]}</output></label>}
          {picked && <button className="quiet" onClick={() => remove([picked])}>Delete</button>}
          {kit.tool === "select" && !picked && <span>{busy ? "Drawing" : "Click something to move, resize or recolor it"}</span>}
        </div>
        <div className="tools">
          <button className="wide" title="Show everything" onClick={() => { now.aim = fit(around(now.items.map(({ look }) => look.box))); if (follow) setFollow(false); }}>{Math.round(zoom * 100)}%</button>
          <button className="wide" aria-pressed={mapped} title="Everything you have learned here" onClick={() => setMapped(!mapped)}>Map</button><button className="wide" onClick={() => remove(now.items)}>Wipe</button><button className="wide" onClick={onSave}>Save</button><button className="wide" onClick={onClose}>Close</button>
        </div>
      </footer>
    </section>
  );
}

/** Highlights lie at the bottom, then what a bucket poured, then everything else. */
const layerOf = ({ stroke }: Item) => (stroke.kind === "highlight" ? 0 : stroke.kind === "path" && stroke.width === 0 ? 1 : 2);
const layered = (items: Item[]) => [0, 1, 2].flatMap((layer) => items.filter((item) => layerOf(item) === layer));
const grown = ({ x, y, w, h }: Box, by: number): Box => ({ x: x - by, y: y - by, w: w + by * 2, h: h + by * 2 });
const sizeOf = (line: Point[]) => Math.abs(line.reduce((sum, [x, y], index) => { const [px, py] = line[(index || line.length) - 1]; return sum + px * y - x * py; }, 0) / 2);
