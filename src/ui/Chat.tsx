import { useEffect, useRef } from "react";
import { post } from "../api";
import type { ChatTurn } from "../api";

export function ChatLog({ turns, thinking }: { turns: ChatTurn[]; thinking: boolean }) {
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [turns, thinking]);
  return (
    <div className="chat-log" aria-live="polite">
      {!turns.length && <p className="empty">Nothing said yet. Type below or press the microphone.</p>}
      {turns.map((turn, index) => (
        <div key={`${turn.at}-${index}`} className={`turn ${turn.role}`}>
          <p>{turn.content}</p>
          <time>{new Date(turn.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</time>
        </div>
      ))}
      {thinking && <div className="turn assistant pending"><i /><i /><i /></div>}
      <div ref={end} />
    </div>
  );
}

export default function Chat({ turns, thinking }: { turns: ChatTurn[]; thinking: boolean }) {
  return (
    <div className="chat">
      <ChatLog turns={turns} thinking={thinking} />
      {turns.length > 0 && <button className="quiet" onClick={() => void post("conversation/clear")}>Clear chat</button>}
    </div>
  );
}
