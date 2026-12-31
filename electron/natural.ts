/** Gets the natural voice, keeps its process running, and passes sentences to it. */
import { existsSync, mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { fetchFile } from "./local.ts";

export const MODEL_FILE = "kokoro-v1.0.fp16.onnx";
export const PACK_FILE = "voices-v1.0.bin";
/** The best voices in the pack. The first letter is the accent (American, British), the second the sex. */
export const VOICES = ["af_heart", "af_bella", "bf_emma", "am_michael", "am_fenrir", "bm_george"];

const RELEASE = "https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0";
const FILES = [
  { name: MODEL_FILE, url: `${RELEASE}/${MODEL_FILE}`, size: 177464787, sha256: "c1610a859f3bdea01107e73e50100685af38fff88f5cd8e5c56df109ec880204" },
  { name: PACK_FILE, url: `${RELEASE}/${PACK_FILE}`, size: 28214398, sha256: "bca610b8308e8d99f32e6fe4197e7ec01679264efed0cac9140fe9c29f1fbf7d" },
];
const TOTAL = FILES.reduce((sum, file) => sum + file.size, 0);

export type NaturalStatus = { state: "none" | "downloading" | "starting" | "ready" | "failed"; progress: number; error: string };
export type VoiceProcess = { postMessage: (message: unknown) => void; kill: () => void; on: (event: "message" | "exit", listener: (value: any) => void) => unknown };

/** Milliseconds without a word after which the voice gives its memory back. It takes about 300 MB, more than all the rest. */
export const REST = 90_000;

export class NaturalVoice {
  status: NaturalStatus = { state: "none", progress: 0, error: "" };
  #folder: string;
  #launch: (folder: string) => VoiceProcess;
  #changed: () => void;
  #process: VoiceProcess | null = null;
  #work: AbortController | null = null;
  #waiting = new Map<number, { resolve: (sound: Int16Array) => void; reject: (error: Error) => void }>();
  #next = 1;
  /** What came while it was waking up. */
  #early: unknown[] = [];
  #awake = false;
  #rest: ReturnType<typeof setTimeout> | undefined;
  #failures = 0;

  constructor(folder: string, launch: (folder: string) => VoiceProcess, changed: () => void) {
    this.#folder = folder;
    this.#launch = launch;
    this.#changed = changed;
  }

  #set(status: Partial<NaturalStatus>) { Object.assign(this.status, status); this.#changed(); }

  /** Downloads what is missing, then starts it to see whether this PC can run it. What is here already is loaded when there is something to say. */
  async install() {
    if (this.#work || this.#process) return;
    const work = this.#work = new AbortController();
    let fresh = false;
    try {
      if (FILES.some((file) => !existsSync(join(this.#folder, file.name)))) {
        fresh = true;
        this.#set({ state: "downloading", progress: 0, error: "" });
        mkdirSync(this.#folder, { recursive: true });
        let before = 0;
        for (const file of FILES) {
          const target = join(this.#folder, file.name);
          if (!existsSync(target)) await fetchFile(file, target, (count) => { this.status.progress = (before + count) / TOTAL; }, work.signal);
          before += file.size;
        }
      }
      if (work.signal.aborted) return;
      if (fresh) this.#start(); else this.#set({ state: "ready", progress: 1, error: "" });
    } catch (error) {
      if (!work.signal.aborted) this.#set({ state: "failed", error: `The natural voice could not be downloaded. ${(error as Error).message}` });
    } finally {
      if (this.#work === work) this.#work = null;
    }
  }

  /** Loads the voice again, so that it is there when the answer comes. */
  wake() { if (this.status.state === "ready" && !this.#process) this.#start(); else this.#tire(); }
  #tire() {
    clearTimeout(this.#rest);
    this.#rest = setTimeout(() => { if (this.#waiting.size) { this.#tire(); return; } const child = this.#process; this.#process = null; this.#awake = false; child?.kill(); }, REST);
    this.#rest.unref?.();
  }

  #start() {
    // Asleep, it still counts as ready: whoever asks only waits a little longer.
    if (this.status.state !== "ready") this.#set({ state: "starting", progress: 1, error: "" });
    this.#awake = false;
    const child = this.#process = this.#launch(this.#folder);
    child.on("message", ({ ready, failed, id, sound, error }) => {
      if (child !== this.#process) return;
      if (ready) { this.#awake = true; for (const message of this.#early.splice(0)) child.postMessage(message); if (this.status.state !== "ready") this.#set({ state: "ready" }); this.#tire(); return; }
      if (failed) { console.error("The natural voice did not start:", failed); this.#failures = 3; child.kill(); return; }
      const waiter = this.#waiting.get(id);
      this.#waiting.delete(id);
      if (sound) waiter?.resolve(sound); else waiter?.reject(new Error(error));
    });
    child.on("exit", () => {
      if (child !== this.#process) return;
      this.#process = null; this.#awake = false;
      this.#drop();
      this.#failures += 1;
      if (this.#failures < 3) setTimeout(() => { if (!this.#process && this.status.state !== "none") this.#start(); }, 1000);
      this.#set(this.#failures < 3 ? { state: "starting" } : { state: "failed", error: "The natural voice could not start, so Windows speaks. Installing the Visual C++ Redistributable (x64) from Microsoft often fixes this. Then restart NOKTO." });
    });
  }

  #drop() {
    for (const { reject } of this.#waiting.values()) reject(new Error("The voice stopped."));
    this.#waiting.clear();
    this.#early = [];
  }

  say(text: string, voice: string, speed: number): Promise<Int16Array> {
    if (this.status.state !== "ready") return Promise.reject(new Error("The natural voice is not ready."));
    const id = this.#next++;
    return new Promise((resolve, reject) => {
      this.#waiting.set(id, { resolve, reject });
      this.wake();
      if (this.#awake) this.#process!.postMessage({ id, text, voice, speed }); else this.#early.push({ id, text, voice, speed });
    });
  }

  stop() {
    clearTimeout(this.#rest);
    this.#work?.abort();
    this.#work = null;
    const child = this.#process;
    this.#process = null; this.#awake = false;
    child?.kill();
    this.#drop();
    this.#failures = 0;
    this.status = { state: "none", progress: 0, error: "" };
  }

  async remove() {
    this.stop();
    // Windows keeps the files locked until the process is really gone.
    for (let attempt = 0; ; attempt += 1) {
      try { rmSync(this.#folder, { recursive: true, force: true }); break; } catch {
        if (attempt === 10) throw new Error("Some files are still in use. Try again in a moment.");
        await new Promise((resolve) => setTimeout(resolve, 300));
      }
    }
    this.#changed();
  }
}
