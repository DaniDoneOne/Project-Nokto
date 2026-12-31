/** The memory graph: one JSON file in the user's app-data folder. */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { randomBytes } from "node:crypto";
import { KNOWLEDGE } from "./knowledge.ts";

export type GraphNode = { id: string; label: string; kind: string; detail: string; x: number; y: number; active?: boolean };
export type GraphEdge = { source: string; target: string; label: string };
type Graph = { nodes: GraphNode[]; edges: GraphEdge[]; updated_at: string };

export const newId = (prefix: string) => `${prefix}-${randomBytes(4).toString("hex")}`;

const seed = (): Graph => ({
  nodes: [{ id: "nokto", label: "NOKTO", kind: "agent", detail: "The core. Everything NOKTO remembers grows from here.", x: 50, y: 48, active: true }],
  edges: [],
  updated_at: new Date().toISOString(),
});
/** Made-up example memories that versions before 2.0 started with. */
const EXAMPLES = new Set(["maya", "table-12", "reservation", "ramen"]);

/** Write to a temporary file first, so a crash mid-write cannot destroy the saved file. */
export function writeJson(path: string, value: unknown) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(`${path}.tmp`, JSON.stringify(value));
  renameSync(`${path}.tmp`, path);
}

/** A file that changes several times during one answer. It is written once, a moment later, so that nothing waits for the disk. */
class Saved {
  #timer: NodeJS.Timeout | undefined;
  #path: string;
  #value: () => unknown;
  constructor(path: string, value: () => unknown) { this.#path = path; this.#value = value; }
  later() { this.#timer ??= setTimeout(() => this.now(), 700); }
  now() { if (!this.#timer) return; clearTimeout(this.#timer); this.#timer = undefined; writeJson(this.#path, this.#value()); }
}

/** Words that say nothing about the subject. */
const EMPTY = new Set("the and for are was were what when where which who whom whose why how does did you your yours can could would will should shall may might must have has had his her hers its our their them they this that these those with without from into about over under than then there here not but some any all more most much many very just also only tell show give make explain know think like want need please nokto vektra".split(" "));
const stems = (text: string) => new Set((text.toLowerCase().match(/[\p{L}\d]+/gu) ?? []).filter((word) => word.length > 2 && !EMPTY.has(word)).map((word) => (word.length > 4 ? word.replace(/ies$/, "y").replace(/(?:es|s|ing|ed)$/, "") : word)));

export class Memory {
  #saved: Saved;
  #graph: Graph;

  constructor(path: string) {
    this.#saved = new Saved(path, () => this.#graph);
    this.#graph = seed();
    if (!existsSync(path)) return;
    try {
      const saved = JSON.parse(readFileSync(path, "utf8"));
      if (!Array.isArray(saved.nodes) || !Array.isArray(saved.edges)) throw new Error("not a memory graph");
      this.#graph = saved;
      // Before 3.0 the app, and with it the core of the graph, had another name.
      const now = (id: string) => (id === "cisco" ? "nokto" : id);
      for (const node of saved.nodes as GraphNode[]) { if (node.id === "cisco") Object.assign(node, seed().nodes[0]); node.detail = String(node.detail ?? "").replace(/^What CISCO knows/, "What NOKTO knows"); }
      for (const edge of saved.edges as GraphEdge[]) Object.assign(edge, { source: now(edge.source), target: now(edge.target) });
      this.#remove((node) => EXAMPLES.has(node.id));
    } catch (error) {
      // Keep the unreadable file for recovery instead of overwriting it on the next save.
      renameSync(path, `${path}.broken-${Date.now()}`);
      console.error("memory.json was unreadable and has been set aside:", error);
    }
  }

  /** Removes nodes and re-attaches what hung below them to NOKTO, so nothing is left floating. */
  #remove(match: (node: GraphNode) => boolean) {
    const gone = new Set(this.#graph.nodes.filter((node) => node.id !== "nokto" && match(node)).map((node) => node.id));
    if (!gone.size) return;
    const orphans = this.#graph.edges.filter((edge) => gone.has(edge.source) && !gone.has(edge.target));
    this.#graph.nodes = this.#graph.nodes.filter((node) => !gone.has(node.id));
    this.#graph.edges = this.#graph.edges.filter((edge) => !gone.has(edge.source) && !gone.has(edge.target));
    for (const { target, label } of orphans) {
      if (target !== "nokto" && !this.#graph.edges.some((edge) => edge.target === target)) this.#graph.edges.push({ source: "nokto", target, label });
    }
  }

  /** Forget one memory and its own source links, or everything with "all". */
  forget(id: string) {
    const sources = new Set(this.#graph.edges.filter((edge) => edge.source === id && edge.label === "supported by").map((edge) => edge.target));
    this.#remove((node) => id === "all" || node.id === id || sources.has(node.id));
    this.#saved.later();
  }

  flush() { this.#saved.now(); }

  /** Adds what NOKTO knows from the start, as far as it is not there. Returns how much was new. */
  learn(): number {
    const known = new Set(this.#graph.nodes.map((node) => node.id)), before = known.size;
    const add = (parent: string, { id, label, detail }: { id: string; label: string; detail: string }) => {
      if (known.has(id)) return;
      known.add(id);
      this.#graph.nodes.push({ id, label, kind: "memory", detail, x: 50, y: 50 });
      this.#graph.edges.push({ source: parent, target: id, label: "knows" });
    };
    for (const subject of KNOWLEDGE) { add("nokto", subject); for (const fact of subject.facts) add(subject.id, fact); }
    this.#saved.later();
    return known.size - before;
  }

  /** The memories that have to do with a question, best first. Rare words count more than common ones. */
  recall(question: string, most = 5): GraphNode[] {
    const wanted = stems(question);
    if (!wanted.size) return [];
    const entries = this.#graph.nodes.filter((node) => node.kind === "memory").map((node) => ({ node, label: stems(node.label), detail: stems(node.detail) }));
    const weight = new Map([...wanted].map((word) => [word, Math.log(1 + entries.length / (1 + entries.filter(({ label, detail }) => label.has(word) || detail.has(word)).length))]));
    const all = [...weight.values()].reduce((sum, value) => sum + value, 0);
    return entries.map(({ node, label, detail }) => ({ node, score: [...weight].reduce((sum, [word, value]) => sum + (label.has(word) ? value * 1.4 : detail.has(word) ? value : 0), 0) / all }))
      .filter(({ score }) => score > 0.42).sort((a, b) => b.score - a.score).slice(0, most).map(({ node }) => node);
  }

  node(id: unknown) { return this.#graph.nodes.find((node) => node.id === id); }

  remember(message: string, answer: string, sources: Array<{ title: string; url: string }>, parentId = "nokto"): string {
    const { nodes, edges } = this.#graph;
    const id = newId("research");
    nodes.push({ id, label: message.slice(0, 80), kind: "memory", detail: answer.slice(0, 900), x: 18 + (nodes.length * 17) % 65, y: 18 + (nodes.length * 23) % 65, active: true });
    edges.push({ source: parentId, target: id, label: parentId === "nokto" ? "researched" : "continued" });
    for (const source of sources.slice(0, 3)) {
      const sourceId = newId("source");
      nodes.push({ id: sourceId, label: source.title.slice(0, 60), kind: "place", detail: source.url, x: 15 + (nodes.length * 19) % 70, y: 15 + (nodes.length * 13) % 70 });
      edges.push({ source: id, target: sourceId, label: "supported by" });
    }
    this.#graph.updated_at = new Date().toISOString();
    this.#saved.later();
    return id;
  }

  /** The graph plus an evidence score and a reachable-branch count for every node. */
  scored() {
    const { nodes, edges } = this.#graph;
    const byId = new Map(nodes.map((node) => [node.id, node]));
    const children = new Map<string, string[]>(nodes.map((node) => [node.id, []]));
    const hasParent = new Set<string>();
    const evidence = new Map<string, number>();
    for (const edge of edges) {
      if (!byId.has(edge.source) || !byId.has(edge.target)) continue;
      children.get(edge.source)!.push(edge.target);
      hasParent.add(edge.target);
      if (/^(supported by|source)$/i.test(edge.label)) evidence.set(edge.source, (evidence.get(edge.source) ?? 0) + 1);
    }
    const reach = (id: string) => {
      const visited = new Set<string>();
      const pending = [...children.get(id)!];
      while (pending.length) {
        const next = pending.pop()!;
        if (visited.has(next) || byId.get(next)!.kind === "agent") continue;
        visited.add(next);
        pending.push(...children.get(next)!);
      }
      return visited.size + (hasParent.has(id) ? 1 : 0);
    };
    const counts = new Map(nodes.map((node) => [node.id, reach(node.id)]));
    // NOKTO stands for the whole graph, so it always has the highest count.
    counts.set("nokto", Math.max(nodes.length, ...[...counts].filter(([id]) => id !== "nokto").map(([, count]) => count + 1)));
    return {
      ...this.#graph,
      nodes: nodes.map((node) => ({
        ...node,
        confidence: Math.round((0.45 + 0.3 * Math.min(node.detail.trim().length / 240, 1) + 0.25 * Math.min((evidence.get(node.id) ?? 0) / 3, 1)) * 100) / 100,
        relationship_count: counts.get(node.id)!,
      })),
    };
  }
}

export type ChatTurn = { role: "user" | "assistant"; content: string; at: number };

/** The chat log. Both windows share it, and the model reads its tail as context. */
export class Conversation {
  #saved: Saved;
  turns: ChatTurn[] = [];

  constructor(path: string) {
    this.#saved = new Saved(path, () => this.turns);
    if (!existsSync(path)) return;
    try {
      const saved = JSON.parse(readFileSync(path, "utf8"));
      if (Array.isArray(saved)) this.turns = saved;
    } catch (error) {
      console.error("conversation.json was unreadable; starting a new chat:", error);
    }
  }

  add(role: ChatTurn["role"], content: string) {
    this.turns = [...this.turns, { role, content, at: Date.now() }].slice(-300);
    this.#saved.later();
  }

  flush() { this.#saved.now(); }

  clear() {
    this.turns = [];
    this.#saved.later();
  }
}
