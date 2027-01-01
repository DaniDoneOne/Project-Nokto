import { useEffect, useMemo, useState } from "react";
import type { CSSProperties } from "react";
import type { Topic } from "../../electron/learned";
import type { Skill } from "../../electron/mastery";
import { get, post } from "../api";
import { topicFor } from "../duel";
import { learningMap } from "../learningMap";

const COLORS = ["var(--a)", "#7df0ae", "#ffd968", "#ff8fd0", "var(--b)", "#b79cff", "#6fb1ff", "#ff7a70"];
const LEVELS = ["Not finished yet", "Done once. Next time with hints", "Next time without help", "Yours"];
/** Everything that was learned on the board, in programs and in duels, how it hangs together, and what is still missing. */
export default function LearningMap({ onTeach, onDuel, onPractice, onDo, onClose }: { onTeach: (wish: string) => void; onDuel: (topic: string) => void; onPractice: (skill: string) => void; onDo: (wish: string) => void; onClose: () => void }) {
  const [topics, setTopics] = useState<Topic[] | null>(null), [chosen, setChosen] = useState(""), [skills, setSkills] = useState<Skill[]>([]);
  useEffect(() => {
    const load = () => { void get<Topic[]>("learned").then(setTopics); void get<Skill[]>("mastery").then(setSkills); };
    load();
    return window.desktop.onCommand((command) => { if (command.type === "mastery") load(); });
  }, []);
  const { spots, ways, box } = useMemo(() => learningMap(topics ?? [], skills), [topics, skills]), at = new Map(spots.map((spot) => [spot.id, spot])), subjects = [...new Set(spots.map(({ subject }) => subject))];
  const tone = (subject: string) => COLORS[subjects.indexOf(subject) % COLORS.length], spot = at.get(chosen);
  const mine = skills.filter(({ level }) => level === 3).length, now = Date.now(), skill = spot?.skill, duel = spot && (skill?.kind === "mind" || (spot.topic && /math|algebra|calculus|geometry|trigonometry|statistics/i.test(spot.subject))) ? topicFor(spot.name) : undefined;
  const ask = (wish: string) => { onClose(); onTeach(wish); };
  return (
    <div className="learned" role="region" aria-label="What you have learned">
      {(topics?.length || skills.length) ? <svg viewBox={`${box.x} ${box.y} ${box.w} ${box.h}`} onClick={() => setChosen("")}>
        {ways.map(({ from, to, kind }) => { const a = at.get(from)!, b = at.get(to)!; return <line key={`${from}>${to}>${kind}`} x1={a.x} y1={a.y} x2={b.x} y2={b.y} data-kind={kind} data-on={(chosen && (from === chosen || to === chosen)) || undefined} style={{ stroke: tone(a.subject) }} />; })}
        {spots.map(({ id, kind, name, subject, x, y, topic, skill }) => (
          <g key={id} role="button" tabIndex={0} data-kind={kind} data-mine={skill?.level === 3 || undefined} data-due={(skill && skill.due > 0 && skill.due < now) || undefined} aria-label={kind === "gap" ? `${name}, not learned yet` : skill ? `${name}, ${LEVELS[skill.level].toLowerCase()}` : name} data-on={id === chosen || undefined} transform={`translate(${x.toFixed(1)} ${y.toFixed(1)})`} style={{ "--t": tone(subject) } as CSSProperties}
            onClick={(event) => { event.stopPropagation(); setChosen(id); }} onKeyDown={(event) => { if (event.key === "Enter") setChosen(id); }}>
            {(() => { const r = kind === "subject" ? 17 : kind === "gap" ? 7 : 8 + Math.min(5, (topic?.times ?? 1) * 1.5); return <rect x={-r} y={-r} width={r * 2} height={r * 2} rx={2} />; })()}
            <text y={kind === "subject" ? 40 : 28}>{name}</text>
          </g>
        ))}
      </svg> : topics && <p className="empty">Nothing here yet. Ask NOKTO to teach you something on the board, or say “show me how to make a folder in Windows”, and it will grow here.</p>}
      {skills.length > 0 && <p className="learned-count"><b>{mine}</b> {mine === 1 ? "thing" : "things"} you can do without me</p>}
      <button className="quiet learned-close" onClick={onClose}>Back to the board</button>
      {spot && spot.kind !== "subject" && <aside data-right={spot.x < box.x + box.w / 2 || undefined}>
        <h3>{spot.name}</h3>
        {skill && <><p className="learned-level" data-level={skill.level}><i /><i /><i />{LEVELS[skill.level]}{skill.routine && ". NOKTO does it for you"}</p>
          {skill.due > 0 && <p>{skill.due < now ? (skill.kind === "mind" ? "Vektra wants a rematch." : "Time to try it again.") : `Next try on ${new Date(skill.due).toLocaleDateString([], { day: "numeric", month: "long" })}`}</p>}</>}
        {spot.kind === "skill" && skill ? <>
          {skill.kind === "pc" && <ol>{skill.steps.map(({ say }, index) => <li key={index}>{say}</li>)}</ol>}
          <div className="actions">
            {skill.kind === "pc" ? <><button className="solid" onClick={() => { onClose(); onPractice(skill.name); }}>{skill.level === 3 ? "Try it again" : "Practice"}</button>
              {skill.routine && <button className="quiet" onClick={() => { onClose(); onDo(`Do my routine “${skill.name}” in ${skill.app} now`); }}>Do it for me</button>}
              {skill.level === 3 && <button className="quiet" aria-pressed={skill.routine} onClick={() => void post("mastery/routine", { name: skill.name, on: !skill.routine })}>{skill.routine ? "I’ll do it myself again" : "Let NOKTO do it from now on"}</button>}</>
              : duel && <button className="solid" onClick={() => onDuel(duel.id)}>Duel Vektra</button>}
            <button className="quiet" onClick={() => { void post("mastery/forget", { name: skill.name }); setChosen(""); }}>Remove</button>
          </div>
        </> : spot.topic ? <>
          <p>{spot.subject}, last on {new Date(spot.topic.at).toLocaleDateString([], { day: "numeric", month: "long" })}{spot.topic.times > 1 && `, ${spot.topic.times} times`}</p>
          <ul>{spot.topic.ideas.map((idea) => <li key={idea}>{idea}</li>)}</ul>
          <div className="actions"><button className="solid" onClick={() => ask(`Teach me the next step after ${spot.name} on the board`)}>Go on from here</button><button className="quiet" onClick={() => ask(`Give me three short questions about ${spot.name} on the board, and check my answers`)}>Test me</button>
            {duel && <button className="quiet" onClick={() => onDuel(duel.id)}>Duel Vektra</button>}
            <button className="quiet" onClick={() => { void post("learned/forget", { topic: spot.name }); setTopics((all) => all!.filter(({ topic }) => topic !== spot.name)); setChosen(""); }}>Remove</button></div>
        </> : <><p>Not learned yet. Other things that you know build on it.</p><div className="actions"><button className="solid" onClick={() => ask(`Teach me ${spot.name} on the board`)}>Teach me this</button></div></>}
      </aside>}
    </div>
  );
}
