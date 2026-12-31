/** Runs the voice in a process of its own, so that working out a sentence never holds up the windows. */
import { cpus } from "node:os";
import { join } from "node:path";
import * as ort from "onnxruntime-node";
import { MODEL_FILE, PACK_FILE } from "./natural.ts";
import { Speaker } from "./voice.ts";

const port = (process as unknown as { parentPort: { on: (event: "message", listener: (event: { data: any }) => void) => void; postMessage: (message: unknown) => void } }).parentPort;
const folder = process.argv[2];
// More than half the cores would slow down whatever else the user is doing.
const threads = Math.max(1, Math.min(6, Math.floor(cpus().length / 2)));
const speaker = Speaker.open(ort, join(folder, MODEL_FILE), join(folder, PACK_FILE), threads);
speaker.then(async (ready) => { await ready.say("Ready.", "af_heart", 1); port.postMessage({ ready: true }); }, (error) => port.postMessage({ failed: String(error) }));

let line: Promise<unknown> = speaker.catch(() => undefined);
port.on("message", ({ data: { id, text, voice, speed } }) => {
  line = line.then(async () => (await speaker).say(text, voice, speed)).then((sound) => port.postMessage({ id, sound }), (error) => port.postMessage({ id, error: String(error) }));
});
