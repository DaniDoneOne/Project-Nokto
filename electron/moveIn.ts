/** Brings keys, memories, chats and downloads over from the folder of the app's earlier name. */
import { cpSync, existsSync, mkdirSync, readdirSync, renameSync } from "node:fs";
import { join } from "node:path";

const SETTINGS = "settings.json";
/** Chromium makes these anew, or they belong to a program that is still running. */
const LEFT = /cache$|^(?:lockfile|Singleton\w+|Crashpad)$/i;

/** Once only: true when something came over. Files are copied, so the old folder stays a backup; folders move, because the AI on this PC takes gigabytes. */
export function moveIn(before: string, now: string): boolean {
  if (existsSync(join(now, SETTINGS)) || !existsSync(join(before, SETTINGS))) return false;
  mkdirSync(now, { recursive: true });
  // The settings come last: they are the sign that all is here.
  for (const entry of readdirSync(before, { withFileTypes: true }).filter(({ name }) => !LEFT.test(name)).sort((a, b) => Number(a.name === SETTINGS) - Number(b.name === SETTINGS))) {
    const from = join(before, entry.name), to = join(now, entry.name);
    try { if (!entry.isDirectory()) throw new Error("copy"); renameSync(from, to); }
    catch { try { cpSync(from, to, { recursive: true, force: true }); } catch (error) { console.error(`${entry.name} did not come over:`, error); } }
  }
  return true;
}
