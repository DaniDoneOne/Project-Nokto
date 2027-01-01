import { useEffect, useRef } from "react";
import { formula } from "../formula";
import { fontOf } from "./boardInk";

/** One formula in the handwriting of the board, as large as it needs to be. */
export default function Tex({ text, size = 34 }: { text: string; size?: number }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let gone = false;
    const draw = () => {
      if (gone || !canvas.current) return;
      const pen = canvas.current.getContext("2d")!, look = formula(text, size, (letters, scale) => { pen.font = fontOf(scale); return pen.measureText(letters).width; }), scale = Math.min(3, devicePixelRatio * 1.5), pad = 4;
      const wide = look.w + pad * 2, high = look.up + look.down + pad * 2;
      canvas.current.width = Math.ceil(wide * scale); canvas.current.height = Math.ceil(high * scale);
      canvas.current.style.aspectRatio = `${wide} / ${high}`; canvas.current.style.width = `${wide}px`;
      pen.setTransform(scale, 0, 0, scale, pad * scale, (pad + look.up) * scale);
      pen.fillStyle = pen.strokeStyle = getComputedStyle(canvas.current).color; pen.lineWidth = size * 0.055; pen.lineCap = pen.lineJoin = "round";
      for (const run of look.runs) { pen.font = fontOf(run.size); pen.fillText(run.text, run.x, run.y); }
      for (const line of look.lines) { pen.beginPath(); line.forEach(([x, y], index) => (index ? pen.lineTo(x, y) : pen.moveTo(x, y))); pen.stroke(); }
    };
    draw();
    void document.fonts.load(`${size}px "Caveat Variable"`).then(draw);
    return () => { gone = true; };
  }, [text, size]);
  return <canvas ref={canvas} className="tex" role="img" aria-label={text.replace(/\\text\{([^}]*)\}/g, "$1").replace(/\\(?:left|right|,|;)/g, "").replace(/\\/g, "")} />;
}
