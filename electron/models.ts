/**
 * Real 3D models for holograms. Sketchfab's search needs no account, but its downloads do. Objaverse is an open copy of
 * about 800,000 of its Creative Commons models from before 2023, so those can be fetched without one.
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { promisify } from "node:util";
import { gunzip } from "node:zlib";
import type { Options, Reply } from "./agent.ts";
import { createHash } from "node:crypto";
import { fileOf, libraryModel } from "../src/library.ts";

export type Credit = { uid: string; author: string; license: string; url: string };
export type Found = Credit & { name: string; thumbnail: string };
type Ask = (message: string, options: Options) => Promise<Reply>;

const OBJAVERSE = "https://huggingface.co/datasets/allenai/objaverse/resolve/main";
const MAX_BYTES = 45_000_000, MAX_FACES = 600_000, KEEP = 30;
const RECORD = 18;
export const isUid = (value: unknown): value is string => typeof value === "string" && /^[0-9a-f]{32}$/.test(value);

/** Which of Objaverse's 160 folders each model is in: 16 bytes of id and 2 of folder, sorted by the first 2 bytes. */
export async function packIndex(json: string): Promise<Buffer> {
  const ids: string[] = [], folders: number[] = [];
  const entry = /"([0-9a-f]{32})"\s*:\s*"glbs\/000-(\d{3})\//g;
  for (let match = entry.exec(json); match; match = entry.exec(json)) {
    ids.push(match[1]);
    folders.push(Number(match[2]));
    // The windows need this process too.
    if (ids.length % 40000 === 0) await new Promise((resolve) => setImmediate(resolve));
  }
  const bucket = (id: string) => parseInt(id.slice(0, 4), 16);
  const starts = new Uint32Array(65537);
  for (const id of ids) starts[bucket(id) + 1] += 1;
  for (let index = 1; index < starts.length; index += 1) starts[index] += starts[index - 1];
  const packed = Buffer.alloc(ids.length * RECORD);
  ids.forEach((id, index) => {
    const at = starts[bucket(id)]++ * RECORD;
    packed.write(id, at, "hex");
    packed.writeUInt16LE(folders[index], at + 16);
  });
  return packed;
}

export function folderOf(index: Buffer, uid: string): string | null {
  const wanted = Buffer.from(uid, "hex");
  const key = wanted.readUInt16BE(0);
  let low = 0, high = index.length / RECORD;
  while (low < high) { const middle = (low + high) >> 1; if (index.readUInt16BE(middle * RECORD) < key) low = middle + 1; else high = middle; }
  for (let at = low * RECORD; at < index.length && index.readUInt16BE(at) === key; at += RECORD) {
    if (wanted.equals(index.subarray(at, at + 16))) return `000-${String(index.readUInt16LE(at + 16)).padStart(3, "0")}`;
  }
  return null;
}

const getJson = async (url: string, signal?: AbortSignal): Promise<any> => {
  const response = await fetch(url, { signal: AbortSignal.any([AbortSignal.timeout(12000), ...(signal ? [signal] : [])]) });
  if (!response.ok) throw new Error(`HTTP ${response.status} from ${new URL(url).host}`);
  return response.json();
};

/** Search results that are free to use, not too heavy, and safe to show. Best match first. */
export function parseSearch(data: any): Found[] {
  return (Array.isArray(data?.results) ? data.results : []).flatMap((item: any) => {
    if (!isUid(item?.uid) || item.isAgeRestricted || !item.isDownloadable || Number(item.faceCount) > MAX_FACES || Number(item.archives?.glb?.size) > MAX_BYTES) return [];
    const images = (item.thumbnails?.images ?? []).filter((image: any) => /^https:\/\/media\.sketchfab\.com\//.test(image?.url));
    const thumbnail = images.sort((a: any, b: any) => Math.abs(a.width - 400) - Math.abs(b.width - 400))[0]?.url;
    if (!thumbnail) return [];
    return [{ uid: item.uid, name: String(item.name ?? "").slice(0, 80), thumbnail, author: String(item.user?.displayName ?? "unknown").slice(0, 60), license: String(item.license?.label ?? "Creative Commons").slice(0, 60), url: `https://sketchfab.com/3d-models/${item.uid}` }];
  });
}

export class Models {
  #folder: string;
  #index: Buffer | null = null;
  constructor(folder: string) { this.#folder = folder; }

  #path = (uid: string) => join(this.#folder, `${uid}.glb`);

  async #objaverse(onStage: (text: string) => void, signal?: AbortSignal): Promise<Buffer> {
    const file = join(this.#folder, "objaverse.idx");
    if (!this.#index && existsSync(file)) this.#index = readFileSync(file);
    if (!this.#index) {
      onStage("Getting the model catalogue, once");
      const response = await fetch(`${OBJAVERSE}/object-paths.json.gz`, { signal });
      if (!response.ok) throw new Error(`The model catalogue answered HTTP ${response.status}.`);
      const index = await packIndex((await promisify(gunzip)(Buffer.from(await response.arrayBuffer()))).toString("latin1"));
      if (index.length < 1000 * RECORD) throw new Error("The model catalogue was incomplete.");
      mkdirSync(this.#folder, { recursive: true });
      writeFileSync(`${file}.new`, index);
      renameSync(`${file}.new`, file);
      this.#index = index;
    }
    return this.#index;
  }

  /** Models of a subject that this PC can actually get. */
  async search(subject: string, token: string, skip: string[], onStage: (text: string) => void, signal?: AbortSignal): Promise<Found[]> {
    const index = token ? null : await this.#objaverse(onStage, signal);
    onStage("Looking for a model");
    const found: Found[] = [];
    let url: string | null = `https://api.sketchfab.com/v3/search?${new URLSearchParams({ type: "models", q: subject, downloadable: "true", archives_flavours: "false", count: "24" })}`;
    for (let page = 0; url && page < 4 && found.length < 8; page += 1) {
      const data = await getJson(url, signal);
      found.push(...parseSearch(data).filter(({ uid }) => !skip.includes(uid) && (!index || folderOf(index, uid))));
      url = typeof data.next === "string" && data.next.startsWith("https://api.sketchfab.com/") ? data.next : null;
    }
    return found.slice(0, 8);
  }

  /** The model as a file on this PC, downloaded if needed. */
  async file(uid: string, token: string, signal?: AbortSignal): Promise<string> {
    const target = this.#path(uid);
    if (existsSync(target)) { const now = new Date(); utimesSync(target, now, now); return target; }
    const kept = libraryModel(uid);
    let url = kept ? fileOf(kept) : "";
    if (!url && token) {
      const response = await fetch(`https://api.sketchfab.com/v3/models/${uid}/download`, { headers: { Authorization: `Token ${token}` }, signal });
      if (response.status === 401 || response.status === 403) throw new Error("Sketchfab did not accept the token. Check it in Settings, AI.");
      url = response.ok ? String((await response.json())?.glb?.url ?? "") : "";
    }
    if (!url.startsWith("https://")) {
      const folder = folderOf(await this.#objaverse(() => undefined, signal), uid);
      if (!folder) throw new Error("That model cannot be downloaded.");
      url = `${OBJAVERSE}/glbs/${folder}/${uid}.glb`;
    }
    const response = await fetch(url, { signal: AbortSignal.any([AbortSignal.timeout(90000), ...(signal ? [signal] : [])]) });
    if (!response.ok || Number(response.headers.get("content-length")) > MAX_BYTES * 1.5) throw new Error(`The model could not be downloaded (HTTP ${response.status}).`);
    const bytes = Buffer.from(await response.arrayBuffer());
    if (bytes.toString("latin1", 0, 4) !== "glTF") throw new Error("The download was not a 3D model.");
    if (kept && createHash("sha256").update(bytes).digest("hex") !== kept.sha256) throw new Error("The download was not the model that was expected.");
    mkdirSync(this.#folder, { recursive: true });
    writeFileSync(`${target}.new`, bytes);
    renameSync(`${target}.new`, target);
    this.#prune();
    return target;
  }

  #prune() {
    const files = readdirSync(this.#folder).filter((name) => name.endsWith(".glb")).map((name) => join(this.#folder, name)).sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs);
    for (const old of files.slice(KEEP)) rmSync(old, { force: true });
  }
}

/** Lets the AI look at the thumbnails, because names lie. Returns null when none of them shows the subject. */
export async function choose(ask: Ask, subject: string, found: Found[]): Promise<{ model: Found; title: string; note: string } | null> {
  const seen = (await Promise.all(found.map(async (model) => {
    try {
      const response = await fetch(model.thumbnail, { signal: AbortSignal.timeout(6000) });
      const mime = (response.headers.get("content-type") ?? "").split(";")[0];
      const bytes = Buffer.from(await response.arrayBuffer());
      return response.ok && /^image\/(?:jpeg|png|webp)$/.test(mime) && bytes.length < 2_000_000 ? [{ model, mime, data: bytes.toString("base64") }] : [];
    } catch { return []; }
  }))).flat();
  if (!seen.length) return null;
  const reply = await ask(`The user wants to see: ${subject}\nThe pictures show 3D models, numbered from 1:\n${seen.map(({ model }, index) => `${index + 1}. ${model.name}`).join("\n")}`, {
    system: `You choose the 3D model for a hologram. Pick the one that shows exactly what the user asked for, complete, recognisable, detailed and in good colors. Prefer the thing alone over a scene, a diorama, a logo, or a copy with other objects.
Reply with JSON only: {"pick": number, or 0 when none of them shows the subject, "title": a short name for it, "note": one spoken sentence with an interesting fact about the real thing}.`,
    json: true, maxTokens: 400, budgetMs: 30000,
    images: seen.map(({ mime, data, model }, index) => ({ mime, data, label: "model", about: `model ${index + 1}, "${model.name}"` })),
  });
  if (!reply.ok) throw new Error(reply.text);
  let choice: any;
  try { choice = JSON.parse(reply.text.slice(reply.text.indexOf("{"), reply.text.lastIndexOf("}") + 1)); } catch { return null; }
  const picked = seen[Number(choice.pick) - 1];
  return picked ? { model: picked.model, title: String(choice.title || picked.model.name).slice(0, 58), note: String(choice.note ?? "").slice(0, 240) } : null;
}
