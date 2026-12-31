import { useEffect, useState } from "react";
import Rim from "../ui/Rim";

type Source = { id: string; name: string; thumbnail: string };

/** Choose which screen or window NOKTO may see. An empty id means cancelled. */
export default function ScreenPicker({ onPick }: { onPick: (id: string) => void }) {
  const [sources, setSources] = useState<Source[] | null>(null);
  useEffect(() => {
    void fetch("/api/screens").then((response) => (response.ok ? response.json() : [])).then(setSources, () => setSources([]));
  }, []);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") onPick(""); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onPick]);
  return (
    <div className="scrim" onPointerDown={(event) => { if (event.target === event.currentTarget) onPick(""); }}>
      <section className="picker pop" role="dialog" aria-modal="true" aria-label="Choose what to share">
        <Rim />
        <header><span>Choose what NOKTO sees</span><button className="panel-close" onClick={() => onPick("")} aria-label="Cancel"></button></header>
        <div className="picker-grid">
          {sources?.map((source) => (
            <button key={source.id} onClick={() => onPick(source.id)}><img src={source.thumbnail} alt="" /><span>{source.name}</span></button>
          ))}
          {sources?.length === 0 && <p>Nothing to share was found.</p>}
        </div>
      </section>
    </div>
  );
}
