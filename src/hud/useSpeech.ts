import { useCallback, useEffect, useRef } from "react";
import { speech } from "../api";
import { nextCut, wordAt } from "./speechText";
import { createStore } from "./store";
import type { Who } from "./duo";
import { rivalBus, voiceBus } from "./voiceBus";
import type { VoiceBus } from "./voiceBus";

const FEMALE_VOICE_NAMES = ["samantha", "zira", "aria", "jenny", "michelle", "susan", "karen", "victoria", "hazel", "sonia", "libby", "natasha", "ava", "allison", "joanna", "kendra", "kimberly", "salli", "ivy", "google uk english female", "google us english"];

/** The natural voices, saved as "kokoro:<id>". An empty choice means the first one. */
export const NATURAL_VOICES = [
  { id: "af_heart", name: "Heart, American woman" }, { id: "af_bella", name: "Bella, American woman" }, { id: "bf_emma", name: "Emma, British woman" },
  { id: "bm_george", name: "George, British man" }, { id: "am_michael", name: "Michael, American man" }, { id: "am_fenrir", name: "Fenrir, American man" },
];

/** How many characters of the current answer have been spoken, for the subtitles. Moves a word at a time. */
export const spoken = createStore(0);

type Handlers = { onStart: () => void; onEnd: () => void; who?: Who };
/** A piece of the answer. `from` and `to` are its time on the audio clock, once that is known. */
type Piece = { text: string; offset: number; from: number; to: number };
type Run = Handlers & {
  bus: VoiceBus;
  text: string; queued: number; done: boolean; started: number; pieces: Piece[]; waiting: number;
  natural: boolean; fetching: boolean; todo: Piece[];
  /** The Windows voice reports words itself; when it does not, they are guessed. */
  beats: boolean; lastBeat: number; chars: number;
};
type Audio = { context: AudioContext; meter: AnalyserNode; samples: Float32Array<ArrayBuffer>; playing: Set<AudioBufferSourceNode>; free: number };

const chooseVoice = (wanted: string, lang: string) => {
  const voices = window.speechSynthesis.getVoices();
  const own = voices.filter((voice) => voice.lang.toLowerCase().startsWith(lang.slice(0, 2).toLowerCase()));
  const candidates = own.length ? own : voices;
  return voices.find((voice) => voice.voiceURI === wanted)
    ?? FEMALE_VOICE_NAMES.map((name) => candidates.find((voice) => voice.name.toLowerCase().includes(name))).find(Boolean)
    ?? candidates[0] ?? null;
};
/** The natural voice only knows English sounds, so other scripts go to Windows. */
const isLatin = (text: string) => !/[\u0370-\u1cff\u3000-\u9fff\uac00-\ud7af]/.test(text);
const SENTENCE_PAUSE = 0.16;
/** The second AI speaks lower and slower: its sound is played at this rate. */
const DEEP = 0.9;
/** Without a choice he gets one that is not NOKTO's. */
const voiceOf = (who: Who | undefined, own: string, rival: string) => (who !== "rival" ? own : rival || (own.endsWith("bm_george") ? "kokoro:am_fenrir" : "kokoro:bm_george"));

/**
 * NOKTO's voice. An answer is spoken sentence by sentence while the rest of it is still being written: `begin`, then
 * `feed` the whole text so far each time it grows. The natural voice arrives as sound, so its real loudness moves the
 * core. The Windows voice cannot be measured, so for that one syllable-rate motion stands in.
 */
export function useSpeech({ voice, rivalVoice, rate, naturalReady }: { voice: string; rivalVoice: string; rate: number; naturalReady: boolean }) {
  const frame = useRef(0);
  const current = useRef<Run | null>(null);
  const audio = useRef<Audio | null>(null);

  const settle = useCallback(() => {
    cancelAnimationFrame(frame.current);
    const step = () => {
      let loud = false;
      for (const bus of [voiceBus, rivalBus]) { bus.level *= 0.86; if (bus.level < 0.015) bus.level = 0; else loud = true; }
      if (loud) frame.current = requestAnimationFrame(step);
    };
    step();
  }, []);

  const hush = useCallback(() => {
    window.speechSynthesis.cancel();
    if (!audio.current) return;
    for (const source of audio.current.playing) { source.onended = null; source.stop(); }
    audio.current.playing.clear();
    audio.current.free = 0;
  }, []);

  const cancel = useCallback(() => {
    if (!current.current) return;
    current.current = null;
    hush();
    settle();
  }, [hush, settle]);

  const begin = useCallback((handlers: Handlers) => {
    hush();
    const wanted = voiceOf(handlers.who, voice, rivalVoice);
    current.current = {
      ...handlers, bus: handlers.who === "rival" ? rivalBus : voiceBus, text: "", queued: 0, done: false, started: 0, pieces: [], waiting: 0, natural: naturalReady && (!wanted || wanted.startsWith("kokoro:")),
      fetching: false, todo: [], beats: false, lastBeat: 0, chars: 0,
    };
    spoken.set(0);
  }, [hush, naturalReady, rivalVoice, voice]);

  const feed = useCallback((text: string, done: boolean) => {
    const run = current.current;
    if (!run) return;
    run.text = text;
    run.done = done;
    const wanted = voiceOf(run.who, voice, rivalVoice);
    const alive = () => current.current === run;
    const show = (chars: number) => { run.chars = Math.max(run.chars, chars); spoken.set(Math.floor(run.chars)); };

    const finishPiece = (piece: Piece) => {
      if (!alive()) return;
      run.waiting -= 1;
      show(piece.offset + piece.text.length);
      endWhenDone();
    };
    const endWhenDone = () => {
      if (!alive() || !run.done || run.waiting || run.queued < run.text.length) return;
      current.current = null;
      spoken.set(run.text.length);
      settle();
      run.onEnd();
    };
    const start = () => {
      if (!alive() || run.started) return;
      run.started = performance.now();
      run.onStart();
      cancelAnimationFrame(frame.current);
      let nextBeat = 0;
      const tick = (now: number) => {
        if (!alive()) return;
        let target = 0.06;
        const clock = audio.current?.context.currentTime ?? 0;
        const playing = run.pieces.find((piece) => piece.to && clock >= piece.from && clock < piece.to);
        if (playing) {
          show(playing.offset + wordAt(playing.text, (clock - playing.from) / (playing.to - playing.from)));
          const { meter, samples } = audio.current!;
          meter.getFloatTimeDomainData(samples);
          target = Math.min(1, Math.sqrt(samples.reduce((sum, sample) => sum + sample * sample, 0) / samples.length) * 6);
        } else if (!run.natural && run.waiting) {
          if (!run.beats && now >= nextBeat) {
            run.lastBeat = now;
            nextBeat = now + 230 + Math.random() * 190;
            const word = run.text.slice(Math.floor(run.chars)).match(/^\s*\S+/)?.[0].length ?? 0;
            show(Math.min(run.queued, run.chars + word));
          }
          const t = (now - run.started) / 1000;
          const syllables = 0.5 + 0.5 * Math.sin(t * 11.3) * Math.sin(t * 4.1 + 1);
          target = Math.min(1, 0.2 + 0.36 * syllables + 0.46 * Math.exp(-(now - run.lastBeat) / 140));
        }
        run.bus.level += (target - run.bus.level) * 0.38;
        frame.current = requestAnimationFrame(tick);
      };
      frame.current = requestAnimationFrame(tick);
    };

    const sayWithWindows = (piece: Piece) => {
      const utterance = new SpeechSynthesisUtterance(piece.text);
      utterance.lang = navigator.language || "en-US";
      utterance.rate = rate;
      utterance.voice = chooseVoice(wanted, utterance.lang);
      if (run.who === "rival") utterance.pitch = 0.4;
      utterance.onstart = start;
      utterance.onboundary = (event) => {
        if (!alive() || event.name === "sentence") return;
        run.beats = true;
        run.lastBeat = performance.now();
        show(Math.min(piece.offset + piece.text.length, piece.offset + event.charIndex + (event.charLength || 4)));
      };
      utterance.onend = utterance.onerror = () => finishPiece(piece);
      window.speechSynthesis.speak(utterance);
      // Some engines never report a start. Do not leave the interface frozen in "thinking".
      if (!run.started) window.setTimeout(start, 1400);
    };

    const play = async (piece: Piece) => {
      const deep = run.who === "rival" ? DEEP : 1;
      const sound = await speech(piece.text, wanted.replace("kokoro:", ""), rate);
      if (!alive()) return;
      if (!sound.length) { finishPiece(piece); return; }
      if (!audio.current) {
        const context = new AudioContext();
        const meter = context.createAnalyser();
        meter.fftSize = 1024;
        meter.connect(context.destination);
        audio.current = { context, meter, samples: new Float32Array(1024), playing: new Set(), free: 0 };
      }
      const { context, meter, playing } = audio.current;
      if (context.state === "suspended") await context.resume();
      if (!alive()) return;
      const buffer = context.createBuffer(1, sound.length, 24000);
      buffer.copyToChannel(Float32Array.from(sound, (sample) => sample / 32768), 0);
      const source = new AudioBufferSourceNode(context, { buffer, playbackRate: deep });
      source.connect(meter);
      // Pieces line up on the audio clock, so there is no gap and no overlap between sentences.
      piece.from = Math.max(context.currentTime + 0.03, audio.current.free);
      piece.to = piece.from + buffer.duration / deep;
      audio.current.free = piece.to + (/[.!?…]["'”’)]*\s*$/.test(piece.text) ? SENTENCE_PAUSE : 0.05);
      playing.add(source);
      source.onended = () => { playing.delete(source); finishPiece(piece); };
      source.start(piece.from);
      start();
    };

    /** One sentence is made at a time, the next while this one plays. */
    const pump = async () => {
      if (run.fetching) return;
      run.fetching = true;
      for (let piece = run.todo.shift(); piece && alive(); piece = run.todo.shift()) {
        if (run.natural && isLatin(piece.text)) {
          try { await play(piece); continue; } catch (error) { console.warn("The natural voice failed, so Windows speaks:", error); run.natural = false; }
        }
        run.natural = false;
        // Let the natural voice finish what it has already begun.
        const left = audio.current ? audio.current.free - audio.current.context.currentTime : 0;
        if (left > 0) await new Promise((resolve) => setTimeout(resolve, left * 1000));
        if (alive()) sayWithWindows(piece);
      }
      run.fetching = false;
    };

    for (let cut = nextCut(text, run.queued, done); cut > 0; cut = nextCut(text, run.queued, done)) {
      const piece: Piece = { text: text.slice(run.queued, cut), offset: run.queued, from: 0, to: 0 };
      run.queued = cut;
      if (!piece.text.trim()) continue;
      run.pieces.push(piece);
      run.todo.push(piece);
      run.waiting += 1;
    }
    void pump();
    endWhenDone();
  }, [rate, rivalVoice, settle, voice]);

  // Asking early makes the engine load its voices before the first answer.
  useEffect(() => { window.speechSynthesis.getVoices(); }, []);
  useEffect(() => () => { cancel(); void audio.current?.context.close(); audio.current = null; }, [cancel]);

  return { begin, feed, cancel };
}
