/**
 * Guides the user through a program: NOKTO points, they click. He sees that it worked and goes on. He never touches the mouse
 * here. Where a click landed is only looked at while a guide runs, and which letters were typed is never read.
 */
import { keyCodes } from "./keys.ts";
import type { Step } from "./mastery.ts";
import type { Element, Order } from "./pc.ts";

/** A place on the screen, in real pixels. */
export type Mark = { x: number; y: number; w: number; h: number };
/** What the small window shows while a guide runs. */
export type Card = {
  skill: string; app: string;
  /** "show": he points. "hint": he says where to look. "alone": he only watches. */
  how: "show" | "hint" | "alone";
  /** From 1. `total` is 0 while nobody knows how many there will be. */
  step: number; total: number; text: string;
  /** He points at something right now. */
  pointing: boolean;
};
export type Press = "show" | "next" | "stop";
type Tools = { order: Order; pid: number; point: (mark: Mark | null) => void; card: (card: Card | null) => void };
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
export const markOf = ({ x, y, w, h }: Pick<Element, "x" | "y"> & { w?: number; h?: number }): Mark => ({ x: x - (w || 44) / 2, y: y - (h || 44) / 2, w: w || 44, h: h || 44 });

/** The element that a step means. Names change a little, such as "Save" and "Save (Ctrl+S)", so the beginning is enough. */
export function findElement(elements: Element[], { name, role }: Pick<Step, "name" | "role">): Element | undefined {
  if (!name) return undefined;
  const named = elements.filter((element) => same(element.name, name));
  return named.find((element) => element.role === role) ?? named[0]
    ?? elements.find((element) => element.role === role && element.name.length > 2 && (element.name.toLowerCase().startsWith(name.toLowerCase()) || name.toLowerCase().startsWith(element.name.toLowerCase())));
}

export class Coach {
  #tools: Tools;
  #pressed: Press | "" = "";
  /** The window that they work in, because a click on NOKTO's own buttons may take its place. */
  #window = 0;
  /** What the AI is showing right now, step by step. */
  lesson: { skill: string; app: string; steps: Step[] } | null = null;
  constructor(tools: Tools) { this.#tools = tools; }

  press(what: Press) { this.#pressed = what; }
  /** Takes everything from the screen. Also ends a wait. */
  end() { this.#pressed = "stop"; this.lesson = null; this.#tools.point(null); this.#tools.card(null); }
  begin(skill: string, app: string) { this.#pressed = ""; this.lesson = { skill, app, steps: [] }; }

  async #elements(): Promise<Element[]> {
    const { order, pid } = this.#tools;
    let front = await order("active");
    if (front.pid === pid && this.#window) { await order("window", this.#window, "focus"); await pause(250); front = await order("active"); }
    if (front.pid === pid) return [];
    this.#window = front.id;
    return order("elements").catch(() => []);
  }

  /** Waits until they have done `step`, or one of the `later` ones, or have pressed a button of the card. */
  async #until(step: Step, mark: Mark | null, later: Step[], show: () => Promise<Mark | null>): Promise<{ how: "done" | "next" | "stop"; ahead: number; helped: boolean }> {
    const { order, point, pid } = this.#tools;
    let typed = 0, looked = Date.now(), helped = false;
    const codes = (one: Step) => { try { return one.action === "keys" ? keyCodes(one.keys).join(",") : ""; } catch { return ""; } };
    const what = step.action === "type" ? "typing" : codes(step);
    const hit = (one: Step, seen: { x: number; y: number; element: Element | null }, at: Mark | null) => one.action === "click" && ((at !== null && seen.x >= at.x - 6 && seen.x <= at.x + at.w + 6 && seen.y >= at.y - 6 && seen.y <= at.y + at.h + 6) || (one.name !== "" && same(seen.element?.name ?? "", one.name)));
    // Clicks from before do not count.
    await order("watch", 0, "");
    for (;;) {
      const pressed = this.#pressed;
      if (pressed) this.#pressed = "";
      if (pressed === "stop") return { how: "stop", ahead: 0, helped };
      if (pressed === "next") return { how: "next", ahead: 0, helped };
      if (pressed === "show") { helped = true; mark = await show(); looked = Date.now(); }
      const seen = await order("watch", 400, what);
      if (seen.kind === "click" && seen.pid !== pid) {
        if (hit(step, seen, mark)) return { how: "done", ahead: 0, helped };
        const ahead = later.findIndex((one) => hit(one, seen, null));
        if (ahead >= 0) return { how: "done", ahead: ahead + 1, helped };
      }
      if (seen.kind === "keys") return { how: "done", ahead: 0, helped };
      if (seen.kind === "typed") typed = Date.now();
      if (typed && Date.now() - typed > 1800) return { how: "done", ahead: 0, helped };
      // The window may have been moved or scrolled. Then the pointer goes along, or leaves.
      if (mark && step.name && Date.now() - looked > 1500) {
        const under = await order("element", Math.round(mark.x + mark.w / 2), Math.round(mark.y + mark.h / 2)).catch(() => null);
        if (!under || (under.pid !== pid && !same(under.name, step.name))) {
          const now = findElement(await this.#elements(), step);
          if (now) { const next = markOf(now); if (Math.hypot(next.x - mark.x, next.y - mark.y) > 3) point(next); mark = next; } else point(null);
        }
        looked = Date.now();
      }
    }
  }

  /** One step of a guide that the AI makes while it looks at the screen. */
  async step(step: Step, mark: Mark | null): Promise<"done" | "next" | "stop"> {
    const { point, card, order, pid } = this.#tools, { lesson } = this;
    if (!lesson) return "stop";
    const front = await order("active").catch(() => null);
    if (front && front.pid !== pid) this.#window = front.id;
    const now: Card = { skill: lesson.skill, app: lesson.app, how: "show", step: lesson.steps.length + 1, total: 0, text: step.say, pointing: mark !== null };
    point(mark); card(now);
    const { how } = await this.#until(step, mark, [], async () => mark);
    point(null);
    if (how === "stop") return how;
    lesson.steps.push(step);
    // What they did needs a moment to show.
    card({ ...now, text: "Good.", pointing: false });
    await pause(how === "done" ? 900 : 200);
    return how;
  }

  /** They do it again: with hints, or alone. Nothing of this needs the AI. */
  async practice(skill: string, app: string, steps: Step[], alone: boolean): Promise<{ finished: boolean; helped: boolean; /** He really saw them do most of it. */ proven: boolean }> {
    const { point, card } = this.#tools;
    this.#pressed = "";
    let at = 0, saw = 0, helped = false, doubted = false;
    try {
      while (at < steps.length) {
        const step = steps[at], now: Card = { skill, app, how: alone ? "alone" : "hint", step: at + 1, total: steps.length, text: alone ? (doubted ? `I have seen ${saw} of ${steps.length} steps. Go on, or press it again if you are really done.` : "On your own this time. I am watching.") : step.hint, pointing: false };
        card(now);
        const { how, ahead, helped: asked } = await this.#until(step, null, steps.slice(at + 1), async () => {
          const found = findElement(await this.#elements(), step), mark = found ? markOf(found) : null;
          point(mark); card({ ...now, text: step.say, pointing: mark !== null });
          return mark;
        });
        point(null);
        helped ||= asked;
        if (how === "stop") return { finished: false, helped, proven: false };
        if (how === "next" && alone) {
          if (saw >= steps.length / 2 || doubted) break;
          doubted = true;
          continue;
        }
        saw += how === "done" ? 1 + ahead : 0;
        at += 1 + ahead;
      }
      return { finished: true, helped, proven: saw >= steps.length / 2 };
    } finally { card(null); }
  }
}
