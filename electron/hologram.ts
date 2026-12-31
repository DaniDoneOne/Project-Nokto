/** Holograms: the AI describes an object as simple solids, and this file checks every number before the window draws them. */
import type { Frame, Options, Reply } from "./agent.ts";
import { STRONG_MODELS } from "./agent.ts";
import { isUid } from "./models.ts";
import type { Credit } from "./models.ts";

type Triple = [number, number, number];
export type HoloPart = {
  name: string;
  shape: "box" | "ellipsoid" | "cylinder" | "torus" | "lathe" | "extrude" | "tube";
  size: number[]; points: number[][]; at: Triple; turn: Triple;
  /** 0 main color, 1 accent, 2 bright. */
  tone: number;
  mirror: "" | "x" | "y" | "z";
  /** Copies spread in a circle around the object's vertical axis. */
  ring: number;
  /** Copies in a line, `step` apart. */
  row: number; step: Triple;
  /** 0 to 1: rounds the edges of a box, or the outline of an extrusion. */
  soft: number;
  /** The real color, "#rrggbb", or "" for the color of its tone. */
  color: string;
  /** How many degrees of a round solid are there. The rest is cut out, with flat faces. */
  sweep: number;
  /** Stays whole when the object is cut open. */
  inside: boolean;
};
/** half: the front half is gone. quarter: the front right quarter is gone. split: two halves, pulled apart. */
export type Opening = "" | "half" | "quarter" | "split";
/** `by` is the model that designed it. */
export type HoloSpec = { title: string; note: string; parts: HoloPart[]; by?: string;
  /** A real model shown instead of the parts, and whom to thank for it. */
  model?: Credit;
  /** One of the two minds from the inside, built by src/scene/blueprint.ts. */
  built?: "nokto" | "vektra";
  cut?: Opening;
  /** One color of a real model exchanged for another. */
  recolor?: { from: string; to: string } };

const MAX_PARTS = 90;
const SIZES: Record<HoloPart["shape"], number> = { box: 3, ellipsoid: 3, cylinder: 3, torus: 2, lathe: 0, extrude: 1, tube: 1 };
const POINTS: Partial<Record<HoloPart["shape"], number>> = { lathe: 2, extrude: 2, tube: 3 };

const SYSTEM = `You design holograms. Describe the requested thing as a 3D model made of simple solids, like a skilled low-poly artist.
Reply with JSON only: {"title": string, "note": one spoken sentence with an interesting fact about it, "parts": [part, ...]}.
Units are free, but the whole object should be about 4 units in its longest direction, centred on the origin. +y is up, +z is towards the viewer, +x is right. The front of a vehicle or animal points to +x.
A part is {"name", "shape", "size", "points", "at": [x,y,z], "turn": [degrees x,y,z], "color": "#rrggbb", "mirror", "ring", "row", "step"}. Leave out what is not needed.
Shapes:
- box: size [width x, height y, depth z]. "soft": 0 to 1 rounds its edges
- ellipsoid: size [radius x, radius y, radius z]
- cylinder: size [top radius, bottom radius, height], upright along y. A top radius of 0 makes a cone. For a wheel facing z, turn [90,0,0].
- torus: size [ring radius, tube radius], lying in the xy plane
- lathe: points [[radius, y], ...] from bottom to top, spun around y. Good for bottles, rockets, vases, domes.
- extrude: points [[x, y], ...] of a closed outline, size [depth z], centred on z. Good for bodies, wings, blades, letters, silhouettes. "soft": 1 draws a flowing curve through the points instead of straight lines
- tube: points [[x,y,z], ...] of a smooth path, size [radius at the start, radius at the end]. Good for limbs, necks, horns, tails, cables, handles, branches.
- ellipsoid, cylinder and lathe can be cut open with "sweep": 180 keeps the back half (z below 0), 270 leaves out only the front right quarter. The cut has flat, filled faces. Use it for anything that shows its inside: nest solids of different size around the same centre, all with the same sweep, and each shows as a ring on the cut face.
Copies: "mirror": "z" adds a mirrored copy on the other side (use it for wheels, wings, legs, eyes). "ring": n places n copies around the y axis. "row": n with "step": [x,y,z] places n copies in a line.
Method: when there are reference photos, study them first: the ratio of length to height to depth, the outline from the side, the angles, where each part begins and ends. Trace the side outline of the main body as an extrude with 10 to 24 points taken from the photo; do not put a plain box or a four-point slab where the real thing is shaped. Work out every position from the parts it touches.
Color: give every part the true color of the real thing, as it looks in good daylight. Tell neighbouring parts apart by shade.
Rules: use 20 to 60 parts. Start with the large forms and get the proportions and silhouette right, so that it is recognised at once. Then add the details that make it that exact thing. Parts must touch or overlap; nothing floats. Give every part a short, real name ("Front left wheel", "Left ventricle"), because the user sees it. Use at most 24 points per part and 3 decimals.
Example of one part: {"name":"Wheels","shape":"torus","size":[0.36,0.1],"at":[1.2,-0.5,0.8],"color":"#22252a","mirror":"z","row":2,"step":[-2.4,0,0]}`;

const number = (value: unknown, limit = 20) => { const parsed = Number(value); return Number.isFinite(parsed) ? Math.max(-limit, Math.min(limit, parsed)) : NaN; };
const triple = (value: unknown, limit?: number): Triple => { const list = Array.isArray(value) ? value : []; return [0, 1, 2].map((index) => number(list[index] ?? 0, limit) || 0) as Triple; };
const words = (value: unknown, max: number) => (typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, max) : "");
const count = (value: unknown, max: number) => Math.max(1, Math.min(max, Math.round(number(value, 100)) || 1));

const isColor = (value: unknown): value is string => typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value);

/** Keeps the parts that can be drawn. Returns null when too little is left to call it an object. */
export function parseHologram(raw: string, few = 3): HoloSpec | null {
  let data: any;
  try { data = JSON.parse(raw.slice(raw.indexOf("{"), raw.lastIndexOf("}") + 1)); } catch { return null; }
  const parts: HoloPart[] = (Array.isArray(data?.parts) ? data.parts : []).slice(0, MAX_PARTS).flatMap((part: any) => {
    const shape = (part?.shape === "sphere" ? "ellipsoid" : part?.shape === "cone" ? "cylinder" : part?.shape) as HoloPart["shape"];
    if (!Object.hasOwn(SIZES, String(shape))) return [];
    const size = (Array.isArray(part.size) ? part.size : [part.size]).map((value: unknown) => Math.abs(number(value)));
    if (shape === "ellipsoid" && size.length === 1) size.push(size[0], size[0]);
    if (size.length < SIZES[shape] || size.slice(0, SIZES[shape]).some(Number.isNaN) || (SIZES[shape] && !size.some((value: number) => value > 0))) return [];
    const width = POINTS[shape] ?? 0;
    const points: number[][] = width ? (Array.isArray(part.points) ? part.points : []).slice(0, 48)
      .map((point: unknown) => (Array.isArray(point) ? point.slice(0, width).map((value) => number(value)) : []))
      .filter((point: number[]) => point.length === width && !point.some(Number.isNaN)) : [];
    if (width && points.length < (shape === "extrude" ? 3 : 2)) return [];
    return [{
      name: words(part.name, 40) || "Part", shape, size: size.slice(0, 3).map((value: number) => value || 0), points, at: triple(part.at), turn: triple(part.turn, 360),
      tone: Math.max(0, Math.min(2, Math.round(number(part.tone)) || 0)), mirror: ["x", "y", "z"].includes(part.mirror) ? part.mirror : "",
      ring: count(part.ring, 48), row: count(part.row, 24), step: triple(part.step), soft: Math.max(0, Math.min(1, number(part.soft) || 0)), color: isColor(part.color) ? part.color : "",
      sweep: Math.max(20, Math.min(360, number(part.sweep, 360) || 360)), inside: part.inside === true,
    } satisfies HoloPart];
  });
  const { recolor } = data ?? {};
  return parts.length < few ? null : { title: words(data.title, 58) || "Hologram", note: words(data.note, 240), parts,
    ...(["half", "quarter", "split"].includes(data.cut) ? { cut: data.cut as Opening } : {}), ...(isColor(recolor?.from) && isColor(recolor?.to) ? { recolor: { from: recolor.from, to: recolor.to } } : {}) };
}

type Ask = (message: string, options: Options) => Promise<Reply>;
export type Photo = { mime: string; data: string; title: string };

/** A design with fewer parts than this gets a second try. */
const FEW_PARTS = 12;
const picture = (data: string): Frame => ({ mime: "image/jpeg", data, label: "hologram", about: "a sheet with four views of the current model. Top left: from the side, camera on +z. Top right: from the front, camera on +x. Bottom left: from above, front to the right. Bottom right: three-quarter view" });
const reference = (photo: Photo): Frame => ({ ...photo, label: "photo", about: `a reference photo found by a search, titled "${photo.title.slice(0, 80)}". Ignore it if it shows something else` });

async function design(ask: Ask, message: string, images: Frame[]): Promise<HoloSpec | null> {
  const reply = await ask(message, { system: SYSTEM, json: true, maxTokens: 32000, budgetMs: 150000, thinking: "medium", models: STRONG_MODELS, images });
  if (!reply.ok) throw new Error(reply.text);
  const spec = parseHologram(reply.text);
  return spec && { ...spec, by: reply.model };
}

/** The first design of a new object, from photos of the real thing. */
export async function draftHologram(ask: Ask, subject: string, photos: Photo[]): Promise<HoloSpec> {
  const message = `Make a hologram of: ${subject}`;
  const first = await design(ask, message, photos.map(reference));
  if (first && first.parts.length >= FEW_PARTS) return first;
  const second = await design(ask, `${message}\nYour last design had only ${first?.parts.length ?? 0} usable parts. Build it in much more detail.`, photos.map(reference)).catch(() => null);
  const best = [first, second].filter((spec) => spec !== null).sort((a, b) => b.parts.length - a.parts.length)[0];
  if (!best) throw new Error("The design came back incomplete. Ask me again.");
  return best;
}

/** The designer looks at pictures of its own draft and corrects it. A worse or failed correction leaves the draft as it was. */
export async function reviewHologram(ask: Ask, subject: string, draft: HoloSpec, views: string, photos: Photo[]): Promise<HoloSpec> {
  const message = `You made this model of: ${subject}\n${JSON.stringify({ ...draft, by: undefined })}\n
The pictures show how it really looks${photos.length ? ", and the real thing" : ""}. Judge it like a strict art director: is the outline right from the side, the front and above? Are the proportions and angles right? Does any part float, stick out, point the wrong way, or sit in the wrong place? Is a flat slab standing in for a shaped form? What typical detail is missing?
Reply with JSON: {"faults": [up to 8 short strings], "title", "note", "parts"}, where "parts" is the complete corrected model, not only the changes.`;
  try {
    const fixed = await design(ask, message, [picture(views), ...photos.map(reference)]);
    return fixed && fixed.parts.length >= draft.parts.length * 0.6 ? { ...fixed, title: draft.title } : draft;
  } catch (error) {
    console.warn("The hologram was not corrected -", error);
    return draft;
  }
}

/**
 * A ready-made model cannot be reshaped, but it can be cut open, get new parts, inside or outside, and change a color. For
 * anything else the AI builds a new object after its pictures.
 */
async function changeModel(ask: Ask, wish: string, base: HoloSpec, views: string, size: number[]): Promise<HoloSpec> {
  const now = { cut: base.cut ?? "", recolor: base.recolor, parts: base.parts };
  const reply = await ask(`On show is a ready-made, detailed 3D model of: ${base.title}. The picture shows it${size.length ? `. It is centred on the origin and measures ${size.map((value) => value.toFixed(2)).join(" x ")} units (x, y, z)` : ""}.
What was changed so far: ${JSON.stringify(now)}
Change it as asked: ${wish}

You cannot reshape the model itself. Decide first: can the wish be met by cutting it open, adding parts to it, or changing one of its colors? Then keep it, because it looks far better than anything built from solids. Reply with
{"title": the name, with a word on the change, "note": one spoken sentence about what can be seen now, "keep": true, "cut": "", "half", "quarter" or "split", "recolor": {"from": "#rrggbb", "to": "#rrggbb"}, "parts": [...]}
- "cut" opens the model, never your parts. "half": the front half (z above 0) is taken away. "quarter": the front right quarter (x and z above 0) is taken away. "split": the left and right half slide apart along x, and what you put in the middle stays there, whole. Use split when asked to split it or break it in two, quarter or half to look inside.
- The model is an empty shell. When it is opened, build what is really inside with your parts, in the right places, sizes and colors: 3 to 30 parts, each with its real name. They must fit inside the model. With "half" give round parts "sweep": 180, with "quarter" "sweep": 270, so that their cut faces lie in the opening; the largest should almost touch the shell from inside. With "split" leave sweep out.
- "recolor" exchanges one color of the model, as you see it in the picture, for another. Leave it out when no color changes.
- "parts" also holds what was added before, unless the wish removes it.
Only when none of this can meet the wish, because the outer shape itself has to change, reply with a complete new model: {"title", "note", "keep": false, "parts": [...]}, made as described, after the picture.`, {
    system: SYSTEM, json: true, maxTokens: 32000, budgetMs: 150000, thinking: "medium", models: STRONG_MODELS, images: views ? [picture(views)] : [],
  });
  if (!reply.ok) throw new Error(reply.text);
  const keep = !/"keep"\s*:\s*false/.test(reply.text);
  const spec = parseHologram(reply.text, keep ? 0 : 3);
  if (!spec || (keep && !spec.cut && !spec.recolor && !spec.parts.length && !(base.cut || base.recolor || base.parts.length))) throw new Error("I could not work out that change. Tell me in other words what it should look like.");
  // What the AI puts in must not fall to its own cut.
  return keep ? { ...spec, model: base.model, parts: spec.parts.map((part) => ({ ...part, inside: true })) } : { ...spec, by: reply.model };
}

/** Changes the object on show as the user asked. `size` is what a ready-made model measures. */
export async function changeHologram(ask: Ask, wish: string, base: HoloSpec, views: string, size: number[] = []): Promise<HoloSpec> {
  if (base.model) return changeModel(ask, wish, base, views, size);
  const spec = await design(ask, `This is the current hologram:\n${JSON.stringify({ ...base, by: undefined })}\n\nChange it as asked and return the complete new model: ${wish}`, views ? [picture(views)] : []);
  if (!spec) throw new Error("The design came back incomplete. Ask me again.");
  return spec;
}
