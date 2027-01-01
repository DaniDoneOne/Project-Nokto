import { useEffect, useRef, useState } from "react";
import type { CSSProperties } from "react";
import type { Skill } from "../../electron/mastery";
import { get, post } from "../api";
import { TAUNTS, TOPICS, duel } from "../duel";
import type { Round } from "../duel";
import { drawnOf } from "./boardInk";
import Rim from "./Rim";
import Tex from "./Tex";

const any = (list: string[]) => list[Math.floor(Math.random() * list.length)];
const SCORE = "nokto.duel";
const readScore = (): [number, number] => { try { const [you, she] = JSON.parse(localStorage.getItem(SCORE)!); return [Number(you) || 0, Number(she) || 0]; } catch { return [0, 0]; } };

/** The graph that a round is about, as it would stand on the board. */
function Graph({ plot }: { plot: NonNullable<Round["plot"]> }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const draw = () => {
      const field = canvas.current;
      if (!field) return;
      const pen = field.getContext("2d")!, scale = Math.min(2, devicePixelRatio), look = drawnOf({ kind: "plot", ink: "accent", x: 50, y: 30, w: 620, h: 420, ...plot });
      field.width = 720 * scale; field.height = 500 * scale;
      pen.setTransform(scale, 0, 0, scale, 0, 0);
      look.draw(pen, 1, 0, 0);
    };
    draw();
    void document.fonts.load('34px "Caveat Variable"').then(draw);
  }, [plot]);
  return <canvas ref={canvas} className="duel-graph" role="img" aria-label="The graph" />;
}

/** Find the line, then say why. Two wrong lines and the round is hers. `topic` is where it begins, or empty for the list. */
export default function Duel({ topic, onSay, onClose }: { topic: string; onSay: (script: string) => void; onClose: () => void }) {
  const [round, setRound] = useState<Round | null>(null);
  const [stage, setStage] = useState<"find" | "why" | "won" | "lost">("find");
  const [tried, setTried] = useState<number[]>([]);
  const [score, setScore] = useState(readScore);
  const [skills, setSkills] = useState<Skill[]>([]);
  const vektra = (text: string, nokto = "") => onSay(`Vektra: ${text}${nokto ? `\nNOKTO: ${nokto}` : ""}`);
  const begin = (id = "") => { setRound(duel(id)); setStage("find"); setTried([]); vektra(any(TAUNTS.begin)); };
  useEffect(() => { void get<Skill[]>("mastery").then(setSkills); if (topic) begin(topic === "any" ? "" : topic); }, [topic]);

  const over = (won: boolean) => {
    setStage(won ? "won" : "lost");
    const next: [number, number] = won ? [score[0] + 1, score[1]] : [score[0], score[1] + 1];
    setScore(next); localStorage.setItem(SCORE, JSON.stringify(next));
    void post<Skill>("mastery/duel", { topic: round!.topic, won }).then((skill) => setSkills((all) => [...all.filter(({ name }) => name !== skill.name), skill]));
  };
  const choose = (line: number) => {
    if (line === round!.wrong) { setStage("why"); vektra(any(TAUNTS.found)); return; }
    const all = [...tried, line];
    setTried(all);
    if (all.length > 1) { over(false); vektra(any(TAUNTS.lost)); } else vektra(any(TAUNTS.miss), "You have one more try.");
  };
  const reason = (index: number) => { const won = index === round!.right; over(won); vektra(any(won ? TAUNTS.won : TAUNTS.reason)); };

  const now = Date.now(), skillOf = (name: string) => skills.find((skill) => skill.kind === "mind" && skill.name === name), done = stage === "won" || stage === "lost";
  return (
    <section className="duel pop" aria-label="Duel with Vektra">
      <Rim />
      <header><h2>{round ? round.name : "A duel with Vektra"}</h2><p className="score" aria-label={`You ${score[0]}, Vektra ${score[1]}`}><b>{score[0]}</b> you <i /> Vektra <b>{score[1]}</b></p><button className="panel-close" aria-label="Close the duel" onClick={onClose} /></header>
      {!round ? <>
        <p>She takes something correct and hides one mistake in it. Find it, and say why it is wrong. Two wins and the topic is yours.</p>
        <div className="duel-topics">
          <button className="solid" onClick={() => begin()}>Surprise me</button>
          {TOPICS.map(({ id, name }) => { const skill = skillOf(name); return <button key={id} className="quiet" data-level={skill?.level} data-due={(skill && skill.due < now) || undefined} onClick={() => begin(id)}>{name}{skill && <small>{skill.due < now ? "she wants a rematch" : skill.level === 3 ? "yours" : "one more win"}</small>}</button>; })}
        </div>
      </> : <>
        <p className="duel-ask">{stage === "find" ? `${round.task}. ${round.plot ? "Which line is false?" : "In which line does it go wrong?"}` : stage === "why" ? "Right line. Why is it wrong?" : stage === "won" ? "You won this round." : "This round goes to Vektra."}</p>
        <div className="duel-work" data-graph={Boolean(round.plot) || undefined}>
          {round.plot && <Graph plot={round.plot} />}
          <ol>{round.lines.map((line, index) => {
            const given = !round.plot && index === 0, state = (stage !== "find" && index === round.wrong) ? "wrong" : tried.includes(index) ? "fine" : undefined;
            return <li key={index} style={{ "--i": index } as CSSProperties} data-state={state}>
              {given ? <div><Tex text={line} /></div> : <button disabled={stage !== "find" || tried.includes(index)} onClick={() => choose(index)}><Tex text={line} /></button>}
              {done && index === round.wrong && <div className="duel-truth"><Tex text={round.truth} /></div>}
            </li>;
          })}</ol>
        </div>
        {stage === "why" && <div className="choices">{round.reasons.map((text, index) => <button key={text} style={{ "--i": index } as CSSProperties} onClick={() => reason(index)}><i>{index + 1}</i>{text}</button>)}</div>}
        {done && <><p className="duel-why">{round.reasons[round.right]}</p><div className="actions"><button className="solid" onClick={() => begin(round.topic)}>Once more</button><button className="quiet" onClick={() => begin()}>Another topic</button><button className="quiet" onClick={() => setRound(null)}>All topics</button></div></>}
      </>}
    </section>
  );
}
