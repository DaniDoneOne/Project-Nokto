/** Calls to the desktop core (electron/api.ts). */
import type { Card } from "../electron/coach";
import { createStore } from "./hud/store";
export type Settings = {
  geminiModel: string; baseUrl: string; model: string; hasGeminiKey: boolean; hasGroqKey: boolean; hasOpenrouterKey: boolean; hasApiKey: boolean; hasSketchfabToken: boolean;
  theme: string; body: string; colors: string; rivalBody: string; rivalColors: string; backdrop: string; still: boolean; power: string; slow: boolean; knowledge: boolean; speak: boolean; voice: string; rate: number; micId: string; wake: boolean;
  companion: boolean; startAtLogin: boolean; hotkey: boolean; fullscreen: boolean; naturalReady: boolean; brain: "auto" | "local" | "gemini" | "other"; learner: string; rivalVoice: string; guard: boolean; guardApps: string; guardMuted: string; configured: boolean; version: string;
};
export type ChatTurn = { role: "user" | "assistant"; content: string; at: number };
export type MemoryNode = { id: string; label: string; kind: string; detail: string; confidence: number; relationship_count: number };
export type MemoryGraph = { nodes: MemoryNode[]; edges: Array<{ source: string; target: string; label: string }> };
export type Answer = { answer: string; ok: boolean; memory_node_id?: string;
  /** What was made on this PC, and what the projector should do. */
  files?: string[]; hologram?: { change: boolean; wish: string }; board?: string; document?: string;
  /** What to open or close on the dashboard. */
  dashboard?: { action: string; target: string };
  /** What a lesson was based on. */
  sources?: Array<{ title: string; url: string }>;
  /** The memories that went into it. */
  recalled?: string[] };
export type LocalStatus = { state: "none" | "downloading" | "starting" | "ready" | "stopped" | "failed"; model: string; progress: number; error: string; supported: boolean };
export type NaturalStatus = { state: "none" | "downloading" | "starting" | "ready" | "failed"; progress: number; error: string };
/** A free service with what its models have done today. `until` is when a used-up one is back. */
export type AiUsage = { id: "gemini" | "groq" | "openrouter"; name: string; ready: boolean; models: Array<{ name: string; tokens: number; calls: number; until: number }> };
export type Skill = { name: string; description: string; text: string; source: string };
export type UpdateStatus = { state: "idle" | "downloading" | "failed"; progress: number; error: string; current: string; latest: string; notes: string };
export type Command = { type: "hidden" | "shown" | "talk" | "prompt" | "settings" | "conversation" | "memory" | "doing" | "confirm" | "stop" | "said" | "plan" | "recording" | "pointer" | "coach" | "warn" | "point" | "mastery"; text?: string };

declare global {
  interface Window { desktop: { onCommand: (listener: (command: Command) => void) => () => void } }
}

async function unwrap<T>(response: Response): Promise<T> {
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new Error(data?.detail ?? `NOKTO returned an error (${response.status}).`);
  return data as T;
}
export const get = async <T,>(path: string) => unwrap<T>(await fetch(`/api/${path}`));
export const post = async <T = unknown>(path: string, body: object = {}) =>
  unwrap<T>(await fetch(`/api/${path}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }));

/** One sentence in NOKTO's natural voice: 16-bit samples, 24000 a second. */
export async function speech(text: string, voice: string, speed: number): Promise<Int16Array> {
  const response = await fetch("/api/voice/speak", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text, voice, speed }) });
  if (!response.ok) await unwrap(response);
  return new Int16Array(await response.arrayBuffer());
}

/** What NOKTO wants to do on this PC and needs a yes for. Approval.tsx shows it. */
export type Question = { id: string; lines: string[]; choices?: string[]; steps?: string[] };
export const approval = createStore<Question | null>(null);

/** The plan that NOKTO is working on, with the state of each step. */
export const plan = createStore<{ title: string; tokens?: number; steps: Array<{ text: string; state: "open" | "now" | "done" | "failed"; who?: string; note?: string; model?: string; tokens?: number }> } | null>(null);
/** 12345 becomes "12.3k". */
export const count = (value: number) => (value < 1000 ? String(value) : value < 1e6 ? `${(value / 1000).toFixed(value < 1e5 ? 1 : 0)}k` : `${(value / 1e6).toFixed(1)}M`);

/** The guide that NOKTO is writing while he watches the screen. */
export const recording = createStore<{ title: string; steps: number; last: string } | null>(null);

/** What he shows while he guides them through a program, and the last thing that the guard has seen. */
export const coaching = createStore<Card | null>(null);
export const warning = createStore<{ id: string; text: string } | null>(null);

/** What NOKTO is doing on the PC right now, in a few words. */
export const doing = createStore("");

/** Calls a route that answers in lines: { text } with the answer so far, { confirm } to ask, then { done } or { error }. */
export async function stream<T>(path: string, body: object, signal: AbortSignal, onText: (text: string) => void = () => undefined): Promise<T> {
  const response = await fetch(`/api/${path}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal });
  if (!response.ok || !response.body) return unwrap<T>(response);
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "", asked = "";
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) throw new Error("The answer was cut off. Ask me again.");
      const lines = (buffer + value).split("\n");
      buffer = lines.pop() ?? "";
      for (const line of lines) {
        const data = JSON.parse(line);
        if (data.error) throw new Error(data.error);
        if (data.done) return data.done as T;
        if (data.confirm) { asked = data.confirm.id; approval.set(data.confirm); } else onText(data.text);
      }
    }
  } finally {
    // A question must not outlive the answer that it belongs to.
    if (asked && approval.get()?.id === asked) approval.set(null);
  }
}
