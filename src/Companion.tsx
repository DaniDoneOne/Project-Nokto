import { Canvas } from "@react-three/fiber";
import { useEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties } from "react";
import { coaching, post, stream } from "./api";
import type { Answer, Settings } from "./api";
import { isHologramIntent } from "./hologram";
import { invited } from "./hud/duo";
import { boardWish } from "./board";
import { duelWish } from "./duel";
import { Coaching, Warning } from "./ui/Coaching";
import { isDemoIntent, isGuideWish, isPcTask, isResearchIntent, recordWish, uiCommand, visionIntent } from "./hud/intents";
import { spoken } from "./hud/useSpeech";
import Core from "./scene/Core";
import { bodyOf } from "./themes";
import { Approval, Doing, MadeFiles, PlanList, Recording } from "./ui/Approval";
import Icon from "./ui/Icon";
import type { IconName } from "./ui/Icon";
import { FlowLayer } from "./ui/Rim";
import { AttachButton, Chips, useFiles } from "./ui/Files";
import type { Attachment } from "./ui/Files";
import { Words, useSaid } from "./ui/Words";
import { flow } from "./fx/flow";
import { light as lightly } from "./pace";
import { Drive } from "./scene/Scene";
import { places } from "./scene/places";
import { usePresence } from "./ui/usePresence";
import { useNokto, useSettings } from "./useNokto";

const WATCH_EVERY = 30000;
/** The few words that are being said now, or read when he is silent. A long answer never stands there in full: that is in the chat. */
function Subtitle({ text, speaking, silent }: { text: string; speaking: boolean; silent: boolean }) {
  const heard = spoken.use(), read = useSaid(text, false), said = speaking ? heard : silent ? read : text.length;
  return said ? <Words text={text} chars={said} limit={58} /> : <Dots />;
}
const Dots = () => <span className="dots"><i /><i /><i /></span>;

type Node = { id: string; label: string; icon: IconName; on?: boolean; run: () => void };

/** NOKTO as a small figure on the desktop: click for its buttons, drag to move, answers appear in a bubble above it. */
export default function Companion({ initial }: { initial: Settings }) {
  const settings = useSettings(initial), light = lightly.use();
  const look = useMemo(() => bodyOf(settings, "nokto"), [settings]);
  const bodies = useMemo(() => ({ nokto: look.core, rival: look.core }), [look]);
  const [open, setOpen] = useState(false);
  const [chatting, setChatting] = useState(false);
  const [watching, setWatching] = useState(false);
  const [draft, setDraft] = useState("");
  const [asked, setAsked] = useState("");
  const [files, setFiles] = useState<string[]>([]);
  const [visible, setVisible] = useState(true);
  const [faded, setFaded] = useState(false);
  const input = useRef<HTMLTextAreaElement>(null);
  const handle = useRef<(text: string) => void>(() => undefined);
  const nokto = useNokto(settings, (text) => handle.current(text));
  const { voice, mic } = nokto;

  const dashboard = (prompt?: string) => void post("window", { action: "dashboard", prompt });
  const send = async (raw: string, brought: Attachment[] = []) => {
    const prompt = raw.trim() || (brought.length ? "Look at this and help me with it." : "");
    if (!prompt || nokto.activity === "thinking") return;
    if (brought.length) {
      setAsked(prompt); setFiles([]);
      const answer = await nokto.request((onText, signal) => stream<Answer>("agent/ask", { message: prompt, files: brought, task: isPcTask(prompt) }, signal, onText));
      if (answer?.files?.length) setFiles(answer.files);
      return;
    }
    // Anything that needs room opens the dashboard and carries on there.
    const guide = recordWish(prompt);
    if (guide !== null) {
      setAsked(prompt);
      if (!guide) { await finishRecord(); return; }
      try { await post("record", { start: true, title: guide === "Guide" ? `Guide ${new Date().toLocaleDateString([], { day: "numeric", month: "long" })}` : guide }); nokto.say("I am watching. Press Finish when you are done."); } catch (error) { nokto.say((error as Error).message); }
      return;
    }
    const show = isGuideWish(prompt), task = show || isPcTask(prompt);
    if (duelWish(prompt) !== null || (!show && boardWish(prompt) !== null) || uiCommand(prompt) || (!task && (isDemoIntent(prompt) || isResearchIntent(prompt) || isHologramIntent(prompt) || invited(prompt)))) { dashboard(prompt); return; }
    const vision = task ? null : visionIntent(prompt);
    if (vision?.camera) { dashboard(prompt); return; }
    setAsked(prompt);
    setFiles([]);
    const answer = await nokto.request((onText, signal) => stream<Answer>(vision && !vision.weak ? "look" : "agent/ask", { message: prompt, task }, signal, onText));
    if (answer?.files?.length) setFiles(answer.files);
    if (answer?.document) await post("record", { start: true, title: answer.document }).catch((error: Error) => nokto.say(error.message));
  };
  const attached = useFiles(nokto.say);
  const finishRecord = async () => { const answer = await nokto.request((onText, signal) => stream<Answer>("record", {}, signal, onText)); if (answer?.files?.length) setFiles(answer.files); };
  handle.current = (text) => { void send(text); };

  // While watching, look again every half minute. The core stays quiet when nothing changed or nothing is worth saying.
  const idle = useRef(true);
  idle.current = nokto.activity === "idle" && !(mic.enabled && mic.phase !== "listening");
  const { say, request } = nokto;
  useEffect(() => {
    if (!watching) return;
    setAsked("");
    void request((onText, signal) => stream<Answer>("look", {}, signal, onText));
    const stop = new AbortController();
    const timer = window.setInterval(() => {
      if (!idle.current) return;
      stream<Answer>("look", { auto: true }, stop.signal).then(({ answer }) => { if (answer && idle.current) say(answer); }, () => undefined);
    }, WATCH_EVERY);
    return () => { window.clearInterval(timer); stop.abort(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [watching]);

  const talk = () => { if (nokto.activity === "speaking") nokto.stop(); else mic.toggle(); };
  const latest = useRef({ talk, stopMic: mic.stop, startMic: mic.start });
  latest.current = { talk, stopMic: mic.stop, startMic: mic.start };
  useEffect(() => window.desktop.onCommand((command) => {
    if (command.type === "hidden") { setVisible(false); setOpen(false); setChatting(false); setWatching(false); latest.current.stopMic(); }
    if (command.type === "shown") setVisible(true);
    if (command.type === "talk") latest.current.talk();
    // The mouse, wherever it is on the desktop, so that he can look at it.
    if (command.type === "pointer") { const [x, y] = command.text!.split(",").map(Number); flow.pointer = { x, y }; }
  }), []);

  // The bubble leaves some time after NOKTO finished.
  useEffect(() => {
    setFaded(false);
    if (!nokto.caption || voice === "speaking" || voice === "thinking") return;
    const timer = window.setTimeout(() => setFaded(true), 9000 + nokto.caption.length * 45);
    return () => window.clearTimeout(timer);
  }, [nokto.caption, voice]);

  // Clicks pass through every empty part of this window to the program behind it.
  useEffect(() => {
    let solid: boolean | null = null;
    const check = (event: MouseEvent) => {
      const next = Boolean((event.target as HTMLElement).closest?.("[data-solid]"));
      if (next !== solid) { solid = next; void post("window", { action: "solid", on: next }); }
    };
    const leave = () => { if (solid !== false) { solid = false; void post("window", { action: "solid", on: false }); } };
    window.addEventListener("mousemove", check);
    document.documentElement.addEventListener("mouseleave", leave);
    leave();
    return () => { window.removeEventListener("mousemove", check); document.documentElement.removeEventListener("mouseleave", leave); };
  }, []);

  // Where he is, for the particles that come out of him and go back in.
  const body = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const measure = () => { const { left, top, width } = body.current!.getBoundingClientRect(); Object.assign(places.nokto, { x: left + width / 2, y: top + width / 2, r: width * 0.4 }); };
    measure();
    const timer = window.setInterval(measure, 250);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => { if (chatting) input.current?.focus(); }, [chatting]);
  const nodes: Node[] = [
    { id: "dashboard", label: "Dashboard", icon: "dashboard", run: () => dashboard() },
    { id: "speak", label: mic.enabled ? "Stop listening" : "Speak", icon: "mic", on: mic.enabled, run: talk },
    { id: "chat", label: "Chat", icon: "chat", on: chatting, run: () => setChatting(!chatting) },
    { id: "watch", label: watching ? "Stop watching" : "Watch screen", icon: "eye", on: watching, run: () => setWatching(!watching) },
    { id: "research", label: "Research", icon: "research", run: () => { setDraft("Research "); setChatting(true); } },
    { id: "quit", label: "Quit", icon: "quit", run: () => void post("window", { action: "quit" }) },
  ];

  const press = useRef({ x: 0, y: 0, moved: false });
  const problem = mic.error || (mic.silent ? "No sound is coming from this microphone. Choose another in Settings, Voice." : "");
  const line = problem || nokto.caption;
  const waiting = voice === "thinking" && (!line || settings.speak);
  // While he guides, his card says everything.
  const guided = coaching.use() !== null;
  const bubble = usePresence((waiting || (line && !faded)) && !guided ? line : null, 260);
  const chat = usePresence(chatting ? true : null, 260);
  const question = usePresence((mic.enabled && voice !== "speaking" && nokto.heard) || (waiting && asked) || null, 260);
  const spokenNow = voice === "speaking" && settings.speak && !problem;

  return (
    <main className="companion" data-voice={voice} data-open={open} data-chatting={chatting}>
      <FlowLayer calm={settings.still} bodies={bodies} solid />
      <div className="above">
        {question.shown && <p className="heard" data-leaving={question.leaving || undefined}>{question.shown}</p>}
        {bubble.shown !== null && (
          <div className="bubble" data-solid data-leaving={bubble.leaving || undefined} data-speaking={spokenNow || undefined} aria-live="polite">
            {waiting ? <Dots /> : problem ? <p>{problem}</p> : <Subtitle text={bubble.shown} speaking={spokenNow} silent={!settings.speak} />}
          </div>
        )}
        <PlanList />
        <Recording onStop={() => void finishRecord()} />
        <Doing />
        <Coaching />
        <Warning />
        <Approval />
        <MadeFiles files={files} onClose={() => setFiles([])} />
        {chat.shown && (
          <form className="mini-chat" data-solid data-leaving={chat.leaving || undefined} onPaste={attached.onPaste} onDrop={attached.onDrop} onDragOver={attached.onDragOver}
            onSubmit={(event) => { event.preventDefault(); if (nokto.activity === "thinking" || (!draft.trim() && !attached.held.length)) return; void send(draft, attached.take()); setDraft(""); }}>
            <Chips files={attached} /><AttachButton files={attached} size={17} />
            <button type="button" className="mic" onClick={talk} aria-pressed={mic.enabled} aria-label={voice === "speaking" ? "Stop speaking" : "Microphone"}><Icon name={voice === "speaking" ? "stop" : "mic"} size={17} /></button>
            <textarea
              ref={input} rows={1} value={draft} onChange={(event) => setDraft(event.target.value)} placeholder="Message NOKTO" aria-label="Message NOKTO" maxLength={16000}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); event.currentTarget.form?.requestSubmit(); }
                if (event.key === "Escape") setChatting(false);
              }}
            />
            <button className="send" aria-label="Send" disabled={!draft.trim() && !attached.held.length}><Icon name="send" size={17} /></button>
          </form>
        )}
      </div>
      <div className="figure">
        {nodes.map((node, index) => (
          <button key={node.id} className={`orbit${node.on ? " on" : ""}`} data-solid={open || undefined} tabIndex={open ? 0 : -1} aria-hidden={!open} aria-pressed={node.on}
            style={{ "--angle": `${-90 + (index - (nodes.length - 1) / 2) * (360 / nodes.length)}deg`, "--i": index } as CSSProperties}
            onClick={() => { setOpen(false); node.run(); }}><Icon name={node.icon} size={19} /><span>{node.label}</span></button>
        ))}
        <button
          ref={body} className="body" data-solid aria-label="NOKTO" aria-expanded={open}
          onPointerDown={(event) => {
            if (event.button !== 0) return;
            event.currentTarget.setPointerCapture(event.pointerId);
            press.current = { x: event.screenX, y: event.screenY, moved: false };
          }}
          onPointerMove={(event) => {
            const start = press.current;
            if (!(event.buttons & 1) || start.moved || Math.hypot(event.screenX - start.x, event.screenY - start.y) < 5) return;
            start.moved = true;
            void post("window", { action: "drag-start" });
          }}
          onLostPointerCapture={() => { if (press.current.moved) void post("window", { action: "drag-end" }); }}
          onClick={() => { if (!press.current.moved) setOpen(!open); }}
        >
          <i className="halo" aria-hidden="true" />
          <Canvas key={light ? "light" : "full"} style={{ pointerEvents: "none" }} camera={{ position: [0, 0, 9], fov: 34 }} dpr={light ? 1 : [1, 1.5]} frameloop="never" gl={{ alpha: true, antialias: !light, powerPreference: "low-power" }}>
            <Drive paused={!visible} />
            <Core look={look} calm={settings.still} compact />
          </Canvas>
        </button>
        {watching && <span className="watching" role="status">Watching your screen</span>}
      </div>
    </main>
  );
}
