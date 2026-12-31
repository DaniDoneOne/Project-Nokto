import { useEffect, useMemo, useState } from "react";
import type { CSSProperties } from "react";
import type { Topic } from "../../electron/learned";
import { get, post } from "../api";
import { learningMap } from "../learningMap";

const COLORS = ["var(--a)", "#7df0ae", "#ffd968", "#ff8fd0", "var(--b)", "#b79cff", "#6fb1ff", "#ff7a70"];
/** Everything that was ever taught on the board, how it hangs together, and what is still missing. */
export default function LearningMap({ onTeach, onClose }: { onTeach: (wish: string) => void; onClose: () => void }) {
  const [topics, setTopics] = useState<Topic[] | null>(null), [chosen, setChosen] = useState("");
  useEffect(() => { void get<Topic[]>("learned").then(setTopics); }, []);
  const { spots, ways, box } = useMemo(() => learningMap(topics ?? []), [topics]), at = new Map(spots.map((spot) => [spot.id, spot])), subjects = [...new Set(spots.map(({ subject }) => subject))];
  const tone = (subject: string) => COLORS[subjects.indexOf(subject) % COLORS.length], spot = at.get(chosen);
  const ask = (wish: string) => { onClose(); onTeach(wish); };
  return (
    <div className="learned" role="region" aria-label="What you have learned">
      {topics?.length ? <svg viewBox={`${box.x} ${box.y} ${box.w} ${box.h}`} onClick={() => setChosen("")}>
        {ways.map(({ from, to, kind }) => { const a = at.get(from)!, b = at.get(to)!; return <line key={`${from}>${to}>${kind}`} x1={a.x} y1={a.y} x2={b.x} y2={b.y} data-kind={kind} data-on={(chosen && (from === chosen || to === chosen)) || undefined} style={{ stroke: tone(a.subject) }} />; })}
        {spots.map(({ id, kind, name, subject, x, y, topic }) => (
          <g key={id} role="button" tabIndex={0} data-kind={kind} aria-label={kind === "gap" ? `${name}, not learned yet` : name} data-on={id === chosen || undefined} transform={`translate(${x.toFixed(1)} ${y.toFixed(1)})`} style={{ "--t": tone(subject) } as CSSProperties}
            onClick={(event) => { event.stopPropagation(); setChosen(id); }} onKeyDown={(event) => { if (event.key === "Enter") setChosen(id); }}>
            {(() => { const r = kind === "subject" ? 17 : kind === "gap" ? 7 : 8 + Math.min(5, (topic?.times ?? 1) * 1.5); return <rect x={-r} y={-r} width={r * 2} height={r * 2} rx={2} />; })()}
            <text y={kind === "subject" ? 40 : 28}>{name}</text>
          </g>
        ))}
      </svg> : topics && <p className="empty">Nothing here yet. Ask NOKTO to teach you something on the board, and it will grow here.</p>}
      <button className="quiet learned-close" onClick={onClose}>Back to the board</button>
      {spot && spot.kind !== "subject" && <aside>
        <h3>{spot.name}</h3>
        {spot.topic ? <>
          <p>{spot.subject}, last on {new Date(spot.topic.at).toLocaleDateString([], { day: "numeric", month: "long" })}{spot.topic.times > 1 && `, ${spot.topic.times} times`}</p>
          <ul>{spot.topic.ideas.map((idea) => <li key={idea}>{idea}</li>)}</ul>
          <div className="actions"><button className="solid" onClick={() => ask(`Teach me the next step after ${spot.name} on the board`)}>Go on from here</button><button className="quiet" onClick={() => ask(`Give me three short questions about ${spot.name} on the board, and check my answers`)}>Test me</button>
            <button className="quiet" onClick={() => { void post("learned/forget", { topic: spot.name }); setTopics((all) => all!.filter(({ topic }) => topic !== spot.name)); setChosen(""); }}>Remove</button></div>
        </> : <><p>Not learned yet. Other things that you know build on it.</p><div className="actions"><button className="solid" onClick={() => ask(`Teach me ${spot.name} on the board`)}>Teach me this</button></div></>}
      </aside>}
    </div>
  );
}
