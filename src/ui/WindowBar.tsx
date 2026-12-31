import { useEffect, useState } from "react";
import { post } from "../api";
import Icon from "./Icon";
import Rim from "./Rim";
import { usePresence } from "./usePresence";

/** NOKTO has no Windows title bar. In full screen, these buttons come out of him when the pointer touches the top edge. In a window they are always there. */
export default function WindowBar({ fullscreen }: { fullscreen: boolean }) {
  const [near, setNear] = useState(false);
  const { shown, leaving } = usePresence(near ? true : null);
  useEffect(() => {
    const onMove = (event: PointerEvent) => setNear((now) => (event.buttons ? now : event.clientY < (now ? 84 : 5)));
    const onLeave = () => setNear(false);
    window.addEventListener("pointermove", onMove, { passive: true });
    document.documentElement.addEventListener("pointerleave", onLeave);
    return () => { window.removeEventListener("pointermove", onMove); document.documentElement.removeEventListener("pointerleave", onLeave); };
  }, []);
  const act = (action: string) => () => { setNear(false); void post("window", { action }); };
  if (!fullscreen) return (
    <div className="title-strip">
      <button onClick={act("minimize")} aria-label="Minimize" title="Minimize"><Icon name="minimize" size={15} /></button>
      <button onClick={act("fullscreen")} aria-label="Full screen" title="Full screen, F11"><Icon name="fullscreen" size={15} /></button>
      <button className="close" onClick={act("quit")} aria-label="Close NOKTO" title="Close"><Icon name="clear" size={15} /></button>
    </div>
  );
  if (!shown) return null;
  return (
    <div className="window-bar pop" data-leaving={leaving || undefined}>
      <Rim dense={0.6} />
      <button onClick={act("minimize")} aria-label="Minimize"><Icon name="minimize" size={18} /><span>Minimize</span></button>
      <button onClick={act("fullscreen")} aria-label="Leave full screen"><Icon name="windowed" size={18} /><span>Window</span></button>
      <button className="close" onClick={act("quit")} aria-label="Close NOKTO"><Icon name="clear" size={18} /><span>Close</span></button>
    </div>
  );
}
