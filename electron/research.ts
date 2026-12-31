/**
 * Research jobs. A job gathers free web sources, turns them into blocks (text, chart, figure, image tiles) and lays them
 * out one by one while the research card shows progress. The AI writes the blocks from the sources; without an AI a
 * plain report is built straight from them.
 */
import { newId } from "./memory.ts";
import type { Reply } from "./agent.ts";
import { commonsImages, searchDuckDuckGo, searchWikipedia, wikiExtract } from "./web.ts";
import type { ImageData, SearchResult } from "./web.ts";
import type { ResearchBlockPayload, ResearchJobPayload } from "../src/hud/types.ts";
import { topicFromPrompt } from "../src/hud/intents.ts";

type Doc = { title: string; url: string; text: string; image: string };
type AskJson = (prompt: string, system: string) => Promise<Reply>;
const MAX_BLOCKS = 9;
const MAX_JOBS = 40;

const SYSTEM_PROMPT = "You are NOKTO's research analyst. You turn gathered source material into a compact dashboard of 'blocks'. "
  + "Use ONLY facts that appear in the provided sources. Never invent numbers, dates, names or quotes. "
  + "If the sources do not contain enough numeric data for a chart or figure, leave that block out. "
  + "Reply with a single JSON object and nothing else.";

const buildPrompt = (topic: string, docs: Doc[]) => `RESEARCH TOPIC: ${topic}

SOURCES:
${docs.map((doc, index) => `[${index + 1}] ${doc.title} - ${doc.url}\n${doc.text.slice(0, 2400)}\n`).join("\n")}
Return JSON in exactly this shape:
{
  "summary": "two short spoken sentences telling the user what you found",
  "blocks": [
    {"type": "text", "kicker": "Short label", "title": "Headline", "pages": ["paragraph under 340 chars", "optional second paragraph"], "source": 1},
    {"type": "chart", "kicker": "Short label", "title": "What is compared", "labels": ["A", "B", "C"], "values": [3, 2, 1], "unit": "unit or empty", "caption": "one sentence naming the source and caveats", "source": 2},
    {"type": "figure", "kicker": "Year or category", "value": "short value such as 20m or 4.2%", "label": "what the number measures", "caption": "context and caveats", "source": 1}
  ]
}
Rules: 4 to 7 blocks; at least 3 text blocks; add a chart only when a source lists 3 or more comparable numbers (max 6 bars, labels under 14 chars); add a figure only for one standout number that is stated in a source; headlines under 48 chars in sentence case, never all capitals; every block cites a source number.`;

const text = (value: unknown, limit: number) => String(value ?? "").trim().slice(0, limit);
const sentences = (value: string) => value.split(/(?<=[.!?])\s+(?=[A-Z0-9"'(])/).map((part) => part.trim()).filter(Boolean);

/** Split long text into short pages on sentence boundaries. */
export function paginate(value: string, size = 360, limit = 3): string[] {
  const pages: string[] = [];
  let current = "";
  for (const sentence of sentences(value)) {
    if (current && current.length + sentence.length + 1 > size) { pages.push(current); current = sentence; }
    else current = `${current} ${sentence}`.trim();
  }
  if (current) pages.push(current);
  return pages.slice(0, limit).map((page) => page.slice(0, size + 120));
}

/** The model's answer is untrusted: keep only blocks that are complete, so a malformed reply cannot break the wall. */
export function blocksFromAi(raw: string, docs: Doc[]): { summary: string; blocks: ResearchBlockPayload[] } {
  let payload: any;
  try { payload = JSON.parse(raw.slice(raw.indexOf("{"), raw.lastIndexOf("}") + 1)); } catch { return { summary: "", blocks: [] }; }
  const blocks: ResearchBlockPayload[] = [];
  for (const item of Array.isArray(payload?.blocks) ? payload.blocks : []) {
    if (blocks.length >= MAX_BLOCKS) break;
    if (!item || typeof item !== "object") continue;
    const base = { id: newId("blk"), kicker: text(item.kicker, 34), title: text(item.title, 70), source: docs[Number(item.source) - 1]?.url ?? "" };
    if (item.type === "text" && Array.isArray(item.pages)) {
      const pages = item.pages.map((page: unknown) => text(page, 480)).filter(Boolean).slice(0, 3);
      if (base.title && pages.length) blocks.push({ ...base, type: "text", pages });
    } else if (item.type === "chart" && Array.isArray(item.labels) && Array.isArray(item.values)) {
      const labels = item.labels.slice(0, 6).map((label: unknown) => text(label, 16));
      const values = item.values.slice(0, labels.length).map((value: unknown) => Number.parseFloat(String(value).replace(/,/g, "")));
      if (labels.length >= 3 && values.length === labels.length && values.every(Number.isFinite)) {
        blocks.push({ ...base, type: "chart", chart: { labels, values, unit: text(item.unit, 18), caption: text(item.caption, 220) } });
      }
    } else if (item.type === "figure") {
      const figure = { value: text(item.value, 12), label: text(item.label, 90), caption: text(item.caption, 220), tag: "FACT" };
      if (figure.value && figure.label) blocks.push({ ...base, title: "", type: "figure", figure });
    }
  }
  return { summary: text(payload?.summary, 400), blocks };
}

const FIGURE = /(?<![\w.$])(\$?\d{1,3}(?:,\d{3})+|\$?\d+(?:\.\d+)?)\s?(million|billion|trillion|thousand|percent|%)(?!\w)/i;
const UNIT: Record<string, string> = { million: "M", billion: "B", trillion: "T", thousand: "K", percent: "%", "%": "%" };

export function blocksFromSources(topic: string, docs: Doc[]): { summary: string; blocks: ResearchBlockPayload[] } {
  const blocks: ResearchBlockPayload[] = docs.slice(0, 3).flatMap((doc, index) => {
    const pages = paginate(doc.text);
    return pages.length ? [{ id: newId("blk"), type: "text" as const, kicker: `Source ${index + 1}`, title: doc.title.slice(0, 48), pages, source: doc.url }] : [];
  });
  const found = docs.slice(0, 2).flatMap((doc) => sentences(doc.text).slice(0, 24).map((sentence) => ({ doc, sentence, match: sentence.match(FIGURE) }))).find((item) => item.match);
  if (found?.match) {
    blocks.push({
      id: newId("blk"), type: "figure", kicker: found.doc.title.slice(0, 34), source: found.doc.url,
      figure: { value: found.match[1] + UNIT[found.match[2].toLowerCase()], label: found.sentence.slice(0, 90), caption: `Stated in ${found.doc.title}.`, tag: "FACT" },
    });
  }
  return { summary: sentences((docs[0]?.text ?? "").split("\n")[0]).slice(0, 2).join(" ").slice(0, 300) || `I gathered sources on ${topic}.`, blocks };
}

export const jobs = new Map<string, ResearchJobPayload>();

export function createJob(prompt: string): ResearchJobPayload {
  while (jobs.size >= MAX_JOBS) jobs.delete(jobs.keys().next().value!);
  const topic = topicFromPrompt(prompt);
  const job: ResearchJobPayload = {
    id: newId("res"), topic, title: topic.replace(/\s+/g, " ").replace(/^./, (letter) => letter.toUpperCase()).slice(0, 60), status: "running", stage: "Starting",
    progress: 0, blocks: [], sources: [], summary: "", provider: "", error: "", memory_node_id: "",
  };
  jobs.set(job.id, job);
  return job;
}

/** A search always finds something. Pages that share no real word with the topic do not belong in a report. */
export function aboutTopic(topic: string, { title, text: body }: { title: string; text: string }) {
  const words = [...new Set((topic.toLowerCase().match(/[\p{L}\d]{3,}/gu) ?? []).filter((word) => !/^(?:the|and|for|are|was|who|what|how|why|when|with|about|from|into|does|this|that|these|those|them|his|her|its|their|your|best|most|more|than|vs|versus)$/.test(word)).map((word) => word.replace(/(?:ies|es|s|ing|ed|y)$/, "")))];
  const page = `${title} ${body.slice(0, 1200)}`.toLowerCase();
  // The longest word says most about the topic, and among equals the last one.
  const [main] = [...words].reverse().sort((a, b) => b.length - a.length);
  return !words.length || title.toLowerCase().includes(main) || words.filter((word) => page.includes(word)).length > words.length / 2;
}

/** One source failing should thin the report, not end it. */
const attempt = async <T,>(work: Promise<T>, fallback: T): Promise<T> => {
  try { return await work; } catch (error) { console.warn("Research source failed -", error); return fallback; }
};

export async function runJob(job: ResearchJobPayload, ask: AskJson, remember: (job: ResearchJobPayload) => string, tileDelayMs = 450) {
  const step = (stage: string, progress: number) => { job.stage = stage; job.progress = progress; };
  try {
    step("Searching the web", 0.08);
    let hits: SearchResult[] = await attempt(searchWikipedia(job.topic), []);
    const wikiTitles = hits.slice(0, 3).map((hit) => hit.title);
    if (hits.length < 2) hits = [...hits, ...await attempt(searchDuckDuckGo(job.topic, 4), [])];
    job.sources = hits.slice(0, 6);

    step("Reading sources", 0.25);
    const pages = await Promise.all(wikiTitles.map((title) => attempt(wikiExtract(title), null)));
    const docs: Doc[] = pages.filter((page) => page !== null && page.text !== "") as Doc[];
    for (const hit of hits.slice(wikiTitles.length)) if (hit.snippet && docs.length < 5) docs.push({ title: hit.title, url: hit.url, text: hit.snippet, image: "" });
    if (!docs.length) throw new Error("No sources could be reached. Check your internet connection.");
    docs.splice(0, docs.length, ...docs.filter((doc) => aboutTopic(job.topic, doc)));
    if (!docs.length) throw new Error(`I found nothing that is really about “${job.topic}”. Try it in other words.`);
    job.sources = docs.map((doc) => ({ title: doc.title, url: doc.url, snippet: doc.text.slice(0, 160) }));

    step("Finding images", 0.62);
    const leads: ImageData[] = docs.filter((doc) => doc.image).map((doc) => ({ url: doc.image, caption: doc.title, credit: "Wikipedia" }));
    const images = [...leads, ...await attempt(commonsImages(job.topic), [])].slice(0, 4);

    step("Writing the report", 0.74);
    const reply = await ask(buildPrompt(job.topic, docs), SYSTEM_PROMPT);
    let report = reply.ok ? blocksFromAi(reply.text, docs) : { summary: "", blocks: [] };
    job.provider = reply.provider;
    if (report.blocks.length < 2) { report = blocksFromSources(job.topic, docs); job.provider = "sources-only"; }
    job.summary = report.summary || `I finished researching ${job.topic}.`;

    // Interleave photos so the wall mixes media with text.
    images.forEach((image, index) => report.blocks.splice(2 + index * 2, 0, {
      id: newId("blk"), type: "image", kicker: docs[0].title.slice(0, 34), title: image.caption.slice(0, 48), image, source: docs[0].url,
    }));

    for (const [index, block] of report.blocks.entries()) {
      step("Laying it out", 0.88 + 0.1 * (index + 1) / report.blocks.length);
      job.blocks.push(block);
      await new Promise((resolve) => setTimeout(resolve, tileDelayMs));
    }
    job.memory_node_id = remember(job);
    step("Done", 1);
    job.status = "done";
  } catch (error) {
    job.error = error instanceof Error ? error.message : String(error);
    job.stage = "Failed";
    job.status = "error";
  }
}
