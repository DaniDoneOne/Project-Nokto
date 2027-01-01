import { useEffect, useState } from "react";
import type { CSSProperties } from "react";
import { approval, coaching, count, doing, plan, post, recording, warning } from "../api";
import type { Question } from "../api";
import Rim, { Decode } from "./Rim";
import { usePresence } from "./usePresence";

/** What NOKTO is doing in the browser or on the screen, with a way to stop him. */
export function Doing() {
  const now = doing.use();
  useEffect(() => window.desktop.onCommand((command) => {
    if (command.type === "doing") doing.set(command.text ?? "");
    if (command.type === "confirm") approval.set(JSON.parse(command.text ?? "null"));
    if (command.type === "plan") plan.set(JSON.parse(command.text ?? "null"));
    if (command.type === "recording") recording.set(JSON.parse(command.text ?? "null"));
    if (command.type === "coach") coaching.set(JSON.parse(command.text ?? "null"));
    if (command.type === "warn") warning.set(JSON.parse(command.text ?? "null"));
  }), []);
  const { shown, leaving } = usePresence(now || null);
  if (!shown) return null;
  return <div className="doing pop" role="status" data-leaving={leaving || undefined} data-solid><Rim dense={0.6} /><i className="pulse" /><span>{shown}</span><button className="quiet" onClick={() => void post("window", { action: "stop" })}>Stop <kbd>Esc</kbd></button></div>;
}

/** The steps of the job that NOKTO is working on. */
export function PlanList() {
  const now = plan.use();
  const { shown, leaving } = usePresence(now);
  if (!shown) return null;
  const current = shown.steps.findIndex(({ state }) => state === "open"), done = shown.steps.filter(({ state }) => state === "done" || state === "failed").length, team = shown.steps.some(({ who }) => who);
  return (
    <section className="plan pop" aria-label={team ? "The team" : "The plan"} data-team={team || undefined} data-leaving={leaving || undefined} data-solid>
      <Rim />
      <h3><Decode text={shown.title || "The plan"} /></h3>
      <ol>{shown.steps.map(({ text, state, who, note, model, tokens }, index) => (
        <li key={index} data-state={!team && state === "open" && index === current ? "now" : state} style={{ "--i": index } as CSSProperties}>
          {who && <b>{who}</b>}<span title={text}>{text}</span>
          {(note || tokens) && <small>{note || [model?.split("/").at(-1), `${count(tokens!)} tokens`].filter(Boolean).join(", ")}</small>}
        </li>
      ))}</ol>
      <progress value={done / shown.steps.length} aria-label={`${done} of ${shown.steps.length} steps done`} />
      {Boolean(shown.tokens) && <small>{count(shown.tokens!)} tokens so far, from {[...new Set(shown.steps.flatMap(({ model }) => model ?? []))].length || 1} AI {[...new Set(shown.steps.flatMap(({ model }) => model ?? []))].length > 1 ? "models" : "model"}</small>}
    </section>
  );
}

/** While NOKTO writes a guide of what you do. It says so all the time, because he sees the screen. */
export function Recording({ onStop }: { onStop: () => void }) {
  const { shown: now, leaving } = usePresence(recording.use());
  if (!now) return null;
  return (
    <div className="doing recording pop" role="status" data-leaving={leaving || undefined} data-solid>
      <Rim dense={0.6} /><i className="pulse" />
      <span>{now.steps ? `${now.steps}. ${now.last}` : `Watching your screen for “${now.title}”`}</span><button className="quiet" onClick={onStop}>Finish</button>
    </div>
  );
}

function Card({ question }: { question: Question }) {
  const [text, setText] = useState("");
  const { id, lines, choices, steps } = question;
  const answer = (yes: boolean, words = "") => { approval.set(null); void post("allow", { id, yes, text: words }); };
  const own = (label: string, yes: boolean) => (
    <form className="own" onSubmit={(event) => { event.preventDefault(); if (text.trim()) answer(yes, text.trim()); }}>
      <input value={text} onChange={(event) => setText(event.target.value)} placeholder={label} aria-label={label} maxLength={1000} />{text.trim() && <button className="solid">Send</button>}
    </form>
  );
  if (choices?.length) return (
    <>
      <h3><Decode text={lines[0]} /></h3>
      <div className="choices">{choices.map((choice, index) => <button key={choice} style={{ "--i": index } as CSSProperties} onClick={() => answer(true, choice)}><i>{index + 1}</i>{choice}</button>)}</div>
      {own("Or say it in your own words", true)}
    </>
  );
  if (steps?.length) return (
    <>
      <h3><Decode text={lines[0]} /></h3>
      <ol>{steps.map((step, index) => <li key={index} style={{ "--i": index } as CSSProperties}>{step}</li>)}</ol>
      <div className="actions"><button className="solid" onClick={() => answer(true)}>Go ahead</button><button className="quiet" onClick={() => answer(false)}>Cancel</button></div>
      {own("Change something", false)}
    </>
  );
  return (
    <>
      <h3><Decode text={lines.length > 1 ? `NOKTO wants to do ${lines.length} things` : "NOKTO asks first"} /></h3>
      <ul>{lines.map((line, index) => <li key={index} style={{ "--i": index } as CSSProperties}>{line}</li>)}</ul>
      <div className="actions">
        <button className="solid" onClick={() => answer(true)}>{lines.length > 1 ? "Allow all" : "Allow"}</button>
        <button className="quiet" onClick={() => answer(false)}>Don’t allow</button>
      </div>
    </>
  );
}

/** NOKTO needs an answer. It waits here for a click: neither speech nor a stray Enter counts as a yes to something risky. */
export function Approval() {
  const { shown: question, leaving } = usePresence(approval.use());
  if (!question) return null;
  const kind = question.choices?.length ? "NOKTO asks you something" : question.steps?.length ? "NOKTO shows you his plan" : "NOKTO asks for your permission";
  return <section key={question.id} className="approval pop" role="alertdialog" aria-label={kind} data-kind={question.choices?.length ? "choice" : question.steps?.length ? "plan" : "allow"} data-leaving={leaving || undefined} data-solid><Rim /><Card question={question} /></section>;
}

/** What NOKTO has just made on this PC. */
export function MadeFiles({ files, onClose }: { files: string[]; onClose: () => void }) {
  const [problem, setProblem] = useState("");
  const { shown, leaving } = usePresence(files.length ? files : null);
  const reveal = (path: string, folder: boolean) => { setProblem(""); post("reveal", { path, folder }).catch((error: Error) => setProblem(error.message)); };
  if (!shown) return null;
  return (
    <section className="made pop" aria-label="New files" data-leaving={leaving || undefined} data-solid>
      <Rim />
      {shown.slice(-4).map((path, index) => {
        const name = path.split(/[\\/]/).at(-1)!, kind = name.includes(".") ? name.split(".").at(-1)! : "file";
        return <div key={path} style={{ "--i": index } as CSSProperties}><i className="sheet" data-kind={kind.slice(0, 4)} /><b title={path}><Decode text={name} /></b><button className="quiet" onClick={() => reveal(path, false)}>Open</button><button className="quiet" onClick={() => reveal(path, true)}>Show in folder</button></div>;
      })}
      {shown.length > 4 && <p>and {shown.length - 4} more</p>}
      {problem && <p role="alert">{problem}</p>}
      <button className="panel-close" onClick={onClose} aria-label="Hide the new files" />
    </section>
  );
}
