/**
 * What the user can do without NOKTO. The first time he shows every step, the second time he gives hints, the third time he
 * only watches, and after that it is theirs. Kept in mastery.json, without anything that was typed.
 */
import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";

export type Step = { say: string; hint: string; action: "click" | "type" | "keys" | "other"; /** What was clicked, as Windows calls it. */ name: string; role: string; keys: string };
/** 0: never finished. 1: next time with hints. 2: next time alone. 3: theirs. */
export type Level = 0 | 1 | 2 | 3;
export type Skill = {
  name: string;
  /** The program, or the subject for something that was won in a duel. */
  app: string;
  kind: "pc" | "mind"; steps: Step[]; level: Level;
  at: number; /** When to try it again. 0: not planned. */ due: number; /** How often it was done alone since it is theirs. */ again: number;
  /** They have handed it over: NOKTO does it from now on, their way. */
  routine: boolean;
};
const DAY = 86_400_000, MOST = 300, MOST_STEPS = 40;
/** Days until the next try, longer each time it still works. */
const LATER = [14, 30, 90, 180];
const words = (value: unknown, most: number) => (typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, most) : "");
const SMALL = new Set("a an the to in on of for with my your and or into from how do make new file using by it this".split(" "));
const core = (name: string) => new Set(name.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, " ").split(/\s+/).filter((word) => word && !SMALL.has(word)).map((word) => word.replace(/(?:ing|es|s|e)$/, "")));

export function stepOf(raw: any): Step | null {
  const say = words(raw?.say, 240);
  return say ? { say, hint: words(raw.hint, 240) || say, action: ["click", "type", "keys"].includes(raw.action) ? raw.action : "other", name: words(raw.name, 160), role: words(raw.role, 40), keys: words(raw.keys, 60) } : null;
}
function skillOf(raw: any): Skill | null {
  const name = words(raw?.name, 80);
  if (!name) return null;
  const steps = (Array.isArray(raw.steps) ? raw.steps : []).map(stepOf).filter((step: Step | null): step is Step => step !== null).slice(0, MOST_STEPS);
  const level = Math.max(0, Math.min(3, Math.round(Number(raw.level) || 0))) as Level;
  return { name, app: words(raw.app, 40) || "This PC", kind: raw.kind === "mind" ? "mind" : "pc", steps, level, at: Number(raw.at) || 0, due: Number(raw.due) || 0, again: Math.max(0, Number(raw.again) || 0), routine: raw.routine === true && level === 3 };
}

export class Mastery {
  #path: string;
  #now: () => number;
  skills: Skill[] = [];
  constructor(path: string, now = Date.now) {
    this.#path = path; this.#now = now;
    if (!existsSync(path)) return;
    try { this.skills = (JSON.parse(readFileSync(path, "utf8")) as unknown[]).map(skillOf).filter((skill): skill is Skill => skill !== null); } catch (error) {
      console.error("mastery.json was unreadable and has been set aside:", error);
      renameSync(path, `${path}.broken`);
    }
  }
  #save() { writeFileSync(`${this.#path}.new`, JSON.stringify(this.skills)); renameSync(`${this.#path}.new`, this.#path); }
  #put(skill: Skill) { this.skills = [...this.skills.filter((one) => one.name !== skill.name), skill].slice(-MOST); this.#save(); return skill; }

  /** The same skill in other words: "export a PDF" and "exporting as PDF". */
  find(name: string, app = ""): Skill | undefined {
    const wanted = words(name, 80).toLowerCase(), exact = this.skills.find((skill) => skill.name.toLowerCase() === wanted);
    if (exact) return exact;
    const mine = core(wanted), program = app.toLowerCase();
    return this.skills.filter((skill) => skill.kind === "pc" && (!program || skill.app.toLowerCase().includes(program) || program.includes(skill.app.toLowerCase())))
      .map((skill) => { const theirs = core(skill.name), both = [...mine].filter((word) => theirs.has(word)).length; return { skill, score: both / Math.max(1, new Set([...mine, ...theirs]).size) }; })
      .filter(({ score }) => score >= 0.6).sort((a, b) => b.score - a.score)[0]?.skill;
  }

  /** They were shown everything once. */
  shown(name: string, app: string, steps: Step[]): Skill {
    const old = this.find(name, app);
    return this.#put({ name: old?.name ?? words(name, 80), app: old?.app ?? (words(app, 40) || "This PC"), kind: "pc", steps: steps.slice(0, MOST_STEPS), level: Math.max(1, old?.level ?? 0) as Level, at: this.#now(), due: old?.due ?? 0, again: old?.again ?? 0, routine: old?.routine ?? false });
  }

  /** They did it again. Only without help does it count as a step forward. What is theirs stays theirs. */
  practiced(name: string, helped: boolean): { skill: Skill; earned: boolean } | null {
    const old = this.skills.find((skill) => skill.name === name);
    if (!old) return null;
    const level = (helped ? old.level : Math.min(3, old.level + 1)) as Level, earned = level === 3 && old.level < 3, again = old.level === 3 && !helped ? old.again + 1 : old.again;
    const due = level < 3 ? 0 : this.#now() + (helped ? 3 : LATER[Math.min(again, LATER.length - 1)]) * DAY;
    return { skill: this.#put({ ...old, level, again, due, at: this.#now() }), earned };
  }

  /** A duel about a topic is over. Two wins make it theirs. */
  dueled(name: string, subject: string, won: boolean): Skill {
    const old = this.skills.find((skill) => skill.kind === "mind" && skill.name === name) ?? { name: words(name, 80), app: words(subject, 40), kind: "mind" as const, steps: [], level: 1 as Level, at: 0, due: 0, again: 0, routine: false };
    const level = (won ? Math.min(3, old.level + 1) : old.level) as Level, again = won && old.level === 3 ? old.again + 1 : old.again;
    return this.#put({ ...old, level, again, at: this.#now(), due: this.#now() + (won ? (level === 3 ? LATER[Math.min(again, LATER.length - 1)] : 3) : 1) * DAY });
  }

  routine(name: string, on: boolean) { const old = this.skills.find((skill) => skill.name === name); if (old?.level === 3 && old.kind === "pc") this.#put({ ...old, routine: on }); }
  forget(name: string) { this.skills = name ? this.skills.filter((skill) => skill.name !== name) : []; this.#save(); }

  /** For the AI: what they know already, and what they have handed over. */
  told() {
    return this.skills.filter(({ kind }) => kind === "pc").slice(-40).map(({ name, app, level, routine }) => `${name} (${app}): ${routine ? "a routine, do it for them with run_routine" : level === 3 ? "can do it alone" : level === 2 ? "next time without help" : "was shown once"}`).join("; ");
  }
}
