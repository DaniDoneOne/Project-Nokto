/** Where each topic and skill stands on the map of what was learned: a subject or program in the middle of what belongs to it, and lines to what a topic builds on. */
import type { Skill } from "../electron/mastery.ts";
import type { Topic } from "../electron/learned.ts";

/** `gap`: a topic needs it, and it has never been taught. */
export type Spot = { id: string; kind: "subject" | "topic" | "skill" | "gap"; name: string; subject: string; x: number; y: number; topic?: Topic; skill?: Skill };
export type Way = { from: string; to: string; kind: "of" | "needs" };
const key = (name: string) => name.toLowerCase();

export function learningMap(topics: Topic[], skills: Skill[] = []): { spots: Spot[]; ways: Way[]; box: { x: number; y: number; w: number; h: number } } {
  const named = new Map<string, string>();
  for (const name of [...topics.map(({ subject }) => subject), ...skills.map(({ app }) => app)]) if (!named.has(key(name))) named.set(key(name), name);
  const subjects = [...named.values()], spots = new Map<string, Spot>(), ways: Way[] = [];
  const put = (id: string, spot: Omit<Spot, "id" | "x" | "y">, x: number, y: number) => { if (!spots.has(id)) spots.set(id, { id, ...spot, x, y }); };
  subjects.forEach((subject, index) => { const turn = (index / subjects.length) * Math.PI * 2 - Math.PI / 2, far = subjects.length > 1 ? 230 + subjects.length * 40 : 0; put(`s:${key(subject)}`, { kind: "subject", name: subject, subject }, Math.cos(turn) * far * 1.4, Math.sin(turn) * far); });
  topics.forEach((topic, index) => {
    const middle = spots.get(`s:${key(topic.subject)}`)!, turn = index * 2.39996;
    put(key(topic.topic), { kind: "topic", name: topic.topic, subject: topic.subject, topic }, middle.x + Math.cos(turn) * (120 + index), middle.y + Math.sin(turn) * (120 + index));
    ways.push({ from: key(topic.topic), to: middle.id, kind: "of" });
  });
  skills.forEach((skill, index) => {
    const own = spots.get(key(skill.name));
    if (own?.kind === "topic") { own.skill = skill; return; }
    const middle = spots.get(`s:${key(skill.app)}`)!, turn = (topics.length + index) * 2.39996, far = 120 + topics.length + index;
    put(key(skill.name), { kind: "skill", name: skill.name, subject: middle.subject, skill }, middle.x + Math.cos(turn) * far, middle.y + Math.sin(turn) * far);
    ways.push({ from: key(skill.name), to: middle.id, kind: "of" });
  });
  topics.forEach((topic, index) => topic.needs.forEach((need, at) => {
    const own = spots.get(key(topic.topic))!;
    put(key(need), { kind: "gap", name: need, subject: topic.subject }, own.x + Math.cos(index + at * 2) * 110, own.y + Math.sin(index + at * 2) * 110);
    ways.push({ from: key(topic.topic), to: key(need), kind: "needs" });
  }));
  // Everything pushes everything else away, and lines pull. After some rounds it lies still. Names are wide, so sideways counts less.
  const all = [...spots.values()], WIDE = 1.9;
  for (let round = 0; round < 260; round += 1) {
    const heat = 14 * (1 - round / 260), push = new Map(all.map((spot) => [spot, [-spot.x * 0.006, -spot.y * 0.009]]));
    for (let one = 0; one < all.length; one += 1) for (let two = one + 1; two < all.length; two += 1) {
      const a = all[one], b = all[two], dx = (a.x - b.x) / WIDE, dy = a.y - b.y || 0.1 * (one - two), square = Math.max(60, dx * dx + dy * dy), force = 5200 / square, far = Math.sqrt(square);
      const p = push.get(a)!, q = push.get(b)!; p[0] += (dx / far) * force * WIDE; p[1] += (dy / far) * force; q[0] -= (dx / far) * force * WIDE; q[1] -= (dy / far) * force;
    }
    for (const { from, to, kind } of ways) { const a = spots.get(from)!, b = spots.get(to)!, dx = b.x - a.x, dy = b.y - a.y, far = Math.hypot(dx / WIDE, dy) || 1, pull = (far - (kind === "of" ? 110 : 90)) * 0.045, p = push.get(a)!, q = push.get(b)!; p[0] += (dx / far) * pull; p[1] += (dy / far) * pull; q[0] -= (dx / far) * pull; q[1] -= (dy / far) * pull; }
    for (const [spot, [x, y]] of push) { const far = Math.hypot(x, y) || 1, step = Math.min(far, heat) / far; spot.x += x * step; spot.y += y * step; }
  }
  const xs = all.map(({ x }) => x), ys = all.map(({ y }) => y), x = Math.min(0, ...xs) - 130, y = Math.min(0, ...ys) - 60;
  const w = Math.max(0, ...xs) + 130 - x, h = Math.max(0, ...ys) + 70 - y, more = Math.max(0, 900 - w) / 2, taller = Math.max(0, 500 - h) / 2;
  return { spots: all, ways, box: { x: x - more, y: y - taller, w: w + more * 2, h: h + taller * 2 } };
}
/** "show me what I have learned" */
export const isMapWish = (prompt: string) => /\b(?:my|the) skills?(?: map)?\b(?! (?:folder|settings))|\bwhat (?:can i|i can) do (?:alone|without you|by myself|on my own)\b/i.test(prompt) && /^(?:(?:hey|ok|okay|please|nokto|can you|could you)[\s,]+)*(?:show|open|what|list|see)\b/i.test(prompt) || /\b(?:my|the|our) (?:learning|knowledge|concept|lesson)s? map\b|\b(?:what|everything) (?:have )?(?:i|we)(?:'ve| have)? (?:already )?(?:learned|learnt)\b|\bmap of (?:what|everything|all) (?:i|we)\b/i.test(prompt);
