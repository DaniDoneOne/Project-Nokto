/** Holograms: what the user asked for, the solids they are made of, and the ones made before. */
export type { HoloPart, HoloSpec } from "../electron/hologram";
/** How it is drawn. */
export type HoloLook = "particles" | "light" | "solid";
import type { HoloSpec, Opening } from "../electron/hologram";

const WORD = /\bholo\w*\b(?:\s+(?:display|projection|model|image|version))?/i;
/** The request without "Hey Nokto, can you please". */
const plain = (prompt: string) => prompt.trim().replace(/^(?:(?:hey|hi|ok|okay)[\s,]+)?(?:nokto[\s,]+)?(?:(?:please|now|then|so|and|next|alright|great|nice|can you|could you|can we|i want you to|i want to|let'?s|go ahead and)[\s,]+)*/i, "");
const PROJECT = /^(?:project|materiali[sz]e)\s+(?:me\s+)?(?:an?|the|my)\s/i;
const IN_3D = /^(?:show|display|make|build|create|draw|render)\b.*\bin 3-?d\b/i;
/** "show me your core" and "open up Vektra". */
const OWN = /^(?:show|display|open|project|see)\b(?: me| up)?(?: what(?:'s| is))? (?:inside (?:of )?(?:you|yourself|nokto|vektra)|(?:your|nokto'?s?|vektra'?s?)(?: own)? (?:core|insides?|interior|body|mechanics?|mechanism|machinery|parts|blueprint)|up vektra)\b/i;
export const isHologramIntent = (prompt: string) => WORD.test(prompt) || OWN.test(plain(prompt)) || PROJECT.test(plain(prompt)) || IN_3D.test(plain(prompt));

/** "show me a hologram of a red car, please" is about "red car". Details stay in, because they shape the model. */
export function hologramSubject(prompt: string) {
  const match = prompt.match(WORD);
  const after = match ? prompt.slice(match.index! + match[0].length) : "";
  const before = match ? prompt.slice(0, match.index) : prompt;
  return (after.match(/^\s*(?:of|about|for|showing)\s+(.+)/i)?.[1] || after.match(/\bof\s+(.+)/i)?.[1] || (after.replace(/\W/g, "").length > 2 ? after : before))
    .replace(/^[\s,.:;!?-]*(?:(?:hey|ok|hi)\s+)?(?:nokto[\s,]+)?(?:(?:please|can you|could you|i want|i would like|to|see)\s+)*(?:show|display|project|render|visualize|materiali[sz]e|create|make|draw|build|open)?\s*/i, "")
    .replace(/^(?:me\s+)?(?:an?|the)\s+/i, "")
    .replace(/\s*\b(?:please|for me|in 3-?d|now)\b[\s.!?]*$/i, "")
    .replace(/[\s.!?,]+$/, "")
    .replace(/^(?:an?|the|me|it|this|that|something|anything|whatever i want|as an?)$/i, "")
    .replace(/\s+/g, " ").trim().slice(0, 300);
}

/** Which of the two minds a hologram is about: "yourself", "your core", "the inside of Vektra". */
export function mindOf(subject: string): "nokto" | "vektra" | null {
  const bare = subject.toLowerCase().replace(/^what(?:'s| is) /, "").replace(/\b(?:me|the|a|an|detailed|full|3-?d|real|own|inner|inside|insides|interior|core|cores|body|self|model|blueprint|mechanics?|mechanism|machinery|parts|eye|of|and|with|its|showing|cut|open|up)\b/g, " ").replace(/['’]s\b/g, "").replace(/[^a-z ]/g, " ").replace(/\s+/g, " ").trim();
  return /^(?:you|your|yourself|nokto|you nokto|nokto you)$/.test(bare) ? "nokto" : bare === "vektra" || bare === "sentinel" ? "vektra" : null;
}
export const MINDS: Record<"nokto" | "vektra", HoloSpec> = {
  nokto: { title: "NOKTO", note: "This is me. Fifty-two armor plates, three gyroscopes and a gearbox, all of it to hold one core that is much deeper than it is wide.", parts: [], built: "nokto" },
  vektra: { title: "Vektra", note: "This is Vektra. Under the blades sit a spine and three reactor coils, and three triangles that keep a dying star from getting out.", parts: [], built: "vektra" },
};
/** What to open for "cut it in half" and "show the inside". Empty closes it again, null is another wish. */
export function openingOf(prompt: string): Opening | null {
  if (/\b(?:close|whole|together|undo)\b/i.test(prompt)) return "";
  if (/\bquarter\b/i.test(prompt)) return "quarter";
  if (/\b(?:split|in two|two halves|divide|apart)\b/i.test(prompt)) return "split";
  return /\b(?:cut|open|half|halve|slice|inside|insides|core|interior|cross.?section|crack|peel|reveal|expose)\b/i.test(prompt) ? "half" : null;
}

const INNER = "(?:cores?|insides?|interior|inner \\w+|layers?|internals?|organs?|cross.?section|cut.?away)";
/** "planet earth and its core" is a planet that has to be opened: it gives "planet earth". Empty when nothing has to be opened. */
export function insideOf(subject: string) {
  const of = subject.match(new RegExp(`^(?:an? |the )?${INNER} (?:view )?of (?:an? |the )?(.+)$`, "i"))?.[1];
  const before = subject.match(new RegExp(`^(.+?)[\\s,]+(?:(?:and|with|including|showing|to show|to see|cut|split|sliced|opened|in)\\b.*?\\b)?${INNER}\\b`, "i"))?.[1];
  return (of ?? before ?? "").replace(/['’]s?$/, "").trim();
}

/** With a hologram on show, "make the wings longer" and "split it to show the core" change it. */
export const isHologramChange = (prompt: string) => /^(?:make|add|remove|change|give|put|paint|colou?r|recolou?r|replace|swap|turn (?:it|this|that) into|stretch|shrink|enlarge|bend|split|cut|slice|halve|divide|crack|peel|hollow|reveal|expose|break (?:it|this|that|the .+) (?:in|into|open)|open (?:it|this|that|up)|(?:show|see|look)(?: me)?(?: at)?(?: (?:the|its|what is|what's))? ?(?:inside|insides|interior|core|inner|cross.?section|layers))\b(?! me\b)/i.test(plain(prompt));
/** "show it as a solid object" gives "solid". */
export function hologramLook(prompt: string): HoloLook | null {
  const name = plain(prompt).replace(/[.!?]+$/, "").match(/^(?:(?:show|display|render|view|see|turn|make|switch|change|go)\s+)?(?:(?:me|it|this|that|the hologram|the model|back)\s+)*(?:(?:as|to|into|in|with)\s+)?(?:an?\s+)?(solid|light|cubes?|particles?|dots)(?:\s+(?:object|mode|look|view|form|model|body))?$/i)?.[1].toLowerCase();
  return !name ? null : name === "solid" || name === "light" ? name : "particles";
}
export const isAnotherOne = (prompt: string) => /^(?:(?:show|find|get|give)(?: me)? )?(?:another|a different|a better) (?:one|model|version)\b|^(?:try again|next one)$/i.test(plain(prompt).replace(/[.!?]+$/, ""));
export const isTakeApart = (prompt: string) => /\b(?:take|pull|break) (?:it|this|that) apart\b|\bexplode (?:it|this|that)\b|^explode$|\bshow (?:me )?(?:the|its|all) parts\b|\bdisassemble\b/i.test(prompt);
export const isPutTogether = (prompt: string) => /\bput (?:it|this|that) (?:back )?together\b|\b(?:re)?assemble\b/i.test(prompt);

const LOOK = "nokto.look";
export const savedLook = (): HoloLook => { const look = localStorage.getItem(LOOK); return look === "light" || look === "solid" ? look : "particles"; };
export const saveLook = (look: HoloLook) => localStorage.setItem(LOOK, look);

const KEY = "nokto.holograms";
export function savedHolograms(): HoloSpec[] {
  try { const list = JSON.parse(localStorage.getItem(KEY) ?? "[]"); return Array.isArray(list) ? list : []; } catch { return []; }
}
export function saveHologram(spec: HoloSpec): HoloSpec[] {
  const list = [spec, ...savedHolograms().filter((item) => item.title !== spec.title)].slice(0, 24);
  try { localStorage.setItem(KEY, JSON.stringify(list)); } catch { /* keeping it is a convenience */ }
  return list;
}
