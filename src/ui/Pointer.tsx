import { useEffect, useRef } from "react";
import { post } from "../api";

type Mark = { x: number; y: number; w: number; h: number; from: { x: number; y: number } | null };
/** One cube of the frame: where it starts, its place along the frame from 0 to 1, and when it sets off. */
type Cube = { x: number; y: number; at: number; wait: number; size: number };
const CUBES = 54, FLY = 0.55, PAD = 7;
const ease = (share: number) => 1 - (1 - Math.min(1, Math.max(0, share))) ** 4;

/** A point on the frame around a mark, clockwise from its top left corner. */
function along({ x, y, w, h }: Mark, share: number): [number, number] {
  const [l, t, wide, high] = [x - PAD, y - PAD, w + PAD * 2, h + PAD * 2];
  let way = (((share % 1) + 1) % 1) * 2 * (wide + high);
  if (way < wide) return [l + way, t];
  if ((way -= wide) < high) return [l + wide, t + way];
  if ((way -= high) < wide) return [l + wide - way, t + high];
  return [l, t + high - (way - wide)];
}

/** Lies over the whole screen and lets every click through. Cubes fly out of NOKTO and frame the thing that he means. */
export default function Pointer() {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const field = canvas.current!, pen = field.getContext("2d")!, still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let mark: Mark | null = null, cubes: Cube[] = [], began = 0, loop = 0;
    const fit = () => { const scale = devicePixelRatio; field.width = innerWidth * scale; field.height = innerHeight * scale; pen.setTransform(scale, 0, 0, scale, 0, 0); };
    const draw = (time: number) => {
      pen.clearRect(0, 0, innerWidth, innerHeight);
      if (!mark) return;
      const now = (time - began) / 1000, style = getComputedStyle(document.documentElement), tone = style.getPropertyValue("--a").trim() || "#5fd4ff", hot = style.getPropertyValue("--hot").trim() || "#fff", stands = ease((now - FLY * 0.7) / 0.4);
      // A soft frame under the cubes, so that it can be seen on any background.
      pen.save();
      pen.globalAlpha = stands * (0.75 + 0.25 * Math.sin(now * 4)); pen.lineWidth = 3; pen.strokeStyle = tone; pen.shadowColor = tone; pen.shadowBlur = 18;
      pen.strokeRect(mark.x - PAD, mark.y - PAD, mark.w + PAD * 2, mark.h + PAD * 2);
      pen.restore();
      for (const cube of cubes) {
        const share = ease((now - cube.wait) / FLY);
        if (share <= 0) continue;
        const [tx, ty] = along(mark, cube.at + (still ? 0 : now * 0.05)), x = cube.x + (tx - cube.x) * share, y = cube.y + (ty - cube.y) * share, s = cube.size;
        pen.fillStyle = "#05090d"; pen.fillRect(x - s / 2 - 1, y - s / 2 - 1, s + 2, s + 2);
        pen.fillStyle = tone; pen.fillRect(x - s / 2, y - s / 2, s, s);
        pen.fillStyle = hot; pen.fillRect(x - s / 2, y - s / 2, s, s * 0.34);
      }
      loop = requestAnimationFrame(draw);
    };
    const show = (next: Mark | null) => {
      cancelAnimationFrame(loop);
      const from = next?.from ?? (next && { x: next.x + next.w / 2, y: next.y + next.h / 2 });
      // A small move of the same thing does not start the flight again.
      const again = mark && next && Math.hypot(mark.x - next.x, mark.y - next.y) < 400 && Math.abs(mark.w - next.w) < 2 && Math.abs(mark.h - next.h) < 2;
      mark = next;
      if (!next) { pen.clearRect(0, 0, innerWidth, innerHeight); return; }
      if (!again) { began = performance.now(); cubes = Array.from({ length: CUBES }, (_, index) => ({ x: from!.x + (Math.random() - 0.5) * 50, y: from!.y + (Math.random() - 0.5) * 50, at: index / CUBES, wait: Math.random() * 0.25, size: 4 + Math.random() * 4 })); }
      loop = requestAnimationFrame(draw);
    };
    fit();
    window.addEventListener("resize", fit);
    const off = window.desktop.onCommand((command) => { if (command.type === "point") show(JSON.parse(command.text ?? "null")); });
    void post("window", { action: "pointing" });
    return () => { off(); window.removeEventListener("resize", fit); cancelAnimationFrame(loop); };
  }, []);
  return <canvas ref={canvas} style={{ position: "fixed", inset: 0, width: "100%", height: "100%" }} aria-hidden="true" />;
}
