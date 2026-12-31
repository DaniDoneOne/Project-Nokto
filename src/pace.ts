/**
 * How often anything is drawn, and how much. Screens with 120 to 240 pictures a second would cost twice to four times the
 * work for something that nobody sees here, so about 60 to 80 are drawn, and half of that when nobody has touched anything
 * for a while and he has nothing to do. On a slow PC everything is light: 30 pictures, and fewer cubes in each.
 */
import { voiceBus } from "./hud/voiceBus.ts";
import { createStore } from "./hud/store.ts";

/** Whether everything is drawn the light way. */
export const light = createStore(false);
export const isLight = ({ power, slow }: { power: string; slow: boolean }) => power === "light" || (power !== "full" && slow);
/** Without a graphics card the processor has to draw. That is always slow. */
export const isSoftware = (card: string) => /swiftshader|llvmpipe|software|basic render/i.test(card);

let touched = 0, last = 0, at = -1, count = 0, skip = false;
/** Time between two pictures of this screen, in milliseconds. */
let screen = 16.7;
/** `resting`: fewer pictures on purpose, so their times say nothing about this PC. `drawn` counts them. */
export const pace = { resting: false, drawn: 0 };
const touch = () => { touched = performance.now(); };
if (typeof window !== "undefined") for (const event of ["pointermove", "pointerdown", "keydown", "wheel"]) window.addEventListener(event, touch, { passive: true, capture: true });

/** How many pictures of the screen go by for each one that is drawn. */
export function every(screen: number, resting: boolean, light = false) {
  const usual = Math.max(1, light ? Math.round(1000 / screen / 30) : Math.floor(1000 / screen / 58));
  return resting ? Math.max(usual, Math.round(1000 / screen / (light ? 15 : 30))) : usual;
}

/** Whether this picture is one to draw. All who ask about the same one get the same answer. */
export function due(time: number): boolean {
  if (time === at) return !skip;
  const gap = time - last;
  // The shortest gaps tell how fast the screen is. Slow ones only mean that something took long.
  if (gap > 2 && gap < 40) screen += (Math.min(gap, screen * 1.25) - screen) * (gap < screen ? 0.2 : 0.02);
  last = at = time;
  count += 1;
  pace.resting = voiceBus.mode === "idle" && time - touched > (document.hasFocus() ? 20_000 : 3_000);
  skip = count % every(screen, pace.resting, light.get()) !== 0;
  if (!skip) pace.drawn += 1;
  return !skip;
}
