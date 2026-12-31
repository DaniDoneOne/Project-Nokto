import { useEffect, useRef, useState } from "react";
import type { CSSProperties, PointerEvent as ReactPointerEvent, ReactNode } from "react";
import Rim, { Decode } from "./Rim";

type Box = { x: number; y: number; w: number; h: number };
let top = 40;

/** Keep at least the title bar reachable after the window shrinks. */
const contain = (box: Box): Box => {
  const w = Math.min(box.w, window.innerWidth - 16);
  const h = Math.min(box.h, window.innerHeight - 16);
  return { w, h, x: Math.max(8 - w + 120, Math.min(box.x, window.innerWidth - 120)), y: Math.max(8, Math.min(box.y, window.innerHeight - 48)) };
};

/** A floating window: drag it by its title, resize it from its right, bottom or corner. It opens where it was last left. */
export default function Panel({ id, title, accent = "var(--a)", start, onClose, children }: {
  id: string; title: string; accent?: string; start: () => Box; onClose: () => void; children: ReactNode;
}) {
  const key = `nokto.panel.${id}`;
  const [box, setBox] = useState<Box>(() => {
    try { return contain({ ...start(), ...JSON.parse(localStorage.getItem(key) ?? "{}") }); } catch { return contain(start()); }
  });
  const [layer, setLayer] = useState(() => (top += 1));
  const [closing, setClosing] = useState(false);
  const boxRef = useRef(box);
  boxRef.current = box;

  useEffect(() => {
    const onResize = () => setBox(contain);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  const section = useRef<HTMLElement>(null);
  const close = () => { setClosing(true); window.setTimeout(onClose, 740); };
  /** While it is moved, only the graphics card has work: React and the layout hear about it at the end. */
  const grab = (edges: "move" | "right" | "bottom" | "both") => (event: ReactPointerEvent<HTMLElement>) => {
    if (event.button !== 0 || (event.target as HTMLElement).closest("button")) return;
    event.preventDefault();
    const from = boxRef.current, element = event.currentTarget, { style } = section.current!;
    const { clientX, clientY } = event;
    let next = from;
    element.setPointerCapture(event.pointerId);
    style.willChange = edges === "move" ? "transform" : "";
    const onMove = (move: PointerEvent) => {
      const dx = move.clientX - clientX;
      const dy = move.clientY - clientY;
      next = contain(edges === "move" ? { ...from, x: from.x + dx, y: from.y + dy } : {
        ...from,
        w: edges === "bottom" ? from.w : Math.max(300, from.w + dx),
        h: edges === "right" ? from.h : Math.max(220, from.h + dy),
      });
      if (edges === "move") style.transform = `translate3d(${next.x - from.x}px, ${next.y - from.y}px, 0)`;
      else { style.width = `${next.w}px`; style.height = `${next.h}px`; }
    };
    const onUp = () => {
      element.removeEventListener("pointermove", onMove);
      style.willChange = style.transform = "";
      style.left = `${next.x}px`; style.top = `${next.y}px`;
      setBox(next);
      try { localStorage.setItem(key, JSON.stringify(next)); } catch { /* the position is a convenience */ }
    };
    element.addEventListener("pointermove", onMove);
    element.addEventListener("lostpointercapture", onUp, { once: true });
  };

  return (
    <section
      ref={section} className={`panel pop${closing ? " closing" : ""}`} role="dialog" aria-label={title} data-panel={id}
      style={{ left: box.x, top: box.y, width: box.w, height: box.h, zIndex: layer, "--accent": accent } as CSSProperties}
      onPointerDown={() => { if (layer !== top) setLayer((top += 1)); }}
    >
      <Rim />
      <header onPointerDown={grab("move")}>
        <h2><Decode text={title} /></h2>
        <button className="panel-close" onClick={close} aria-label={`Close ${title}`} />
      </header>
      <div className="panel-body">{children}</div>
      <i className="grip right" onPointerDown={grab("right")} />
      <i className="grip bottom" onPointerDown={grab("bottom")} />
      <i className="grip both" onPointerDown={grab("both")} />
    </section>
  );
}
