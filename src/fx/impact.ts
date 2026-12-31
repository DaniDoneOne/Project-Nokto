/** Two pictures of pure contrast in the moment of a blow, with lines that run towards it, like the impact frames of an animated film. One flash only, for the sake of sensitive eyes. */
export function impact(canvas: HTMLElement, x: number, y: number) {
  const ink = "grayscale(1) contrast(5)", options = { duration: 190, easing: "steps(1, end)" };
  canvas.animate([{ filter: `${ink} brightness(2.2) invert(1)`, offset: 0 }, { filter: `${ink} brightness(3)`, offset: 0.4 }, { filter: "saturate(1.8) brightness(1.5)", offset: 0.78 }, { filter: "none", offset: 1 }], options);
  const lines = document.createElement("i");
  const rays = Array.from({ length: 90 }, () => Math.random() * 360).sort((a, b) => a - b).map((at) => `transparent ${at}deg, #fff ${at}deg ${at + 0.3 + Math.random() * 1.5}deg, transparent ${at + 1.8}deg`).join(", ");
  Object.assign(lines.style, { position: "absolute", inset: "0", pointerEvents: "none", mixBlendMode: "difference", background: `conic-gradient(from 0deg at ${x}px ${y}px, ${rays})`, mask: `radial-gradient(circle at ${x}px ${y}px, transparent 24vh, #000 62vh)` });
  canvas.parentElement!.append(lines);
  lines.animate([{ opacity: 1, scale: 1 }, { opacity: 1, scale: 1.08, offset: 0.78 }, { opacity: 0, scale: 1.1 }], options).finished.finally(() => lines.remove());
}
