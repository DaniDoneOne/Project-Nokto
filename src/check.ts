/** Works out by numbers whether a result on the board is right. The AI says what it claims; the PC does the arithmetic. */
import { formulaOf } from "./board.ts";

const near = (a: number, b: number) => Math.abs(a - b) <= 1e-4 * Math.max(1, Math.abs(a), Math.abs(b));
const short = (value: number) => Number(value.toPrecision(6)).toString();
const text = (value: unknown) => String(value ?? "").slice(0, 300);
/** A number, or something like "e^2/12" that is one. */
const valueOf = (value: unknown) => { const real = typeof value === "number" ? value : formulaOf(text(value))(0); if (!Number.isFinite(real)) throw new Error("No number"); return real; };
/** Places where both sides have a value, away from whole numbers, where wrong formulas agree by chance. */
const PLACES = [0.37, 0.81, 1.43, 2.29, 3.17, -0.63, -1.71, 5.3];

function area(f: (x: number) => number, from: number, to: number) {
  const steps = 4000, wide = (to - from) / steps;
  let sum = 0;
  // Middle points, so that an end where the function has no value does no harm.
  for (let step = 0; step < steps; step += 1) sum += f(from + (step + 0.5) * wide);
  return sum * wide;
}

/** What is wrong with a claim, in words for the AI. Null when it is right, or when it cannot be worked out. */
export function wrong(claim: any): string | null {
  try {
    if (claim?.integral !== undefined) {
      const real = area(formulaOf(text(claim.integral)), valueOf(claim.from), valueOf(claim.to)), said = valueOf(claim.equals);
      return !Number.isFinite(real) || near(real, said) ? null : `The integral of ${text(claim.integral)} from ${text(claim.from)} to ${text(claim.to)} is about ${short(real)}, but you wrote ${text(claim.equals)}, which is ${short(said)}.`;
    }
    if (claim?.derivative !== undefined) {
      const f = formulaOf(text(claim.derivative)), g = formulaOf(text(claim.equals));
      const bad = PLACES.map((x) => ({ x, real: (f(x + 1e-5) - f(x - 1e-5)) / 2e-5, said: g(x) })).find(({ real, said }) => Number.isFinite(real) && Number.isFinite(said) && Math.abs(real - said) > 1e-3 * Math.max(1, Math.abs(real)));
      return bad ? `The derivative of ${text(claim.derivative)} at x = ${bad.x} is about ${short(bad.real)}, but ${text(claim.equals)} gives ${short(bad.said)}.` : null;
    }
    if (claim?.zero !== undefined) {
      const rest = formulaOf(text(claim.zero))(valueOf(claim.x));
      return !Number.isFinite(rest) || Math.abs(rest) < 1e-4 ? null : `x = ${text(claim.x)} does not solve ${text(claim.zero)} = 0: it gives ${short(rest)}.`;
    }
    if (claim?.left !== undefined) {
      const f = formulaOf(text(claim.left)), g = formulaOf(text(claim.right)), bad = PLACES.map((x) => ({ x, a: f(x), b: g(x) })).find(({ a, b }) => Number.isFinite(a) && Number.isFinite(b) && !near(a, b));
      return bad ? `${text(claim.left)} is not equal to ${text(claim.right)}: at x = ${bad.x} they are ${short(bad.a)} and ${short(bad.b)}.` : null;
    }
  } catch { /* not something that can be worked out */ }
  return null;
}
