/** Talks to the helper that moves the mouse, types and reads windows. It is PowerShell with a piece of C#, both part of Windows. */
import { spawn } from "node:child_process";
import type { ChildProcess } from "node:child_process";
import { join } from "node:path";

export type Window = { id: number; title: string; app: string; kind: string; pid: number; minimized: boolean; active: boolean };
export type Element = { name: string; role: string; value: string; /** Its middle and its size. */ x: number; y: number; w?: number; h?: number; pid: number; password: boolean };
/** What the user did within a short time. Which letters were typed is never said, only that something was. */
export type Seen = { kind: "none" | "keys" | "typed" } | { kind: "click"; x: number; y: number; pid: number; element: Element | null };
type Orders = {
  windows: () => Window[]; active: () => Window; at: (x: number, y: number) => Window;
  click: (x: number, y: number, button: string, times: number) => true; scroll: (x: number, y: number, steps: number) => true; type: (text: string) => true; keys: (codes: string) => true;
  window: (id: number, how: string) => true;
  /** Waits up to `ms` for a click, for the keys with these codes, or for "typing". */
  watch: (ms: number, what: string) => Seen;
  /** The text that stands in the field or console in front. */
  text: () => string;
  elements: () => Element[]; focused: () => Element | null; element: (x: number, y: number) => Element | null;
};
export type Order = <K extends keyof Orders>(what: K, ...args: Parameters<Orders[K]>) => Promise<ReturnType<Orders[K]>>;

/** Everything outside plain ASCII is written as a number, whatever code page Windows uses. */
const plain = (field: unknown) => String(field).replace(/\\|[^ -~]/g, (letter) => `\\${letter.charCodeAt(0).toString(16).padStart(4, "0")}`);

export class Pc {
  #start: () => ChildProcess;
  #child: ChildProcess | null = null;
  #waiting = new Map<number, { resolve: (data: any) => void; reject: (error: Error) => void }>();
  #count = 0;
  #ready: Promise<void> = Promise.resolve();
  /** Tests bring their own program. */
  constructor(folder: string, start?: () => ChildProcess) {
    this.#start = start ?? (() => {
      // The smoke test brings a pretended Windows.
      if (process.env.NOKTO_HELPER) return spawn(process.env.NOKTO_HELPER, { stdio: ["pipe", "pipe", "pipe"] });
      if (process.platform !== "win32") throw new Error("The mouse and keyboard can only be used on Windows.");
      return spawn("powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", join(folder, "pc.ps1")], { windowsHide: true, stdio: ["pipe", "pipe", "pipe"] });
    });
  }

  #open() {
    if (this.#child) return;
    const child = this.#child = this.#start();
    let buffer = "", trouble = "";
    const ended = (why: string) => {
      if (this.#child !== child) return;
      this.#child = null;
      for (const { reject } of this.#waiting.values()) reject(new Error(why));
      this.#waiting.clear();
    };
    child.stderr?.on("data", (data) => { trouble = `${trouble}${data}`.slice(-500); });
    child.on("error", (error) => ended(`The helper for mouse and keyboard did not start. ${error.message}`));
    child.on("exit", () => ended(`The helper for mouse and keyboard stopped. ${trouble}`.trim()));
    child.stdin?.on("error", () => undefined);
    // The first line says that Windows has compiled it.
    this.#ready = new Promise((resolve, reject) => this.#waiting.set(0, { resolve, reject }));
    this.#ready.catch(() => undefined);
    child.stdout?.on("data", (data) => {
      const lines = (buffer + data).split("\n");
      buffer = lines.pop() ?? "";
      for (const line of lines) {
        if (!line.startsWith("{")) continue;
        const { id, data: result, error } = JSON.parse(line);
        const waiting = this.#waiting.get(id);
        this.#waiting.delete(id);
        if (error === undefined) waiting?.resolve(result); else waiting?.reject(new Error(error));
      }
    });
  }

  order: Order = async (what, ...args) => {
    this.#open();
    const limit = (ms: number) => { const timer = setTimeout(() => this.stop(), ms); return () => clearTimeout(timer); };
    const started = limit(40000);
    try { await this.#ready; } finally { started(); }
    const id = this.#count += 1;
    // Some programs never answer when asked for their buttons. Then the helper starts afresh. Long texts take their time.
    const done = limit(15000 + (what === "type" ? String(args[0]).length * 25 : 0));
    try {
      return await new Promise((resolve, reject) => {
        this.#waiting.set(id, { resolve, reject });
        this.#child?.stdin?.write(`${[id, what, ...args].map(plain).join("\t")}\n`);
      });
    } finally { done(); }
  };
  stop() { this.#child?.kill(); }
}
