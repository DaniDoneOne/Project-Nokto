/** The free AI services beside Gemini, and a record of what is used up, so that the next one takes over without asking the empty one again. */
import { existsSync, readFileSync } from "node:fs";
import { writeJson } from "./memory.ts";

export type PoolModel = { id: string; /** Tokens that fit into one request, with the answer. */ room: number; sees?: boolean; extra?: object };
export type PoolService = { id: "groq" | "openrouter"; name: string; url: string; keys: string; models: PoolModel[] };
/** Groq is fast but takes 8000 tokens a minute. OpenRouter picks one of its free models that can do what the request needs. */
export const POOL: PoolService[] = [
  { id: "groq", name: "Groq", url: "https://api.groq.com/openai/v1", keys: "https://console.groq.com/keys", models: [
    { id: "openai/gpt-oss-120b", room: 7600, extra: { reasoning_effort: "low" } }, { id: "qwen/qwen3.8-27b", room: 7600 }, { id: "openai/gpt-oss-20b", room: 7600, extra: { reasoning_effort: "low" } },
  ] },
  { id: "openrouter", name: "OpenRouter", url: "https://openrouter.ai/api/v1", keys: "https://openrouter.ai/settings/keys", models: [{ id: "openrouter/free", room: 60000, sees: true }] },
];

/** Why a service refused: its own words, the name of the limit, and the seconds it wants us to wait. */
export type Limit = { message: string; quota: string; wait: number };
/** Reads that from the answer of any of the services. */
export function limitOf(data: any, headers: Headers): Limit {
  const error = (Array.isArray(data) ? data[0] : data)?.error ?? {}, details: any[] = Array.isArray(error.details) ? error.details : [];
  const reset = Number(headers.get("x-ratelimit-reset") ?? error.metadata?.headers?.["X-RateLimit-Reset"]);
  const retry = headers.get("retry-after") ?? details.find((item) => item?.retryDelay)?.retryDelay ?? "";
  const wait = parseFloat(retry) || (reset > 1e12 ? (reset - Date.now()) / 1000 : 0);
  return { message: String(error.message ?? "").slice(0, 240), quota: details.flatMap((item) => item?.violations ?? []).map((item: any) => String(item?.quotaId ?? "")).join(" "), wait: Math.max(0, wait) };
}

/** shortcut: on the two days when the clocks change this is an hour off; then a model rests an hour too long or is asked once too early. */
export function nextMidnight(timeZone: string, now = Date.now()) {
  const [hours, minutes, seconds] = new Intl.DateTimeFormat("en-GB", { timeZone, hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" }).format(now).split(":").map(Number);
  return now + (86400 - hours * 3600 - minutes * 60 - seconds) * 1000;
}

/** Until when a model that has reached a limit is left alone, and whether that is more than a short rest. */
export function restOf(service: string, { message, quota, wait }: Limit, now = Date.now()) {
  const daily = /per[ -]?day|daily|\b[TR]PD\b/i.test(`${quota} ${message}`);
  // Gemini names a wait of seconds even when the day is used up.
  const until = daily && (service === "gemini" || !wait) ? nextMidnight(service === "gemini" ? "America/Los_Angeles" : "UTC", now) : now + (wait ? Math.min(wait, 86400) * 1000 + 500 : 60000);
  return { until, spent: daily || until - now > 15 * 60000 };
}

type Entry = { until: number; spent: boolean; day: string; tokens: number; calls: number };
const today = () => new Date().toDateString();

/** What each model has done today, and which ones rest. */
export class Ledger {
  #path = "";
  #entries = new Map<string, Entry>();
  open(path: string) {
    this.#path = path;
    try { if (existsSync(path)) this.#entries = new Map(Object.entries(JSON.parse(readFileSync(path, "utf8")))); } catch (error) { console.warn("The record of used models could not be read:", error); }
  }
  #at(model: string) {
    let entry = this.#entries.get(model);
    if (!entry) this.#entries.set(model, entry = { until: 0, spent: false, day: today(), tokens: 0, calls: 0 });
    if (entry.day !== today()) Object.assign(entry, { day: today(), tokens: 0, calls: 0 });
    return entry;
  }
  #save() { if (this.#path) try { writeJson(this.#path, Object.fromEntries(this.#entries)); } catch (error) { console.warn("The record of used models could not be saved:", error); } }
  rest(model: string, until: number, spent = false) { Object.assign(this.#at(model), { until, spent }); if (spent) this.#save(); }
  /** 0 fresh, 1 was slow or refused a moment ago, 2 used up. */
  tired(model: string, now = Date.now()) { const entry = this.#entries.get(model); return !entry || entry.until <= now ? 0 : entry.spent ? 2 : 1; }
  until(model: string) { return this.#entries.get(model)?.until ?? 0; }
  count(model: string, tokens: number) { const entry = this.#at(model); entry.tokens += tokens; entry.calls += 1; this.#save(); }
  today(model: string) { const { tokens, calls, until } = this.#at(model); return { tokens, calls, until: this.tired(model) === 2 ? until : 0 }; }
  /** With a new key the count starts again. */
  forget(models?: string[]) { if (models) for (const model of models) this.#entries.delete(model); else this.#entries.clear(); this.#save(); }
}
export const ledger = new Ledger();

/** About how many tokens a text or an object takes. Pictures are counted elsewhere. */
export const sizeOf = (value: unknown) => (value === undefined ? 0 : Math.ceil((typeof value === "string" ? value : JSON.stringify(value) ?? "").length / 3.5));

const KEEP = 320;
const cut = (value: any): any => (typeof value === "string" ? (value.length > KEEP + 80 ? `${value.slice(0, KEEP)} … (shortened to save space, look again if you need the rest)` : value) : Array.isArray(value) ? value.map(cut) : value && typeof value === "object" ? Object.fromEntries(Object.entries(value).map(([key, item]) => [key, cut(item)])) : value);
/**
 * Shortens what tools have returned and what was written into files, oldest first, until the job fits into `tokens`. The
 * latest result is the last to go. The turns themselves stay as they are, and null means that it does not fit at all.
 */
export function fit(turns: any[], tokens: number): any[] | null {
  const out = [...turns];
  const words = (turn: any) => sizeOf((turn.parts ?? []).map(({ functionResponse, thoughtSignature: _, ...part }: any) => (functionResponse ? { ...functionResponse, parts: undefined } : part)));
  let size = out.reduce((sum, turn) => sum + words(turn), 0);
  for (let index = 0; index < out.length && size > tokens; index += 1) {
    const before = words(out[index]);
    const { raw: _, ...turn } = out[index];
    out[index] = { ...turn, parts: turn.parts.map((part: any) => (part.functionResponse ? { functionResponse: { ...part.functionResponse, response: cut(part.functionResponse.response) } } : part.functionCall ? { ...part, functionCall: { ...part.functionCall, args: cut(part.functionCall.args) } } : part)) };
    size -= before - words(out[index]);
  }
  return size > tokens ? null : out;
}
