/**
 * The AI that runs on this PC: llama.cpp's own server with a small open model. It is downloaded only when the user asks
 * for it, listens on 127.0.0.1 behind a random key, loads only when it is asked, and gives its memory back after two idle minutes.
 */
import { spawn } from "node:child_process";
import type { ChildProcess } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { createReadStream, createWriteStream, existsSync, mkdirSync, renameSync, rmSync, statSync } from "node:fs";
import { createServer } from "node:net";
import { constants, freemem, setPriority } from "node:os";
import { join } from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { Local } from "./agent.ts";

const BUILD = "b13810";
type File = { url: string; sha256: string; size: number };
/** The Vulkan build runs on NVIDIA, AMD and Intel graphics, and on the processor when there is none. */
const ENGINE: File = {
  url: `https://github.com/ggml-org/llama.cpp/releases/download/${BUILD}/llama-${BUILD}-bin-win-vulkan-x64.zip`,
  sha256: "7850b6925a12084c97f459ef95c710d979319f3fa1975d5f10f797418b9eb87a", size: 31227762,
};
/** Qwen3.5 (Apache 2.0), packed by Unsloth. */
export const MODELS: Record<string, File & { name: string }> = {
  "qwen3.5-4b": {
    name: "Qwen3.5 4B", size: 2740937888, sha256: "00fe7986ff5f6b463e62455821146049db6f9313603938a70800d1fb69ef11a4",
    url: "https://huggingface.co/unsloth/Qwen3.5-4B-GGUF/resolve/main/Qwen3.5-4B-Q4_K_M.gguf",
  },
  "qwen3.5-2b": {
    name: "Qwen3.5 2B", size: 1280835840, sha256: "aaf42c8b7c3cab2bf3d69c355048d4a0ee9973d48f16c731c0520ee914699223",
    url: "https://huggingface.co/unsloth/Qwen3.5-2B-GGUF/resolve/main/Qwen3.5-2B-Q4_K_M.gguf",
  },
};
const IDLE_SECONDS = 120;
/** What Windows, NOKTO and the user's other programs keep for themselves beside the model. */
const SPARE = 1.5e9;

export type LocalStatus = {
  state: "none" | "downloading" | "starting" | "ready" | "stopped" | "failed";
  model: string; progress: number; error: string; supported: boolean;
};

/** Streams a file to disk, and keeps it only when it is exactly the published one. A stopped download continues where it was. */
export async function fetchFile(file: File, target: string, onBytes: (count: number) => void, signal: AbortSignal) {
  const partial = `${target}.part`;
  const hash = createHash("sha256");
  let have = existsSync(partial) ? statSync(partial).size : 0;
  if (have >= file.size) { rmSync(partial); have = 0; }
  const response = await fetch(file.url, { headers: have ? { Range: `bytes=${have}-` } : {}, signal });
  if (!response.ok || !response.body) throw new Error(`The download failed (HTTP ${response.status}).`);
  if (have && response.status !== 206) have = 0; // the server started over
  if (have) {
    for await (const chunk of createReadStream(partial)) hash.update(chunk as Buffer);
  }
  let bytes = have;
  onBytes(bytes);
  const watch = new Transform({ transform(chunk, _encoding, done) { hash.update(chunk); bytes += chunk.length; onBytes(bytes); done(null, chunk); } });
  await pipeline(Readable.fromWeb(response.body as any), watch, createWriteStream(partial, { flags: have ? "a" : "w" }), { signal });
  if (hash.digest("hex") !== file.sha256) {
    rmSync(partial, { force: true });
    throw new Error("The downloaded file is damaged or was changed, so it was not installed. Try again.");
  }
  renameSync(partial, target);
}

const freePort = () => new Promise<number>((resolve, reject) => {
  const server = createServer().once("error", reject).listen(0, "127.0.0.1", () => {
    const address = server.address();
    server.close(() => resolve(typeof address === "object" && address ? address.port : 0));
  });
});
const run = (program: string, args: string[]) => new Promise<void>((resolve, reject) => {
  spawn(program, args, { stdio: "ignore", windowsHide: true }).once("error", reject).once("exit", (code) => (code ? reject(new Error(`The files could not be unpacked (${code}).`)) : resolve()));
});

export class LocalAi {
  #folder: string;
  #program: string;
  #process: ChildProcess | null = null;
  #server: Local = null;
  #work: AbortController | null = null;
  #failures = 0;
  status: LocalStatus;

  /** `program` replaces the downloaded server in tests. */
  #free: () => number;

  constructor(folder: string, program = "", free = freemem) {
    this.#free = free;
    this.#folder = folder;
    this.#program = program || join(folder, BUILD, "llama-server.exe");
    const model = Object.keys(MODELS).find(this.#installed);
    this.status = { state: model ? "stopped" : "none", model: model ?? "qwen3.5-4b", progress: 0, error: "", supported: process.platform === "win32" && process.arch === "x64" };
  }

  #modelPath = (model: string) => join(this.#folder, `${model}.gguf`);
  #installed = (model: string) => Boolean(MODELS[model]) && existsSync(this.#modelPath(model)) && existsSync(this.#program);

  /** It can answer, perhaps after a moment of loading. */
  get installed() { return this.#installed(this.status.model); }

  /** Where to ask. It is loaded only when somebody asks, because it takes gigabytes of memory. */
  async wake(): Promise<NonNullable<Local>> {
    if (!this.#process && this.status.state !== "starting") void this.start();
    for (const deadline = Date.now() + 60000; Date.now() < deadline;) {
      if (this.status.state === "ready" && this.#server) return this.#server;
      if (this.status.state !== "starting") break;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    throw new Error(this.status.error || "The AI on this PC is not ready.");
  }

  async install(model: string) {
    if (!MODELS[model]) throw new Error("Unknown model.");
    if (this.status.state === "downloading") return;
    this.stop();
    const work = this.#work = new AbortController();
    Object.assign(this.status, { state: "downloading", model, progress: 0, error: "" });
    try {
      mkdirSync(this.#folder, { recursive: true });
      const needEngine = !existsSync(this.#program);
      const total = MODELS[model].size + (needEngine ? ENGINE.size : 0);
      const show = (before: number) => (count: number) => { this.status.progress = (before + count) / total; };
      if (needEngine) {
        const zip = join(this.#folder, "engine.zip");
        await fetchFile(ENGINE, zip, show(0), work.signal);
        const target = join(this.#folder, BUILD);
        const fresh = `${target}.new`;
        rmSync(fresh, { recursive: true, force: true });
        mkdirSync(fresh);
        await run(join(process.env.SystemRoot ?? "C:\\Windows", "System32", "tar.exe"), ["-xf", zip, "-C", fresh]);
        rmSync(target, { recursive: true, force: true });
        renameSync(fresh, target);
        rmSync(zip, { force: true });
      }
      if (!existsSync(this.#modelPath(model))) await fetchFile(MODELS[model], this.#modelPath(model), show(total - MODELS[model].size), work.signal);
      for (const other of Object.keys(MODELS)) if (other !== model) rmSync(this.#modelPath(other), { force: true });
      this.#failures = 0;
      await this.start();
    } catch (error) {
      if (work.signal.aborted) Object.assign(this.status, { state: this.#installed(model) ? "stopped" : "none", progress: 0 });
      else Object.assign(this.status, { state: "failed", error: (error as Error).message });
    }
  }

  async start() {
    const { model } = this.status;
    if (!this.#installed(model) || this.#process) return;
    if (this.#free() < MODELS[model].size + SPARE) {
      Object.assign(this.status, { state: "stopped", error: "The AI on this PC needs more free memory. Close some programs, or use the smaller model." });
      return;
    }
    Object.assign(this.status, { state: "starting", error: "" });
    const key = randomBytes(24).toString("hex");
    const url = `http://127.0.0.1:${await freePort()}`;
    // Somebody may have stopped it while it looked for a port.
    if (this.status.state !== "starting") return;
    // The key goes through the environment, because other programs can read command lines.
    const child = spawn(this.#program, [
      "-m", this.#modelPath(model), "--host", "127.0.0.1", "--port", new URL(url).port, "--no-ui",
      "-c", "8192", "-np", "1", "--reasoning", "off", "--sleep-idle-seconds", String(IDLE_SECONDS),
      // Small bites: the graphics card draws the screen between them. In large ones the whole screen would stand still.
      "-b", "256", "-ub", "64",
    ], { env: { ...process.env, LLAMA_API_KEY: key }, stdio: ["ignore", "ignore", "pipe"], windowsHide: true });
    this.#process = child;
    // The window goes first: an answer may take a moment longer, but nothing on screen stutters.
    if (child.pid) try { setPriority(child.pid, constants.priority.PRIORITY_BELOW_NORMAL); } catch { /* It has already stopped. */ }
    let tail = "";
    child.stderr?.on("data", (chunk) => { tail = (tail + chunk).slice(-1500); });
    const ended = (why: string) => {
      if (this.#process !== child) return;
      this.#process = null;
      this.#server = null;
      this.#failures += 1;
      console.warn("The AI on this PC stopped -", why, tail);
      // A crash now and then is worth a restart; a crash every time is not.
      if (this.#failures < 3) { Object.assign(this.status, { state: "starting" }); setTimeout(() => void this.start(), 1500 * this.#failures); }
      else Object.assign(this.status, { state: "failed", error: "The AI could not start on this PC. Try the smaller model, or update your graphics driver." });
    };
    child.once("error", (error) => ended(error.message));
    child.once("exit", (code) => ended(`exit code ${code}`));
    for (const deadline = Date.now() + 120000; Date.now() < deadline && this.#process === child;) {
      const healthy = await fetch(`${url}/health`, { signal: AbortSignal.timeout(2000) }).then((response) => response.ok, () => false);
      if (healthy && this.#process === child) {
        this.#server = { url, key };
        this.status.state = "ready";
        return;
      }
      await new Promise((resolve) => setTimeout(resolve, 300));
    }
    if (this.#process === child) { child.kill(); }
  }

  /** Ends the server, or the download. */
  stop() {
    this.#work?.abort();
    const child = this.#process;
    this.#process = null;
    this.#server = null;
    child?.kill();
    if (this.status.state !== "none" && this.status.state !== "downloading") this.status.state = "stopped";
  }

  async remove() {
    this.stop();
    // Windows keeps the files locked until the server is really gone.
    for (let attempt = 0; ; attempt += 1) {
      try { rmSync(this.#folder, { recursive: true, force: true }); break; } catch (error) {
        if (attempt === 10) throw new Error("Some files are still in use. Try again in a moment.");
        await new Promise((resolve) => setTimeout(resolve, 300));
      }
    }
    Object.assign(this.status, { state: "none", progress: 0, error: "" });
  }
}
