/**
 * Vektra's duels: a worked solution or a description of a graph with exactly one mistake in it. The app builds the right one
 * and plants the mistake itself, so there is never any doubt about who is right. No AI is needed.
 */
import { formulaOf } from "./board.ts";

/** `plain` is the same line for the computer (see `sound`). Lines without it only state the task. */
export type Line = { tex: string; plain?: string };
type Slip = { /** The line that it spoils. */ at: number; why: string };
type Work = { lines: Line[]; /** Equations only: what the last line says x is. */ roots?: number[] };
export type Topic = {
  id: string; name: string; words: RegExp;
  /** "value": every line is the same number or function. "root": every line has the same solutions. "graph": each line says something about the graph. */
  kind: "value" | "root" | "graph"; task: string;
  slips: Slip[]; /** Reasons that sound good and are wrong here. */ decoys: string[];
  /** New numbers, and then the lines with one slip, or without any (-1). */
  make: (pick: Pick) => (slip: number) => Work & { plot?: { f: string; from: number; to: number }; /** For graphs: whether each line is true. */ holds?: Array<(f: (x: number) => number) => boolean> };
};
export type Round = {
  topic: string; name: string; task: string; lines: string[]; plot?: { f: string; from: number; to: number };
  /** The line with the mistake, the right version of it, and why it is wrong. */
  wrong: number; truth: string; reasons: string[]; right: number;
};
type Pick = { whole: (low: number, high: number, not?: number[]) => number; of: <T>(list: T[]) => T };

const signed = (value: number) => (value < 0 ? `- ${-value}` : `+ ${value}`);
/** 3x, x, -x. */
const times = (value: number, what = "x") => (value === 1 ? what : value === -1 ? `-${what}` : `${value}${what}`);
const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : Math.abs(a));
const ratio = (top: number, low: number) => { const part = gcd(top, low) || 1, sign = low < 0 ? -1 : 1, a = (sign * top) / part, b = (sign * low) / part; return b === 1 ? String(a) : `${a < 0 ? "-" : ""}\\frac{${Math.abs(a)}}{${b}}`; };
const close = (a: number, b: number) => Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(a), Math.abs(b));
/** The x where f is highest or lowest, looked for the slow and certain way. */
const turning = (f: (x: number) => number, from: number, to: number) => { let best = from; for (let step = 0; step <= 4000; step += 1) { const x = from + ((to - from) * step) / 4000; if (Math.abs(f(x + 1e-4) - f(x - 1e-4)) < Math.abs(f(best + 1e-4) - f(best - 1e-4))) best = x; } return best; };

export const TOPICS: Topic[] = [
  {
    id: "linear", name: "Linear equations", words: /linear equation|equations?$/i, kind: "root", task: "Solve for x",
    slips: [{ at: 1, why: "A term that changes sides must change its sign." }, { at: 2, why: "Both sides have to be divided by the number in front of x, not reduced by it." }],
    decoys: ["Both sides should have been squared before anything was moved.", "x must never stand on both sides, so this equation cannot be solved that way."],
    make: ({ whole }) => {
      const c = whole(1, 4), n = whole(2, 6), a = c + n, x = whole(-6, 8, [0, 1]), b = whole(1, 9), d = n * x + b;
      return (slip) => { const right = slip === 0 ? d + b : d - b, end = slip === 1 ? right - n : right / n; return { lines: [{ tex: `${times(a)} ${signed(b)} = ${times(c)} ${signed(d)}`, plain: `${a}*x+${b}-(${c}*x+(${d}))` }, { tex: `${times(n)} = ${right}`, plain: `${n}*x-(${right})` }, { tex: `x = ${slip === 1 ? end : ratio(right, n)}`, plain: `x-(${end})` }], roots: [end] }; };
    },
  },
  {
    id: "brackets", name: "Equations with brackets", words: /bracket|expand|distribut/i, kind: "root", task: "Solve for x",
    slips: [{ at: 1, why: "The number in front of the bracket multiplies everything inside it." }, { at: 2, why: "A term that changes sides must change its sign." }],
    decoys: ["A bracket has to be squared before it can be opened at all.", "The two sides were swapped, and that changes the solution of an equation."],
    make: ({ whole }) => {
      const a = whole(2, 6), b = whole(2, 7), x = whole(-5, 7, [0]), c = a * (x + b);
      return (slip) => { const inner = slip === 0 ? b : a * b, rest = slip === 1 ? c + inner : c - inner; return { lines: [{ tex: `${a}(x + ${b}) = ${c}`, plain: `${a}*(x+${b})-(${c})` }, { tex: `${times(a)} + ${inner} = ${c}`, plain: `${a}*x+${inner}-(${c})` }, { tex: `${times(a)} = ${rest}`, plain: `${a}*x-(${rest})` }, { tex: `x = ${ratio(rest, a)}`, plain: `x-(${rest / a})` }], roots: [rest / a] }; };
    },
  },
  {
    id: "quadratic", name: "Quadratic equations", words: /quadratic|factori|parabola equation/i, kind: "root", task: "Solve by factoring",
    slips: [{ at: 1, why: "The two numbers must add up to the middle number. With these signs they give its opposite." }, { at: 2, why: "A bracket is zero where x cancels its number, so the signs turn around." }],
    decoys: ["A quadratic equation has only one solution, so the second one cannot be right.", "The two brackets have to be added to each other here, not multiplied."],
    make: ({ whole }) => {
      const r = whole(1, 6), s = whole(1, 7, [r]), sum = r + s, product = r * s;
      return (slip) => { const way = slip === 0 ? -1 : 1, end = slip === 1 ? -1 : way; return { lines: [{ tex: `x^2 - ${sum}x + ${product} = 0`, plain: `x^2-${sum}*x+${product}` }, { tex: way > 0 ? `(x - ${r})(x - ${s}) = 0` : `(x + ${r})(x + ${s}) = 0`, plain: `(x-(${way * r}))*(x-(${way * s}))` }, { tex: `x = ${end * r} \\text{ or } x = ${end * s}`, plain: `(x-(${end * r}))*(x-(${end * s}))` }], roots: [end * r, end * s] }; };
    },
  },
  {
    id: "exponential", name: "Exponential equations", words: /exponential|logarithm|\bln\b|\blogs?\b/i, kind: "root", task: "Solve for x",
    slips: [{ at: 1, why: "First divide by the number in front of e. The logarithm does not do that for you." }, { at: 3, why: "The factor in front of x is removed by dividing, not by subtracting." }],
    decoys: ["The number e cannot be removed with ln, only with a logarithm to the base 10.", "The logarithm of a product is the product of the two logarithms."],
    make: ({ whole }) => {
      const a = whole(2, 5), k = whole(2, 5), q = whole(2, 9), c = k * q;
      return (slip) => { const inner = slip === 0 ? c - k : q, end = slip === 1 ? Math.log(inner) - a : Math.log(inner) / a; return { lines: [{ tex: `${k}e^{${a}x} = ${c}`, plain: `${k}*exp(${a}*x)-${c}` }, { tex: `e^{${a}x} = ${inner}`, plain: `exp(${a}*x)-${inner}` }, { tex: `${a}x = \\ln(${inner})`, plain: `${a}*x-ln(${inner})` }, { tex: slip === 1 ? `x = \\ln(${inner}) - ${a}` : `x = \\frac{\\ln(${inner})}{${a}}`, plain: slip === 1 ? `x-(ln(${inner})-${a})` : `x-ln(${inner})/${a}` }], roots: [end] }; };
    },
  },
  {
    id: "chain", name: "The chain rule", words: /chain rule|derivative|differentiat/i, kind: "value", task: "Find the derivative",
    slips: [{ at: 1, why: "The inner function has a derivative too, and it has to be multiplied in." }, { at: 2, why: "The numbers in front have to be multiplied, not added." }],
    decoys: ["The power has to go up by one when you differentiate, not down.", "A bracket must always be expanded before it can be differentiated."],
    make: ({ whole }) => {
      const a = whole(2, 6), b = whole(1, 7), n = whole(3, 6);
      return (slip) => { const k = slip === 0 ? n : slip === 1 ? n + a : n * a; return { lines: [{ tex: `f(x) = (${a}x + ${b})^${n}` }, { tex: `f'(x) = ${n}(${a}x + ${b})^${n - 1}${slip === 0 ? "" : ` \\cdot ${a}`}`, plain: `${slip === 0 ? n : n * a}*(${a}*x+${b})^${n - 1}` }, { tex: `f'(x) = ${k}(${a}x + ${b})^${n - 1}`, plain: `${k}*(${a}*x+${b})^${n - 1}` }] }; };
    },
  },
  {
    id: "product", name: "The product rule", words: /product rule/i, kind: "value", task: "Find the derivative",
    slips: [{ at: 1, why: "The derivative of a product is not the product of the derivatives. Each factor gets its turn." }, { at: 2, why: "One factor x was lost when the common part was taken out." }],
    decoys: ["e to the power of x has no derivative, so that factor disappears.", "The two parts of the product rule must be subtracted from each other, not added."],
    make: ({ whole }) => {
      const n = whole(2, 5), a = whole(2, 6);
      return (slip) => ({ lines: [{ tex: `f(x) = x^${n} e^{${a}x}` },
        slip === 0 ? { tex: `f'(x) = ${n}x^{${n - 1}} \\cdot ${a}e^{${a}x}`, plain: `${n}*x^${n - 1}*${a}*exp(${a}*x)` } : { tex: `f'(x) = ${n}x^{${n - 1}} e^{${a}x} + x^${n} \\cdot ${a}e^{${a}x}`, plain: `${n}*x^${n - 1}*exp(${a}*x)+x^${n}*${a}*exp(${a}*x)` },
        slip === 0 ? { tex: `f'(x) = ${n * a}x^{${n - 1}} e^{${a}x}`, plain: `${n * a}*x^${n - 1}*exp(${a}*x)` } : { tex: `f'(x) = x^{${n - 1}} e^{${a}x}(${n} + ${a}${slip === 1 ? "" : "x"})`, plain: `x^${n - 1}*exp(${a}*x)*(${n}+${a}${slip === 1 ? "" : "*x"})` }] });
    },
  },
  {
    id: "integral", name: "Definite integrals", words: /integral|integrat/i, kind: "value", task: "Work out the area",
    slips: [{ at: 1, why: "When you integrate, the power goes up by one, and you divide by the new power." }, { at: 2, why: "The upper limit has to be raised to the power, not multiplied by it." }],
    decoys: ["The value at the lower limit has to be added to the upper one, not subtracted.", "An integral of whole numbers can never have a fraction as its result."],
    make: ({ whole }) => {
      const n = whole(2, 4), b = whole(2, 4), a = (n + 1) * whole(1, 3);
      return (slip) => { const low = slip === 0 ? n : n + 1, power = slip === 1 ? b * (n + 1) : b ** (n + 1), end = (a * power) / low; return { lines: [{ tex: `\\int_0^${b} ${a}x^${n} \\, dx`, plain: `${(a * b ** (n + 1)) / (n + 1)}` }, { tex: `= \\left[ \\frac{${a}x^${n + 1}}{${low}} \\right]_0^${b}`, plain: `${a}*${b}^${n + 1}/${low}` }, { tex: `= \\frac{${a} \\cdot ${power}}{${low}}`, plain: `${a}*${power}/${low}` }, { tex: `= ${ratio(a * power, low)}`, plain: `${end}` }] }; };
    },
  },
  {
    id: "square", name: "Squaring a bracket", words: /binomial|square|squaring/i, kind: "value", task: "Expand",
    slips: [{ at: 1, why: "The middle part is missing: two times the first times the second." }, { at: 2, why: "The number in front of x has to be squared as well." }],
    decoys: ["The middle part of a square always has to be negative, whatever the sign is.", "The bracket has to be divided by two before it can be squared."],
    make: ({ whole }) => {
      const a = whole(2, 6), b = whole(2, 9);
      return (slip) => { const middle = slip === 0 ? 0 : 2 * a * b, first = slip === 1 ? a : a * a; return { lines: [{ tex: `(${a}x + ${b})^2`, plain: `(${a}*x+${b})^2` }, { tex: slip === 0 ? `= (${a}x)^2 + ${b}^2` : `= (${a}x)^2 + 2 \\cdot ${a}x \\cdot ${b} + ${b}^2`, plain: `(${a}*x)^2+${middle}*x+${b * b}` }, { tex: `= ${first}x^2 ${middle ? `+ ${middle}x ` : ""}+ ${b * b}`, plain: `${first}*x^2+${middle}*x+${b * b}` }] }; };
    },
  },
  {
    id: "fractions", name: "Adding fractions", words: /fraction/i, kind: "value", task: "Add the fractions",
    slips: [{ at: 1, why: "A fraction keeps its value only if top and bottom are multiplied by the same number." }, { at: 2, why: "When the bottoms are equal, only the tops are added." }],
    decoys: ["The bottoms have to be made different before the tops can be added.", "The second fraction has to be turned upside down before the two are added."],
    make: ({ whole, of }) => {
      const [q, s] = of([[2, 3], [3, 4], [2, 5], [3, 5], [4, 5], [4, 7], [5, 6]]), p = whole(1, q - 1), r = whole(1, s - 1), low = q * s;
      return (slip) => { const first = slip === 0 ? p : p * s, sum = first + r * q, under = slip === 1 ? low * 2 : low; return { lines: [{ tex: `\\frac{${p}}{${q}} + \\frac{${r}}{${s}}`, plain: `${p}/${q}+${r}/${s}` }, { tex: `= \\frac{${first}}{${low}} + \\frac{${r * q}}{${low}}`, plain: `${first}/${low}+${r * q}/${low}` }, { tex: `= \\frac{${sum}}{${under}}`, plain: `${sum}/${under}` }] }; };
    },
  },
  {
    id: "powers", name: "Laws of powers", words: /power|exponent|ind(?:ex|ices)/i, kind: "value", task: "Write it as one number",
    slips: [{ at: 1, why: "When powers of the same number are multiplied, the exponents are added, not multiplied." }, { at: 2, why: "A power is the number times itself, not the number times the exponent." }],
    decoys: ["Powers can only be multiplied when their exponents are equal.", "The bases have to be added as well when two powers are multiplied."],
    make: ({ whole, of }) => {
      const a = of([2, 3]), m = whole(2, 4), n = whole(3, 5, [m]);
      return (slip) => { const power = slip === 0 ? m * n : m + n; return { lines: [{ tex: `${a}^${m} \\cdot ${a}^${n}`, plain: `${a}^${m}*${a}^${n}` }, { tex: `= ${a}^{${power}}`, plain: `${a}^${power}` }, { tex: `= ${slip === 1 ? a * power : a ** power}`, plain: `${slip === 1 ? a * power : a ** power}` }] }; };
    },
  },
  {
    id: "pythagoras", name: "Pythagoras", words: /pythagoras|triangle|hypotenuse/i, kind: "value", task: "Find the longest side c of this right triangle",
    slips: [{ at: 1, why: "The sides have to be squared, not doubled." }, { at: 3, why: "The last step is a square root, not half of the number." }],
    decoys: ["The squares of the two sides have to be subtracted from each other.", "This rule only works when two of the sides are equally long."],
    make: ({ of }) => {
      const [a, b, c] = of([[3, 4, 5], [6, 8, 10], [5, 12, 13], [8, 15, 17], [9, 12, 15], [7, 24, 25]]);
      return (slip) => { const sum = slip === 0 ? 2 * a + 2 * b : c * c, root = Math.sqrt(sum), end = slip === 1 ? sum / 2 : root; return { lines: [{ tex: `a = ${a}, b = ${b}` }, { tex: slip === 0 ? `c^2 = 2 \\cdot ${a} + 2 \\cdot ${b}` : `c^2 = ${a}^2 + ${b}^2`, plain: `sqrt(${slip === 0 ? `2*${a}+2*${b}` : `${a}^2+${b}^2`})` }, { tex: `c^2 = ${sum}`, plain: `sqrt(${sum})` }, { tex: slip === 1 ? `c = ${ratio(sum, 2)}` : Number.isInteger(root) ? `c = ${root}` : `c = \\sqrt{${sum}} \\approx ${root.toFixed(2)}`, plain: `${end}` }] }; };
    },
  },
  {
    id: "line", name: "Graphs of lines", words: /slope|gradient|straight line/i, kind: "graph", task: "One of these does not fit the graph",
    slips: [{ at: 0, why: "Go one step to the right and look how far the line climbs or falls: that is the slope." }, { at: 1, why: "The line meets the y-axis where x is 0. Read it off there." }, { at: 2, why: "The line crosses the x-axis where y is 0. Read it off there." }],
    decoys: ["A straight line has no slope of its own, only a curve has one.", "A line that falls can never cross the x-axis on the left side."],
    make: ({ whole }) => {
      const m = whole(-3, 3, [0]), zero = whole(-3, 3, [0]), c = -m * zero;
      return (slip) => { const slope = slip === 0 ? -m : m, cut = slip === 1 ? -c : c, cross = slip === 2 ? -zero : zero; return { plot: { f: `${m}*x+(${c})`, from: -6, to: 6 }, lines: [{ tex: `\\text{The slope is } {${slope}}` }, { tex: `\\text{It meets the y-axis at } {${cut}}` }, { tex: `\\text{It crosses the x-axis at } {${cross}}` }], holds: [(f) => close(f(1) - f(0), slope), (f) => close(f(0), cut), (f) => close(f(cross), 0)] }; };
    },
  },
  {
    id: "parabola", name: "Graphs of parabolas", words: /parabola|vertex|quadratic (?:graph|function)/i, kind: "graph", task: "One of these does not fit the graph",
    slips: [{ at: 0, why: "Look where the curve turns: that point is the vertex, with its sign." }, { at: 1, why: "The y-axis is met where x is 0. The vertex lies somewhere else." }, { at: 2, why: "Count how often the curve touches or crosses the x-axis." }],
    decoys: ["A parabola always opens upwards, so the curve cannot look like this.", "The vertex of a parabola always lies on the y-axis, never beside it."],
    make: ({ whole, of }) => {
      const a = of([1, -1]), h = whole(-2, 2, [0]), k = a * of([-4, -1, 1, 2]), crossings = a * k < 0 ? 2 : 0;
      return (slip) => { const turn = slip === 0 ? -h : h, cut = slip === 1 ? k : a * h * h + k, count = slip === 2 ? 2 - crossings : crossings; return { plot: { f: `${a}*(x-(${h}))^2+(${k})`, from: -5, to: 5 }, lines: [{ tex: `\\text{The vertex is at } (${turn}, ${k})` }, { tex: `\\text{It meets the y-axis at } {${cut}}` }, { tex: `\\text{It has ${count === 2 ? "two zeros" : "no zeros"}}` }], holds: [(f) => Math.abs(turning(f, -5, 5) - turn) < 0.01 && close(f(h), k), (f) => close(f(0), cut), (f) => { let found = 0; for (let x = -8; x < 8; x += 0.01) if (f(x) * f(x + 0.01) < 0) found += 1; return found === count; }] }; };
    },
  },
  {
    id: "sine", name: "Graphs of sine waves", words: /sine|wave|amplitude|period|trigonometr/i, kind: "graph", task: "One of these does not fit the graph",
    slips: [{ at: 0, why: "The amplitude is the height from the middle of the wave to its top, not from the bottom to the top." }, { at: 1, why: "One full wave is over when the curve starts again in the same direction. Measure it on the x-axis." }, { at: 2, why: "The highest value is the middle of the wave plus the amplitude." }],
    decoys: ["A sine wave always begins at its highest point and falls from there.", "The period is the height of the wave, measured from the bottom to the top."],
    make: ({ whole }) => {
      const a = whole(2, 3), b = whole(1, 3), c = whole(1, 2);
      // A period of 2π written wrongly as π would be right for b = 2, so the wrong one is always twice as long.
      return (slip) => { const high = slip === 0 ? 2 * a : a, top = slip === 2 ? a : a + c, span = slip === 1 ? 4 : 2, part = gcd(span, b); return { plot: { f: `${a}*sin(${b}*x)+${c}`, from: -7, to: 7 }, lines: [{ tex: `\\text{The amplitude is } ${high}` }, { tex: `\\text{One wave is as long as } ${b / part === 1 ? `${span / part === 1 ? "" : span / part}\\pi` : `\\frac{${span / part === 1 ? "" : span / part}\\pi}{${b / part}}`}` }, { tex: `\\text{Its highest value is } ${top}` }], holds: [(f) => { const all = Array.from({ length: 2000 }, (_, step) => f(step / 100)); return Math.abs((Math.max(...all) - Math.min(...all)) / 2 - high) < 0.01; }, (f) => { const long = (span * Math.PI) / b, again = (by: number) => [0.3, 1.1, 2.4].every((x) => close(f(x), f(x + by))); return again(long) && !again(long / 2); }, (f) => Math.abs(Math.max(...Array.from({ length: 2000 }, (_, step) => f(step / 100))) - top) < 0.01] }; };
    },
  },
];

const PLACES = [0.37, 0.81, 1.43, 2.29];
/** Whether exactly this line is the first wrong one, and everything after it follows from it. Worked out with numbers, away from how the lines were made. */
export function sound(kind: Topic["kind"], right: ReturnType<ReturnType<Topic["make"]>>, spoiled: ReturnType<ReturnType<Topic["make"]>>, at: number): boolean {
  if (kind === "graph") { const f = formulaOf(spoiled.plot!.f); return right.holds!.every((holds) => holds(f)) && spoiled.holds!.every((holds, line) => holds(f) === (line !== at)); }
  const checked = (work: Work) => work.lines.flatMap(({ plain }, line) => (plain === undefined ? [] : [{ line, f: formulaOf(plain) }]));
  const agree = (work: Work, a: (x: number) => number, roots: number[]) => (kind === "root" ? roots.every((root) => Math.abs(a(root)) < 1e-6 * Math.max(1, Math.abs(root)) ** 2 * 50) : PLACES.every((x) => close(a(x), checked(work).at(-1)!.f(x))));
  return checked(right).every(({ f }) => agree(right, f, right.roots ?? [])) && checked(spoiled).every(({ line, f }) => (line < at ? agree(right, f, right.roots ?? []) && !agree(spoiled, f, spoiled.roots ?? []) : agree(spoiled, f, spoiled.roots ?? []) && !agree(right, f, right.roots ?? [])));
}

export function duel(id = "", random: () => number = Math.random): Round {
  const pick: Pick = {
    whole: (low, high, not = []) => { for (let tries = 0; ; tries += 1) { const value = low + Math.floor(random() * (high - low + 1)); if (!not.includes(value) || tries > 60) return value; } },
    of: (list) => list[Math.floor(random() * list.length)],
  };
  const topic = TOPICS.find((one) => one.id === id) ?? pick.of(TOPICS);
  for (let tries = 0; tries < 200; tries += 1) {
    const work = topic.make(pick), slip = Math.floor(random() * topic.slips.length), { at, why } = topic.slips[slip], right = work(-1), spoiled = work(slip);
    // By chance a mistake can lead to the right result, for example 2 + 2 and 2 · 2. Then it is no mistake.
    if (!sound(topic.kind, right, spoiled, at)) continue;
    // One reason that fits another mistake of this topic, and one that is never right.
    const reasons = [why, pick.of(topic.slips.filter((one) => one.why !== why)).why, pick.of(topic.decoys)].map((text) => ({ text, order: random() })).sort((a, b) => a.order - b.order).map(({ text }) => text);
    return { topic: topic.id, name: topic.name, task: topic.task, lines: spoiled.lines.map(({ tex }) => tex), ...(spoiled.plot ? { plot: spoiled.plot } : {}), wrong: at, truth: right.lines[at].tex, reasons, right: reasons.indexOf(why) };
  }
  throw new Error(`No round could be made about ${topic.name}.`);
}

/** "Duel me on derivatives": the topic, an empty text for any, or null when it is about something else. */
export function duelWish(prompt: string): string | null {
  const text = prompt.trim();
  if (!/^(?:(?:hey|ok|okay|please|nokto|vektra|can you|could you|i want to|i want a|start a|let'?s|a)[\s,]+)*(?:duel|challenge me|test me with a duel|vektra duel)\b|\b(?:let|have|make) vektra (?:challenge|test|trick|duel|sabotage)\b|\bduel (?:me|with|against) vektra\b|\bfind (?:vektra'?s|the) mistake\b/i.test(text)) return null;
  return topicFor(text)?.id ?? "";
}
export const topicFor = (text: string) => TOPICS.find(({ name }) => text.toLowerCase().includes(name.toLowerCase().replace(/^the /, ""))) ?? TOPICS.slice(1).find(({ words }) => words.test(text)) ?? (TOPICS[0].words.test(text.trim()) ? TOPICS[0] : undefined);

/** What Vektra says. Cold, never mean. */
export const TAUNTS = {
  begin: ["One line in there is mine. Find it, if you look at all.", "I have improved this solution. One line, to be exact.", "Most people would copy this without reading it. Would you?", "Something here is false. I wonder whether you notice."],
  miss: ["No. That line is honest. Unlike me.", "That one is correct. Look at what changes from one line to the next.", "Wrong line. You are guessing."],
  found: ["Hm. You found the line. Now tell me why it is wrong.", "Correct. But luck is not understanding. Why is it wrong?"],
  won: ["Fine. That one is yours.", "Annoying. You understood it.", "Accepted. I will have to try harder."],
  reason: ["The right line, for the wrong reason. That does not count.", "You saw it and did not understand it. Half a point, so none."],
  lost: ["Mine. Look at it once more before you trust the next one.", "This round is mine. It will not be the last time that something wrong looks neat."],
};
