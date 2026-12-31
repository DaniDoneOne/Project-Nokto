import { useEffect, useRef, useState } from "react";
import type { CSSProperties } from "react";
import Icon from "./Icon";
import Rim from "./Rim";
import type { IconName } from "./Icon";

export type MenuEntry = { label: string; on?: boolean; run: () => void };
export type MenuItem = { id: string; label: string; icon: IconName; active?: boolean; run?: () => void; entries?: MenuEntry[] };

/** The hidden menu. NOKTO builds it out of particles along the left edge and takes it back in when it closes. */
export default function Menu({ items, open, onOpen }: { items: MenuItem[]; open: boolean; onOpen: (open: boolean) => void }) {
  const [shown, setShown] = useState("");
  const [mounted, setMounted] = useState(open);
  const byEdge = useRef(false);
  const timer = useRef(0);
  const first = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (open) {
      setMounted(true);
      if (!byEdge.current) requestAnimationFrame(() => first.current?.focus({ preventScroll: true }));
      return;
    }
    byEdge.current = false;
    const leaving = window.setTimeout(() => { setMounted(false); setShown(""); }, 760);
    return () => window.clearTimeout(leaving);
  }, [open]);
  const later = (work: () => void, delay: number) => { window.clearTimeout(timer.current); timer.current = window.setTimeout(work, delay); };
  const current = items.find((item) => item.id === shown);

  const middle = (items.length - 1) / 2;
  return (
    <>
      <button
        className="menu-handle" aria-label="Menu" aria-expanded={open}
        onClick={() => onOpen(!open)}
        onPointerEnter={() => later(() => { byEdge.current = true; onOpen(true); }, 140)}
        onPointerLeave={() => window.clearTimeout(timer.current)}
      ><i /></button>
      {mounted && (
        <nav
          className="menu" aria-label="NOKTO menu" style={{ "--n": items.length } as CSSProperties}
          onPointerEnter={() => window.clearTimeout(timer.current)}
          onPointerLeave={() => { if (byEdge.current) later(() => onOpen(false), 700); }}
          onKeyDown={(event) => {
            const step = event.key === "ArrowDown" ? 1 : event.key === "ArrowUp" ? -1 : 0;
            if (!step) return;
            event.preventDefault();
            const buttons = [...event.currentTarget.querySelectorAll("button")];
            buttons[(buttons.indexOf(document.activeElement as HTMLButtonElement) + step + buttons.length) % buttons.length].focus();
          }}
        >
          {items.map((item, index) => (
            <button
              key={item.id} ref={index ? undefined : first} data-leaving={!open || undefined}
              className={`node pop${item.active ? " active" : ""}${shown === item.id ? " shown" : ""}`}
              // They stand on the edge of a large circle, whose middle is far outside on the left.
              style={{ "--i": index, "--arc": Math.cos(((index - middle) / items.length) * 2.3).toFixed(3) } as CSSProperties}
              aria-expanded={item.entries ? shown === item.id : undefined}
              onPointerEnter={() => { if (shown) setShown(item.entries ? item.id : ""); }}
              onClick={() => {
                if (item.entries) { setShown(shown === item.id ? "" : item.id); return; }
                onOpen(false);
                item.run?.();
              }}
            ><Rim dense={0.55} wait={Math.abs(index - middle) * 0.05} /><Icon name={item.icon} size={21} /><span>{item.label}</span></button>
          ))}
          {current?.entries && (
            <div className="choice pop" key={current.id} data-leaving={!open || undefined} style={{ "--row": items.indexOf(current), "--share": items.indexOf(current) / (items.length - 1) } as CSSProperties}>
              <Rim dense={0.8} />
              {current.entries.map((entry, index) => (
                <button key={entry.label} style={{ "--i": index } as CSSProperties} aria-pressed={entry.on} onClick={() => { onOpen(false); entry.run(); }}><span>{entry.label}</span></button>
              ))}
            </div>
          )}
        </nav>
      )}
    </>
  );
}
