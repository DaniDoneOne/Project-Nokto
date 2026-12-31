
import { useCallback, useEffect, useRef, useState } from "react";
import { named } from "./intents";
import { createStore } from "./store";
import { voiceBus } from "./voiceBus";

const WAKE_WORD = /\bnokto\b/i;
const AWAKE_WINDOW_MS = 25000;
const FLOOR_DB = -60;

// Voice activity detection
const FRAME_MS = 66;
const SPEECH_FRAMES = 2; // about 130 ms above the threshold starts an utterance
const SILENCE_MS = 700; // this much quiet ends it
const MIN_SPEECH_MS = 280;
const MAX_UTTERANCE_MS = 24000;
const PREROLL_CHUNKS = 7; // about 0.6 s of audio kept from before speech was detected
const TARGET_RATE = 16000;

export type Meter = { level: number; peak: number };
export const micMeter = createStore<Meter>({ level: FLOOR_DB, peak: FLOOR_DB });
export type VoicePhase = "idle" | "listening" | "hearing" | "transcribing";

/** Mono 16 kHz, 16-bit WAV from raw microphone chunks. The AI provider can read it. */
function encodeWav(chunks: Float32Array[], sampleRate: number): string {
  let length = 0;
  for (const chunk of chunks) length += chunk.length;
  const ratio = sampleRate / TARGET_RATE;
  const outLength = Math.max(1, Math.floor(length / ratio));
  const merged = new Float32Array(length);
  let offset = 0;
  for (const chunk of chunks) { merged.set(chunk, offset); offset += chunk.length; }
  const pcm = new Int16Array(outLength);
  for (let index = 0; index < outLength; index += 1) {
    const start = Math.floor(index * ratio);
    const end = Math.min(length, Math.max(start + 1, Math.floor((index + 1) * ratio)));
    let sum = 0;
    for (let cursor = start; cursor < end; cursor += 1) sum += merged[cursor];
    const sample = Math.max(-1, Math.min(1, sum / (end - start)));
    pcm[index] = sample < 0 ? sample * 0x8000 : sample * 0x7fff;
  }
  const bytes = new Uint8Array(44 + pcm.length * 2);
  const view = new DataView(bytes.buffer);
  const text = (position: number, value: string) => { for (let i = 0; i < value.length; i += 1) view.setUint8(position + i, value.charCodeAt(i)); };
  text(0, "RIFF"); view.setUint32(4, 36 + pcm.length * 2, true); text(8, "WAVE"); text(12, "fmt ");
  view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
  view.setUint32(24, TARGET_RATE, true); view.setUint32(28, TARGET_RATE * 2, true);
  view.setUint16(32, 2, true); view.setUint16(34, 16, true); text(36, "data"); view.setUint32(40, pcm.length * 2, true);
  for (let index = 0; index < pcm.length; index += 1) view.setInt16(44 + index * 2, pcm[index], true);
  let binary = "";
  for (let index = 0; index < bytes.length; index += 0x8000) binary += String.fromCharCode(...bytes.subarray(index, index + 0x8000));
  return btoa(binary);
}

/**
 * Microphone input for NOKTO.
 *
 * - A live dB meter and a voice-activity detector decide when you start and stop talking.
 * - The recorded utterance is transcribed about one second after you stop talking. (The browser speech API needs
 *   Google's own Chrome, so it does not work inside a desktop app.)
 * - By default everything you say goes to NOKTO. Turn on the wake word to require "Hey Nokto".
 */
export function useVoiceInput({ onUtterance, paused, transcribe, deviceId, requireWake }: {
  onUtterance: (text: string) => void;
  paused: boolean;
  transcribe: (audioBase64: string) => Promise<string>;
  deviceId: string;
  requireWake: boolean;
}) {
  const [enabled, setEnabled] = useState(false);
  const [phase, setPhase] = useState<VoicePhase>("idle");
  const [awake, setAwake] = useState(false);
  const [error, setError] = useState("");
  const [silent, setSilent] = useState(false);

  const streamRef = useRef<MediaStream | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const timerRef = useRef<number | null>(null);
  const wantedRef = useRef(false);
  const pausedRef = useRef(paused);
  const awakeUntilRef = useRef(0);
  const onUtteranceRef = useRef(onUtterance);
  const transcribeRef = useRef(transcribe);
  const meterRef = useRef<Meter>({ level: FLOOR_DB, peak: FLOOR_DB });
  const requireWakeRef = useRef(requireWake);
  const phaseRef = useRef<VoicePhase>("idle");

  // Voice activity state
  const noiseRef = useRef(-54);
  const voicedFramesRef = useRef(0);
  const inSpeechRef = useRef(false);
  const speechStartRef = useRef(0);
  const lastVoiceRef = useRef(0);
  const holdoffRef = useRef(0);
  const prerollRef = useRef<Float32Array[]>([]);
  const utteranceRef = useRef<Float32Array[]>([]);
  const sampleRateRef = useRef(48000);

  useEffect(() => { onUtteranceRef.current = onUtterance; }, [onUtterance]);
  useEffect(() => { transcribeRef.current = transcribe; }, [transcribe]);

  useEffect(() => {
    requireWakeRef.current = requireWake;
    if (requireWake) awakeUntilRef.current = Date.now() + AWAKE_WINDOW_MS;
  }, [requireWake]);

  const changePhase = useCallback((next: VoicePhase) => {
    if (phaseRef.current === next) return;
    phaseRef.current = next;
    setPhase(next);
  }, []);

  /** Final gate for every utterance, wherever the text came from. */
  const submit = useCallback((raw: string) => {
    const text = named(raw.replace(/\s+/g, " ").trim());
    if (text.replace(/[^\p{L}\p{N}]/gu, "").length < 2) return;
    const now = Date.now();
    if (requireWakeRef.current && !WAKE_WORD.test(text) && now >= awakeUntilRef.current) return;
    awakeUntilRef.current = now + AWAKE_WINDOW_MS;
    setAwake(true);
    onUtteranceRef.current(text);
  }, []);

  /** An utterance just ended (about a second of quiet): turn it into text. */
  const finishUtterance = useCallback(async (chunks: Float32Array[]) => {
    changePhase("transcribing");
    try {
      const text = await transcribeRef.current(encodeWav(chunks, sampleRateRef.current));
      if (wantedRef.current && !pausedRef.current && text) submit(text);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Speech could not be understood.");
      window.setTimeout(() => setError(""), 5000);
    } finally {
      if (wantedRef.current && phaseRef.current === "transcribing") changePhase("listening");
    }
  }, [changePhase, submit]);

  const resetVad = useCallback(() => {
    inSpeechRef.current = false;
    voicedFramesRef.current = 0;
    utteranceRef.current = [];
    prerollRef.current = [];
  }, []);

  const stop = useCallback(() => {
    wantedRef.current = false;
    if (timerRef.current !== null) window.clearInterval(timerRef.current);
    timerRef.current = null;
    processorRef.current?.disconnect();
    if (processorRef.current) processorRef.current.onaudioprocess = null;
    processorRef.current = null;
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    void audioContextRef.current?.close().catch(() => undefined);
    audioContextRef.current = null;
    resetVad();
    meterRef.current = { level: FLOOR_DB, peak: FLOOR_DB };
    micMeter.set(meterRef.current);
    if (voiceBus.mode === "listening") { voiceBus.mode = "idle"; voiceBus.level = 0; }
    setEnabled(false);
    setAwake(false);
    setSilent(false);
    changePhase("idle");
  }, [changePhase, resetVad]);

  const start = useCallback(async () => {
    if (wantedRef.current) return;
    setError("");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { ...(deviceId ? { deviceId } : {}), echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
      streamRef.current = stream;
      const AudioCtx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const context = new AudioCtx();
      audioContextRef.current = context;
      sampleRateRef.current = context.sampleRate;
      const source = context.createMediaStreamSource(stream);
      const analyser = context.createAnalyser();
      analyser.fftSize = 1024;
      source.connect(analyser);

      // Raw capture, so the utterance can be sent for transcription.
      const processor = context.createScriptProcessor(4096, 1, 1);
      processor.onaudioprocess = (event) => {
        if (pausedRef.current || !wantedRef.current) return;
        const copy = new Float32Array(event.inputBuffer.getChannelData(0));
        if (inSpeechRef.current) {
          utteranceRef.current.push(copy);
        } else {
          prerollRef.current.push(copy);
          if (prerollRef.current.length > PREROLL_CHUNKS) prerollRef.current.shift();
        }
      };
      const mute = context.createGain();
      mute.gain.value = 0;
      source.connect(processor);
      processor.connect(mute);
      mute.connect(context.destination);
      processorRef.current = processor;

      const samples = new Float32Array(analyser.fftSize);
      noiseRef.current = -54;
      const openedAt = Date.now();
      let heardSound = false;
      timerRef.current = window.setInterval(() => {
        const now = Date.now();
        analyser.getFloatTimeDomainData(samples);
        let sum = 0;
        for (let index = 0; index < samples.length; index += 1) sum += samples[index] * samples[index];
        const db = Math.max(FLOOR_DB, Math.min(0, 20 * Math.log10(Math.max(Math.sqrt(sum / samples.length), 1e-5))));
        // A wrong or blocked microphone delivers nothing at all, while even a quiet room moves the meter now and then.
        if (db > FLOOR_DB + 2 && !heardSound) { heardSound = true; setSilent(false); }
        else if (!heardSound && now - openedAt > 6000) setSilent(true);
        const previous = meterRef.current;
        const level = db > previous.level ? db : Math.max(db, previous.level - 3.2);
        const peak = db > previous.peak ? db : Math.max(FLOOR_DB, previous.peak - 0.5);
        meterRef.current = { level, peak };
        if (voiceBus.mode === "idle" || voiceBus.mode === "listening") {
          voiceBus.mode = "listening";
          voiceBus.level += (Math.max(0, (level + 52) / 40) - voiceBus.level) * 0.35;
        }
        micMeter.set(meterRef.current);

        // Voice activity detection
        if (pausedRef.current || now < holdoffRef.current) { resetVad(); return; }
        const threshold = Math.max(noiseRef.current + 9, -46);
        if (!inSpeechRef.current) {
          if (db < noiseRef.current + 6) noiseRef.current = Math.min(-38, Math.max(-62, noiseRef.current * 0.97 + db * 0.03));
          voicedFramesRef.current = db > threshold ? voicedFramesRef.current + 1 : 0;
          if (voicedFramesRef.current >= SPEECH_FRAMES) {
            inSpeechRef.current = true;
            speechStartRef.current = now - SPEECH_FRAMES * FRAME_MS;
            lastVoiceRef.current = now;
            utteranceRef.current = [...prerollRef.current];
            prerollRef.current = [];
            changePhase("hearing");
          }
          return;
        }
        if (db > threshold - 3) lastVoiceRef.current = now;
        if (now - lastVoiceRef.current > SILENCE_MS || now - speechStartRef.current > MAX_UTTERANCE_MS) {
          inSpeechRef.current = false;
          voicedFramesRef.current = 0;
          const chunks = utteranceRef.current;
          utteranceRef.current = [];
          if (lastVoiceRef.current - speechStartRef.current < MIN_SPEECH_MS) { changePhase("listening"); return; }
          void finishUtterance(chunks);
        }
      }, FRAME_MS);
      wantedRef.current = true;
      awakeUntilRef.current = Date.now() + AWAKE_WINDOW_MS;
      setEnabled(true);
      setAwake(true);
      changePhase("listening");
    } catch (cause) {
      const denied = cause instanceof DOMException && (cause.name === "NotAllowedError" || cause.name === "SecurityError");
      setError(denied ? "Windows is blocking the microphone. Allow it under Privacy & security, Microphone." : "No microphone was found.");
      stop();
    }
  }, [changePhase, deviceId, finishUtterance, resetVad, stop]);

  const toggle = useCallback(() => { if (wantedRef.current) stop(); else void start(); }, [start, stop]);

  // Do not let NOKTO hear its own voice: pause listening while it is thinking or speaking.
  useEffect(() => {
    pausedRef.current = paused;
    if (paused) {
      resetVad();
      if (wantedRef.current) changePhase("listening");
    } else if (wantedRef.current) {
      holdoffRef.current = Date.now() + 700; // let the tail of NOKTO's voice die away
      awakeUntilRef.current = Date.now() + AWAKE_WINDOW_MS;
    }
  }, [changePhase, paused, resetVad]);

  // The "awake" flag is only for the UI; let it lapse with the window.
  useEffect(() => {
    if (!enabled) return;
    const timer = window.setInterval(() => setAwake(Date.now() < awakeUntilRef.current), 1000);
    return () => window.clearInterval(timer);
  }, [enabled]);

  useEffect(() => stop, [stop]);

  return { enabled, awake, phase, silent, error, start, stop, toggle };
}
