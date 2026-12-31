import { useCallback, useEffect, useRef, useState } from "react";
import { get, post } from "./api";
import type { Answer, ChatTurn, Command, Settings } from "./api";
import { duoLines, looksAt } from "./hud/duo";
import { gaze } from "./scene/places";
import { isLight, light } from "./pace";
import type { Line, Who } from "./hud/duo";
import { useSpeech } from "./hud/useSpeech";
import { useVoiceInput } from "./hud/useVoiceInput";
import { rivalBus, voiceBus } from "./hud/voiceBus";
import type { VoiceState } from "./hud/types";
import { applyTheme, themeById } from "./themes";

export type Frame = { mime: string; data: string; label: "camera" | "screen" };

/** The settings, kept up to date when either window changes them. */
export function useSettings(first: Settings) {
  const [settings, setSettings] = useState(first);
  useEffect(() => window.desktop.onCommand((command) => { if (command.type === "settings") void get<Settings>("settings").then(setSettings); }), []);
  useEffect(() => { light.set(isLight(settings)); }, [settings]);
  useEffect(() => { applyTheme(themeById(settings.theme), settings.still); }, [settings.theme, settings.still]);
  return settings;
}

/** The chat log, shared by both windows. */
export function useConversation() {
  const [turns, setTurns] = useState<ChatTurn[]>([]);
  useEffect(() => {
    const load = () => { void get<ChatTurn[]>("conversation").then(setTurns); };
    load();
    return window.desktop.onCommand((command: Command) => { if (command.type === "conversation") load(); });
  }, []);
  return turns;
}

/** Everything both the dashboard and the companion need: ears, voice, and asking the model. */
export function useNokto(settings: Settings, onHeard: (text: string) => void) {
  const [activity, setActivity] = useState<"idle" | "thinking" | "speaking">("idle");
  const [caption, setCaption] = useState("");
  const [speaker, setSpeaker] = useState<Who>("nokto");
  const [heard, setHeard] = useState("");
  const heardTimer = useRef(0);
  const run = useRef(0);
  const work = useRef<AbortController | null>(null);
  const speech = useSpeech(settings);
  const transcribe = useCallback(async (audio: string) => (await post<{ text: string }>("transcribe", { audio })).text, []);
  const mic = useVoiceInput({
    onUtterance: (text) => {
      setHeard(text);
      window.clearTimeout(heardTimer.current);
      heardTimer.current = window.setTimeout(() => setHeard(""), 7000);
      onHeard(text);
    },
    paused: activity !== "idle",
    transcribe,
    deviceId: settings.micId,
    requireWake: settings.wake,
  });
  const voice: VoiceState = activity !== "idle" ? activity : mic.enabled ? "listening" : "idle";
  useEffect(() => {
    // While one of them speaks, the other one listens.
    voiceBus.mode = voice === "speaking" && speaker === "rival" ? "listening" : voice;
    rivalBus.mode = voice === "speaking" ? (speaker === "rival" ? "speaking" : "listening") : voice === "thinking" ? "thinking" : "idle";
    // Between their talks both of them wait for the user.
    if (voice !== "speaking") gaze.nokto = gaze.rival = "user";
    if (voice === "idle" || voice === "thinking") voiceBus.level = rivalBus.level = 0;
  }, [voice, speaker]);

  /** Starts an answer that arrives in pieces. Returns what to call each time it has grown. */
  const open = useCallback(() => {
    const mine = run.current;
    const aloud = settings.speak;
    setSpeaker("nokto");
    if (aloud) {
      speech.begin({
        onStart: () => { if (run.current === mine) setActivity("speaking"); },
        onEnd: () => { if (run.current === mine) setActivity("idle"); },
      });
    }
    return (text: string, done: boolean) => {
      if (run.current !== mine) return;
      setCaption(text);
      if (aloud) speech.feed(text, done);
      else if (done) setActivity("idle");
    };
  }, [settings.speak, speech.begin, speech.feed]);

  /**
   * Like `open`, for an answer that is made of turns. Each one starts when the one before it has been said, and when what
   * `onLine` began for it is finished as well.
   */
  const openLines = useCallback((parse: (script: string, done: boolean) => Line[], { after, onLine }: { after?: () => void; onLine?: (index: number) => Promise<void> } = {}) => {
    const mine = run.current;
    const aloud = settings.speak;
    let lines: Line[] = [], at = -1, finished = false, waiting = true;
    let held: Promise<void> = Promise.resolve();
    const tell = () => {
      const { text } = lines[at];
      const complete = finished || at < lines.length - 1;
      setCaption(text);
      if (aloud) speech.feed(text, complete);
      else if (complete && !waiting) { waiting = true; window.setTimeout(over, 1200 + text.length * 48); }
    };
    const over = () => void held.then(() => { waiting = true; next(); });
    const next = () => {
      if (run.current !== mine) return;
      if (at + 1 >= lines.length) { waiting = true; if (finished) { setActivity("idle"); if (after) { setCaption(""); after(); } } return; }
      at += 1;
      waiting = false;
      const { who, text } = lines[at], listener: Who = who === "nokto" ? "rival" : "nokto", two = lines.some((line) => line.who !== who);
      setSpeaker(who);
      gaze[who] = two || at > 0 ? looksAt(text, at, finished && at === lines.length - 1) : "user";
      // Whoever listens looks at the one who speaks.
      gaze[listener] = who === "rival" || two ? "other" : "user";
      held = onLine?.(at) ?? Promise.resolve();
      if (aloud) speech.begin({ who: lines[at].who, onStart: () => { if (run.current === mine) setActivity("speaking"); }, onEnd: over });
      else setActivity("speaking");
      tell();
    };
    return (script: string, done: boolean) => {
      if (run.current !== mine) return;
      lines = parse(script, done);
      finished = done;
      if (at < 0 || (waiting && aloud)) next(); else if (!waiting) tell();
    };
  }, [settings.speak, speech.begin, speech.feed]);
  const openDuo = useCallback((rival: string, after?: () => void) => openLines((script, done) => duoLines(script, rival, done), { after }), [openLines]);

  const interrupt = useCallback(() => { run.current += 1; work.current?.abort(); work.current = null; speech.cancel(); }, [speech.cancel]);

  /** Show a line as NOKTO's caption and say it aloud. */
  const say = useCallback((text: string) => { interrupt(); open()(text, true); }, [interrupt, open]);

  /** Plays a script that is already written. */
  const perform = useCallback((script: string, rival: string, after?: () => void) => { interrupt(); openDuo(rival, after)(script, true); }, [interrupt, openDuo]);

  /** Like `say`, and keeps the line in the chat log. */
  const announce = useCallback((text: string) => { void post("say", { text }); say(text); }, [say]);

  const think = useCallback(() => { interrupt(); setCaption(""); setActivity("thinking"); }, [interrupt]);
  const stop = useCallback(() => { interrupt(); setActivity("idle"); }, [interrupt]);
  const busy = activity !== "idle";
  // The Stop button and the Esc key reach both windows. The one that works stops.
  useEffect(() => window.desktop.onCommand((command) => {
    if (command.type === "stop" && busy) stop();
    // The other window has worked and speaks. This one only shows what it said.
    if (command.type === "said" && !busy) setCaption(command.text ?? "");
  }), [busy, stop]);

  /** Runs a request to the model and speaks the answer while it arrives. Whatever the user does next stops it. */
  const request = useCallback(async <T extends Partial<Answer>>(task: (onText: (text: string) => void, signal: AbortSignal) => Promise<T>, rival = "", opener?: () => ReturnType<typeof open>): Promise<T | null> => {
    think();
    const mine = run.current;
    const controller = work.current = new AbortController();
    const begin = () => (opener ? opener() : rival ? openDuo(rival) : open());
    let show: ReturnType<typeof open> | null = null;
    try {
      const answer = await task((text) => { if (run.current === mine) (show ??= begin())(text, false); }, controller.signal);
      if (run.current !== mine) return null;
      work.current = null;
      (show ?? begin())(answer.answer ?? "", true);
      return answer;
    } catch (error) {
      if (run.current === mine) { work.current = null; say(error instanceof Error ? error.message : "Something went wrong."); }
      return null;
    }
  }, [open, openDuo, say, think]);

  return { voice, activity, caption, speaker, heard, mic, openLines, say, perform, announce, think, stop, request };
}
