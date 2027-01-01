#!/usr/bin/env node
// A pretended Windows for the smoke test: one program with a few buttons. What the user does comes from the file in NOKTO_PLAYS, one line each.
import { readFileSync, writeFileSync } from "node:fs";
import { createInterface } from "node:readline";
const world = () => JSON.parse(readFileSync(process.env.NOKTO_PLAYS, "utf8"));
const button = ([name, x, y]) => ({ name, role: "Button", value: "", x, y, w: 92, h: 34, pid: 4, password: false });
const answer = (id, data) => process.stdout.write(`${JSON.stringify({ id, data })}\n`);
answer(0, true);
createInterface({ input: process.stdin }).on("line", async (line) => {
  const [id, what, ...args] = line.split("\t"), { app, text, buttons, plays } = world(), front = { id: 3, title: `Letter - ${app}`, app, kind: "", pid: 4, minimized: false, active: true };
  if (what === "windows") return answer(+id, [front]);
  if (what === "active" || what === "at") return answer(+id, front);
  if (what === "elements") return answer(+id, buttons.map(button));
  if (what === "element") return answer(+id, buttons.map(button).find(({ x, y }) => Math.abs(x - args[0]) < 46 && Math.abs(y - args[1]) < 17) ?? null);
  if (what === "text") return answer(+id, text);
  if (what !== "watch") return answer(+id, true);
  if (!+args[0]) return answer(+id, { kind: "none" });
  await new Promise((resolve) => setTimeout(resolve, +args[0]));
  const now = world(), play = now.plays.shift(), hit = now.buttons.map(button).find(({ name }) => name === play);
  if (!play) return answer(+id, { kind: "none" });
  writeFileSync(process.env.NOKTO_PLAYS, JSON.stringify(now));
  answer(+id, hit ? { kind: "click", x: hit.x, y: hit.y, pid: 4, element: hit } : { kind: "none" });
});
