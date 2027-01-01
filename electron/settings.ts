/** User settings. API keys are encrypted with the operating system's key store before they touch the disk. */
import { existsSync, readFileSync } from "node:fs";
import type { AiConfig } from "./agent.ts";
import { writeJson } from "./memory.ts";

export type Cipher = { encrypt: (value: string) => Promise<string>; decrypt: (value: string) => Promise<string> };
export type Preferences = {
  theme: string;
  /** Turns off everything that moves by itself. Named anew in 2.10: under its old name, "calm", people switched it on for speed. */
  still: boolean;
  /** How much is drawn: "auto", "full" or "light". `slow`: this PC could not keep up, so "auto" means light. */
  power: string; slow: boolean;
  /** The starter knowledge has been added once. After that it only comes back when the user asks for it. */
  knowledge: boolean;
  /** What each mind is made of, whose colors it wears, and what is behind them. Empty means what goes with the theme. */
  body: string; colors: string; rivalBody: string; rivalColors: string; backdrop: string;
  speak: boolean; voice: string; rate: number; micId: string; wake: boolean;
  companion: boolean; companionAt: string; startAtLogin: boolean; hotkey: boolean; fullscreen: boolean;
  /** False once the user has removed the natural voice, so that it does not come back by itself. */
  natural: boolean;
  /** "auto": Gemini first and this PC when two of its models are slow. "local": this PC only. "gemini": never this PC. "other": the added AI first. */
  brain: string;
  /** Who learns at the board, in the user's words: "Form 2 student, likes football". */
  learner: string;
  /** The voice of the second AI. Empty means one that differs from NOKTO's. */
  rivalVoice: string;
  /** Warns before mistakes, in these programs only (names with commas). `guardMuted`: rules that nobody wants to hear again. */
  guard: boolean; guardApps: string; guardMuted: string;
  /** Optional: opens all of Sketchfab instead of its open copy. */
  sketchfabToken: string;
};
export type Config = Required<AiConfig> & Preferences;
const DEFAULTS: Config = {
  geminiKey: "", groqKey: "", openrouterKey: "", geminiModel: "gemini-3.5-flash-lite", baseUrl: "", model: "", apiKey: "",
  theme: "arc", still: false, power: "auto", slow: false, knowledge: false, body: "", colors: "", rivalBody: "", rivalColors: "", backdrop: "",
  speak: true, voice: "", rate: 1, micId: "", wake: false,
  companion: true, companionAt: "", startAtLogin: false, hotkey: true, fullscreen: true, natural: true,
  brain: "auto", learner: "", rivalVoice: "", sketchfabToken: "", guard: false, guardApps: "", guardMuted: "",
};
const SECRET = ["geminiKey", "groqKey", "openrouterKey", "apiKey", "sketchfabToken"] as const;

export class Settings {
  #path: string;
  #cipher: Cipher;
  config: Config = { ...DEFAULTS };

  private constructor(path: string, cipher: Cipher) {
    this.#path = path;
    this.#cipher = cipher;
  }

  static async open(path: string, cipher: Cipher) {
    const settings = new Settings(path, cipher);
    if (!existsSync(path)) return settings;
    try {
      const saved = JSON.parse(readFileSync(path, "utf8"));
      // One key that cannot be read must not take the other settings with it.
      for (const key of SECRET) if (saved[key]) saved[key] = await cipher.decrypt(saved[key]).catch(() => "");
      settings.config = { ...DEFAULTS, ...saved };
    } catch (error) {
      console.error("settings.json could not be read; using defaults:", error);
    }
    return settings;
  }

  /** What the window may see: whether a key exists, never the key. */
  visible() {
    const { geminiKey, groqKey, openrouterKey, apiKey, sketchfabToken, ...rest } = this.config;
    return { ...rest, hasGeminiKey: Boolean(geminiKey), hasGroqKey: Boolean(groqKey), hasOpenrouterKey: Boolean(openrouterKey), hasApiKey: Boolean(apiKey), hasSketchfabToken: Boolean(sketchfabToken) };
  }

  /** Fields left out stay as they are; an empty string clears a field. */
  async update(changes: Record<string, unknown>) {
    const next = { ...this.config };
    for (const key of Object.keys(DEFAULTS) as Array<keyof Config>) {
      const value = changes[key];
      if (typeof value === typeof DEFAULTS[key]) Object.assign(next, { [key]: typeof value === "string" ? value.trim() : value });
    }
    next.rate = Math.min(1.6, Math.max(0.6, next.rate || 1));
    next.geminiModel ||= DEFAULTS.geminiModel;
    if (next.baseUrl && !/^https?:$/.test(URL.parse(next.baseUrl)?.protocol ?? "")) throw new Error("The server address must start with http:// or https://");
    if (next.baseUrl && !next.model) throw new Error("Choose a model for the other AI.");
    if (!next.baseUrl && next.brain === "other") next.brain = "auto";
    const stored = { ...next };
    for (const key of SECRET) if (stored[key]) stored[key] = await this.#cipher.encrypt(stored[key]);
    writeJson(this.#path, stored);
    this.config = next;
  }
}
