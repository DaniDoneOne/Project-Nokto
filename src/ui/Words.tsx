import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { CSSProperties, RefObject } from "react";
import { subtitle } from "../hud/speechText";
import { spoken } from "../hud/useSpeech";
import type { VoiceState } from "../hud/types";
import { feast, places } from "../scene/places";
import type { Who } from "../hud/duo";
import { flow, styled, toneOf } from "../fx/flow";
import Rim from "./Rim";
import { usePresence } from "./usePresence";

/** A word arrives as particles and leaves as particles. */
const wordOf = (element: HTMLElement | null) => {
  if (!element) return;
  const tone = toneOf(styled(element, "--a"));
  flow.word(element, "nokto", true, tone);
  return () => flow.word(element, "nokto", false, tone);
};
/** A few words at a time, each one appearing as it is said. The others already have their room, so that nothing moves aside. */
export function Words({ text, chars, limit }: { text: string; chars: number; limit?: number }) {
  const { start, said, line } = subtitle(text, chars, limit);
  let at = 0;
  return <p className="words" key={start}>{line.split(/(?<=\s)/).map((word, index) => {
    const heard = at < said.length;
    at += word.length;
    return heard ? <span key={index} ref={wordOf}>{word}</span> : <span key={`${index} later`} style={{ visibility: "hidden" }}>{word}</span>;
  })}</p>;
}

/** How far the answer has been said: by the voice, or at reading speed when NOKTO is silent. */
export function useSaid(text: string, aloud: boolean): number {
  const heard = spoken.use();
  const [read, setRead] = useState(0);
  useEffect(() => { if (!text) setRead(0); }, [text]);
  useEffect(() => {
    if (aloud || read >= text.length) return;
    const word = text.slice(read).match(/^\s*\S+/)?.[0] ?? text.slice(read);
    const timer = window.setTimeout(() => setRead(read + word.length), 90 + word.length * 32 + (/[.!?]$/.test(word) ? 350 : 0));
    return () => window.clearTimeout(timer);
  }, [aloud, read, text]);
  return aloud ? heard : Math.min(read, text.length);
}

const NOISE = "#%&/\\<>01=+*¦×÷";
/** The second AI has a bad connection: now and then a word of his breaks up for a moment. */
function useGlitch(box: RefObject<HTMLDivElement | null>, on: boolean) {
  useEffect(() => {
    if (!on || flow.calm) return;
    let timer = 0;
    const strike = () => {
      const words = [...(box.current?.querySelectorAll<HTMLElement>('.word:not([data-state="open"]) b') ?? [])], word = words[Math.floor(Math.random() * words.length)];
      timer = window.setTimeout(strike, 350 + Math.random() * 1300);
      if (!word || word.dataset.glitch !== undefined) return;
      const text = word.textContent ?? "";
      word.dataset.glitch = text;
      const swap = () => { word.textContent = [...text].map((letter) => (Math.random() < 0.3 ? NOISE[Math.floor(Math.random() * NOISE.length)] : letter)).join(""); };
      swap();
      window.setTimeout(swap, 60);
      window.setTimeout(() => { word.textContent = text; }, 120);
      window.setTimeout(() => { delete word.dataset.glitch; }, 230);
    };
    timer = window.setTimeout(strike, 700);
    return () => window.clearTimeout(timer);
  }, [box, on]);
}

/** He takes in what comes back to him: a small jump, like a swallow. */
const swallow = () => window.setTimeout(() => { feast.gulp = Math.max(feast.gulp, 0.3); }, 620);

/**
 * One line of what he says. The next word is already on its way while he says the one before it: its particles leave his
 * body in the way that this body moves (fx/flow.ts), gather in the shape of the letters, and turn into them when it is said.
 * At home the line lies on an orbit around him that turns with the words. Beside other things it is flat, to be easy to read.
 */
function Orbit({ line, said, who, flat, onReach }: { line: string; said: number; who: Who; flat: boolean; onReach: (reach: number, wide: number) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const words = line.split(/(?<=\s)/);
  let at = 0;
  const ends = words.map((word) => (at += word.length));
  const now = ends.findIndex((end) => said < end), current = now < 0 ? words.length - 1 : now;
  const [seats, setSeats] = useState<Array<{ x: number; angle: number }> | null>(null);
  useLayoutEffect(() => {
    const measure = () => {
      const widths = [...box.current!.querySelectorAll<HTMLElement>(".word")].map((word) => word.offsetWidth);
      const length = widths.reduce((sum, width) => sum + width, 0), reach = Math.max(places[who].r * 1.5, length / 1.35, 300);
      let from = -length / 2;
      onReach(reach, length);
      setSeats(widths.map((width) => { const x = from + width / 2; from += width; return { x, angle: (x / reach) * (180 / Math.PI) }; }));
    };
    measure();
    void document.fonts.ready.then(() => { if (box.current) measure(); });
  }, [line, who, flat, onReach]);
  const sent = useRef(0), count = said > 0 ? Math.min(words.length, current + 2) : 1;
  useLayoutEffect(() => {
    if (!seats) return;
    const all = box.current!.querySelectorAll<HTMLElement>(".word b"), tone = toneOf(styled(box.current!, who === "rival" ? "--rival" : "--a"));
    // Several at once only when a line is on show from the start.
    for (; sent.current < count; sent.current += 1) {
      const word = all[sent.current];
      if (!word) continue;
      // The ring is still turning. A new word is put where it will come to rest, and that is where its particles go.
      const { style } = word.parentElement!;
      style.transition = "none";
      flow.word(word, who, true, tone);
      style.transition = "";
    }
  }, [seats, count, who]);
  useLayoutEffect(() => {
    const element = box.current!, tone = toneOf(styled(element, who === "rival" ? "--rival" : "--a"));
    // Runs just before the line is taken out of the page, so the words are still where they were read.
    return () => { for (const word of element.querySelectorAll<HTMLElement>('.word:not([data-state="open"]) b')) flow.word(word, who, false, tone); if (who === "nokto") swallow(); };
  }, [who]);
  useGlitch(box, who === "rival");
  return (
    <div ref={box} className="orbit-line" style={{ "--turn": `${-(seats?.[current]?.angle ?? 0) * 0.5}deg` } as CSSProperties}>
      {words.map((word, index) => (
        <span key={index} className="word" data-state={index < current ? "said" : index === current && said > 0 ? "now" : said >= ends[index] ? "said" : "open"} style={{ "--at": `${seats?.[index]?.angle ?? 0}deg`, "--x": `${seats?.[index]?.x ?? 0}px` } as CSSProperties}><b>{word.trimEnd()}</b>{word.slice(word.trimEnd().length)}</span>
      ))}
    </div>
  );
}

/** The orbit and the line on it. */
function Subtitles({ text, chars, who, over, flat }: { text: string; chars: number; who: Who; over: boolean; flat: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const { start, said, line } = subtitle(text, chars, 46);
  const [reach, setSize] = useState({ reach: 400, wide: 400 }), setReach = useCallback((reach: number, wide: number) => setSize({ reach, wide }), []);
  const talking = !over && Boolean(line), { shown, leaving } = usePresence(talking ? who : null, 500);
  const size = useRef(0);
  size.current = reach.wide;
  useLayoutEffect(() => {
    if (!shown) return;
    let frame = 0;
    const follow = () => {
      const { x, y, r } = places[shown], element = box.current;
      if (element) {
        const mode = document.querySelector<HTMLElement>("main")?.dataset.mode, small = mode !== "home";
        // The board needs its room: there, the words run along its lower edge.
        const board = mode === "board" ? document.querySelector(".board")?.getBoundingClientRect() : undefined;
        const half = Math.min(window.innerWidth / 2 - 10, small ? size.current / 2 + 34 : 380);
        element.style.translate = board ? `${(board.left + board.width / 2).toFixed(1)}px ${(board.bottom + 32).toFixed(1)}px` : `${Math.min(window.innerWidth - half, Math.max(half, x)).toFixed(1)}px ${Math.min(window.innerHeight - 156, small ? Math.max(70, y - r - 58) : y + r * 1.12 + 34).toFixed(1)}px`;
      }
      frame = requestAnimationFrame(follow);
    };
    follow();
    return () => cancelAnimationFrame(frame);
  }, [shown]);
  if (!shown) return null;
  return (
    <div ref={box} className="orbits" data-who={shown} data-over={leaving || undefined} data-flat={flat || undefined} aria-hidden="true" style={{ "--reach": `${reach.reach}px`, "--wide": `${reach.wide}px` } as CSSProperties}>
      {!flat && <i className="track" />}
      {talking && <Orbit key={`${who}-${start}`} line={line} said={said.length} who={who} flat={flat} onReach={setReach} />}
    </div>
  );
}

/** An answer up to this long is read on the orbit alone. */
const SHORT = 110;

type Said = { who: Who; text: string };
/** What NOKTO says: word by word out of his body, and all of it in a small window beside him when it is long, to look back. */
export default function Speech({ text, voice, aloud, mode, who }: { text: string; voice: VoiceState; aloud: boolean; mode: string; who: Who }) {
  const said = useSaid(text, aloud);
  const [closed, setClosed] = useState(false);
  const [resting, setResting] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const mark = useRef<HTMLSpanElement>(null);
  const talking = Boolean(text) && (aloud ? voice === "speaking" : said < text.length);
  const waiting = aloud && voice === "thinking";
  // A lesson and a talk between two come in parts. They belong together until he has been quiet.
  const [parts, setParts] = useState<Said[]>([]);
  const quiet = useRef(true);
  useLayoutEffect(() => {
    setParts((old) => {
      if (!text) return [];
      const last = old[old.length - 1];
      if (last && last.who === who && text.startsWith(last.text)) return last.text === text ? old : [...old.slice(0, -1), { who, text }];
      return quiet.current ? [{ who, text }] : [...old, { who, text }];
    });
    if (!text || quiet.current) setClosed(false);
    quiet.current = false;
  }, [text, who]);
  useEffect(() => {
    if (voice === "speaking" || talking) return;
    const timer = window.setTimeout(() => { quiet.current = true; }, 400);
    return () => window.clearTimeout(timer);
  }, [voice, talking, text]);
  const long = parts.reduce((sum, part) => sum + part.text.length, 0) > SHORT;
  const side = usePresence(long && !closed ? parts : null);
  // The last words stay a moment longer, so that they can be read.
  useEffect(() => {
    if (talking) { setResting(true); return; }
    const timer = window.setTimeout(() => setResting(false), long ? 700 : 2600);
    return () => window.clearTimeout(timer);
  }, [talking, long]);
  // Only a wall of tiles needs the room again. Everywhere else it stays until the next question, or until it is closed.
  useEffect(() => {
    if (mode !== "wall" || !text || talking || waiting) return;
    const timer = window.setTimeout(() => setClosed(true), 40000);
    return () => window.clearTimeout(timer);
  }, [mode, talking, waiting, text]);
  useEffect(() => {
    if (box.current && mark.current && !box.current.matches(":hover")) box.current.scrollTo({ top: mark.current.offsetTop - box.current.clientHeight * 0.6, behavior: "smooth" });
  }, [said, parts]);
  return (
    <>
      <p className="caption" aria-live="polite">{text}</p>
      <Subtitles text={text} chars={talking ? said : text.length} who={who} flat={mode !== "home"} over={!text || (!talking && !resting) || (talking && said <= 0)} />
      {side.shown && (
        <aside className="transcript pop" data-leaving={side.leaving || undefined} aria-label="The whole answer">
          <Rim />
          <button className="panel-close" onClick={() => setClosed(true)} aria-label="Close the text" />
          <div ref={box}>{side.shown.map((part, index) => (
            <p key={index} data-who={part.who}>
              {talking && index === side.shown!.length - 1 ? <><span>{part.text.slice(0, said)}</span><span ref={mark} /><span className="unsaid">{part.text.slice(said)}</span></> : part.text}
            </p>
          ))}</div>
        </aside>
      )}
    </>
  );
}
