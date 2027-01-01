import { coaching, post, warning } from "../api";
import Rim from "./Rim";
import { usePresence } from "./usePresence";

const press = (what: "show" | "next" | "stop") => void post("coach", { press: what });

/** While they do something in a real program and NOKTO points, gives a hint, or only watches. */
export function Coaching() {
  const { shown: now, leaving } = usePresence(coaching.use());
  if (!now) return null;
  return (
    <section className="coach pop" role="status" data-how={now.how} data-leaving={leaving || undefined} data-solid>
      <Rim dense={0.7} />
      <h3>{now.skill}<small>{now.total ? `Step ${now.step} of ${now.total}` : `Step ${now.step}`}</small></h3>
      {now.total > 0 && <progress value={(now.step - 1) / now.total} aria-label={`${now.step - 1} of ${now.total} steps done`} />}
      <p>{now.text}</p>
      <div className="actions">
        {now.how !== "show" && !now.pointing && <button className="quiet" onClick={() => press("show")}>Show me</button>}
        <button className={now.pointing ? "quiet" : "solid"} onClick={() => press("next")}>{now.how === "alone" ? "I’m done" : "Next"}</button>
        <button className="quiet" onClick={() => press("stop")}>Stop</button>
      </div>
    </section>
  );
}

/** The guard has seen something. */
export function Warning() {
  const { shown: now, leaving } = usePresence(warning.use());
  if (!now) return null;
  const close = () => { warning.set(null); window.setTimeout(() => void post("window", { action: "warned" }), 400); };
  return (
    <section className="coach warning pop" role="alert" data-leaving={leaving || undefined} data-solid>
      <Rim dense={0.7} />
      <h3>Wait a moment</h3>
      <p>{now.text}</p>
      <div className="actions"><button className="solid" onClick={close}>Got it</button>{now.id !== "look" && <button className="quiet" onClick={() => { void post("guard/mute", { id: now.id }); close(); }}>Never warn about this</button>}</div>
    </section>
  );
}
