/** What was taught on the board, for good: subjects, topics, the ideas in them, and what each one builds on. Kept in learned.json. */
import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";

export type Topic = { subject: string; topic: string; ideas: string[]; /** Topics that come before it. */ needs: string[]; /** When it was taught last. */ at: number; times: number };
const MOST = 400;
const words = (value: unknown, most: number) => (typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, most) : "");
const list = (value: unknown, count: number) => [...new Set((Array.isArray(value) ? value : []).map((one) => words(one, 60)).filter(Boolean))].slice(0, count);
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

function topicOf(raw: any): Topic | null {
  const topic = words(raw?.topic, 60), subject = words(raw?.subject, 40);
  return topic && subject ? { subject, topic, ideas: list(raw.ideas, 8), needs: list(raw.needs, 5).filter((need) => !same(need, topic)), at: Number(raw.at) || Date.now(), times: Math.max(1, Number(raw.times) || 1) } : null;
}
/** The line of a lesson that says where it belongs. */
export function mapOf(raw: string): Topic | null {
  for (const line of raw.split("\n").reverse()) {
    if (!line.includes('"map"')) continue;
    try { const found = topicOf(JSON.parse(line.trim().replace(/^[[,\s]+(?=\{)/, "").replace(/\}[\],\s]+$/, "}"))?.map); if (found) return { ...found, at: Date.now(), times: 1 }; } catch { /* the lesson counts, not this line */ }
  }
  return null;
}

export class Learned {
  #path: string;
  topics: Topic[] = [];
  constructor(path: string) {
    this.#path = path;
    if (!existsSync(path)) return;
    try { this.topics = (JSON.parse(readFileSync(path, "utf8")) as unknown[]).map(topicOf).filter((topic): topic is Topic => topic !== null); } catch (error) {
      console.error("learned.json was unreadable and has been set aside:", error);
      renameSync(path, `${path}.broken`);
    }
  }
  #save() { writeFileSync(`${this.#path}.new`, JSON.stringify(this.topics)); renameSync(`${this.#path}.new`, this.#path); }
  add(topic: Topic) {
    const old = this.topics.find((one) => same(one.topic, topic.topic));
    // The same subject keeps the name that it got first, so that the map does not fall apart.
    const subject = this.topics.find((one) => same(one.subject, topic.subject))?.subject ?? topic.subject;
    const next = old ? { ...old, ideas: [...new Set([...topic.ideas, ...old.ideas])].slice(0, 8), needs: [...new Set([...topic.needs, ...old.needs])].slice(0, 5), at: topic.at, times: old.times + 1 } : { ...topic, subject };
    this.topics = [...this.topics.filter((one) => one !== old), next].slice(-MOST);
    this.#save();
  }
  forget(topic: string) { this.topics = topic ? this.topics.filter((one) => !same(one.topic, topic)) : []; this.#save(); }
  /** For the teacher: what he can build on. */
  told() { return this.topics.slice(-40).map(({ subject, topic, at }) => `${topic} (${subject}, ${new Date(at).toLocaleDateString("en-GB", { day: "numeric", month: "short" })})`).join("; "); }
}
