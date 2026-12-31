import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { flow } from "../fx/flow";
import type { Who } from "../hud/duo";
import type { CoreKind } from "../themes";

/** The one surface that all particles in front of the interface are drawn on. */
export function FlowLayer({ calm, bodies, solid = false }: { calm: boolean; bodies: Record<Who, CoreKind>; solid?: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => { flow.calm = calm; flow.solid = solid; flow.bodies = bodies; }, [calm, solid, bodies]);
  useLayoutEffect(() => flow.mount(canvas.current!), []);
  return <canvas ref={canvas} className="flow" aria-hidden="true" />;
}

/**
 * Put into a box, it makes the box come out of NOKTO as particles, lets its edge crumble into fine grains, lights it up
 * where the mouse is, and takes it back into him when it closes. The box has to be positioned.
 */
export default function Rim({ dense = 1, wait = 0 }: { dense?: number; /** Seconds until it begins, so that several come one after the other. */ wait?: number }) {
  const holder = useRef<HTMLElement>(null), lamp = useRef<HTMLElement>(null);
  // Before the first picture, so that the box is never seen whole and then gone again.
  useLayoutEffect(() => flow.rim(holder.current!.parentElement!, lamp.current, dense, wait), []);
  return <i ref={holder} className="lamp" aria-hidden="true"><i ref={lamp} /></i>;
}

const SIGNS = "01<>/\\|=+*:.-¦×÷";
/** Letters that find themselves, one after the other. */
export function Decode({ text }: { text: string }) {
  const [shown, setShown] = useState("");
  useEffect(() => {
    const began = performance.now(), length = Math.min(700, 180 + text.length * 26);
    let loop = 0;
    const step = () => {
      const share = (performance.now() - began) / length;
      setShown(share >= 1 ? text : [...text].map((letter, index) => (letter === " " || index < share * text.length ? letter : SIGNS[Math.floor(Math.random() * SIGNS.length)])).join(""));
      if (share < 1) loop = window.setTimeout(step, 34);
    };
    step();
    return () => window.clearTimeout(loop);
  }, [text]);
  return <><span className="spoken">{text}</span><span aria-hidden="true">{shown}</span></>;
}
