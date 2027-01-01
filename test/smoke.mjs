// Starts the real app with a scripted AI and walks through the main features. Usage: npm run smoke [-- path/to/NOKTO.exe]
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createServer } from "node:http";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { _electron } from "playwright-core";
import electronPath from "electron";
import { gzipSync } from "node:zlib";

/** A small .glb: one mesh with a red and a green pyramid that do not touch. */
function pyramidFile() {
  const corners = [], colors = [];
  for (const [shift, color] of [[-1.2, [0.8, 0.05, 0.05]], [1.2, [0.05, 0.6, 0.1]]]) {
    const [a, b, c, d, top] = [[-1, 0, -1], [1, 0, -1], [1, 0, 1], [-1, 0, 1], [0, 2, 0]].map(([x, y, z]) => [x + shift, y, z]);
    for (const corner of [a, top, b, b, top, c, c, top, d, d, top, a, a, b, c, a, c, d]) { corners.push(...corner); colors.push(...color); }
  }
  const data = Buffer.from(new Float32Array([...corners, ...colors]).buffer);
  const half = data.length / 2, count = corners.length / 3;
  const accessor = (bufferView) => ({ bufferView, componentType: 5126, count, type: "VEC3", min: [-2.2, 0, -1], max: [2.2, 2, 1] });
  const json = Buffer.from(JSON.stringify({ asset: { version: "2.0" }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0, name: "Pyramids" }], meshes: [{ primitives: [{ attributes: { POSITION: 0, COLOR_0: 1 } }] }],
    accessors: [accessor(0), { ...accessor(1), min: undefined, max: undefined }], bufferViews: [{ buffer: 0, byteLength: half }, { buffer: 0, byteOffset: half, byteLength: half }], buffers: [{ byteLength: data.length }] }).padEnd(1200));
  const head = (...values) => Buffer.from(new Uint32Array(values).buffer);
  return Buffer.concat([head(0x46546c67, 2, 28 + json.length + data.length, json.length, 0x4e4f534a), json, head(data.length, 0x004e4942), data]).toString("base64");
}
/** As many entries as the app expects at least, and the one that the test asks for. */
const catalogueFile = () => gzipSync(JSON.stringify(Object.fromEntries([...Array.from({ length: 1200 }, (_, index) => index.toString(16).padStart(32, "0")), "f".repeat(32)].map((id) => [id, `glbs/000-007/${id}.glb`])))).toString("base64");

const packaged = process.argv[2];
const shots = join(import.meta.dirname, "..", "release", "shots");
mkdirSync(shots, { recursive: true });
const profile = mkdtempSync(join(tmpdir(), "nokto-smoke-"));
// VOICE_DIR holds the two files of the natural voice. Without it the test must not download them.
const voiceFiles = process.env.VOICE_DIR;
if (voiceFiles) cpSync(voiceFiles, join(profile, "voice"), { recursive: true });
else writeFileSync(join(profile, "settings.json"), JSON.stringify({ natural: false }));
// A home of its own, so that the files NOKTO makes stay in the test.
const home = join(profile, "home");
if (process.platform === "linux") {
  for (const name of ["Desktop", "Documents", "Downloads", ".config"]) mkdirSync(join(home, name), { recursive: true });
  writeFileSync(join(home, ".config", "user-dirs.dirs"), ["Desktop", "Documents", "Download"].map((name) => `XDG_${name.toUpperCase()}_DIR="$HOME/${name === "Download" ? "Downloads" : name}"`).join("\n"));
  Object.assign(process.env, { HOME: home, XDG_CONFIG_HOME: join(home, ".config") });
}
// A pretended Windows with one program, and a user who clicks what `plays` says.
const world = join(profile, "world.json"), pretend = (more) => writeFileSync(world, JSON.stringify({ ...JSON.parse(existsSync(world) ? readFileSync(world, "utf8") : "{}"), ...more }));
if (process.platform === "linux") {
  pretend({ app: "WINWORD", text: "", plays: [], buttons: [["File", 90, 60], ["Save a Copy", 160, 330]] });
  Object.assign(process.env, { NOKTO_HELPER: join(import.meta.dirname, "windows.mjs"), NOKTO_PLAYS: world });
}
// A little website for NOKTO to use, in a real browser when there is one.
const chrome = process.env.NOKTO_BROWSER ?? "/usr/bin/google-chrome";
const drives = process.platform === "linux" && existsSync(chrome);
const site = createServer((request, response) => {
  response.setHeader("Content-Type", "text/html");
  response.end(request.url === "/song"
    ? `<title>Second song</title><h1 id=now>Paused</h1><button onclick="now.textContent='Now playing'">Play</button><form onsubmit="now.textContent='Sent';return false"><input aria-label="Message" name=message><button>Send</button></form><label>Password <input type=password></label>`
    : `<title>Songs</title><h1>Songs</h1><a href="/first">First song</a> <a href="/song" target="_blank">Second song</a>`);
});
await new Promise((resolve) => site.listen(0, "127.0.0.1", resolve));
if (drives) Object.assign(process.env, { NOKTO_BROWSER: chrome, NOKTO_BROWSER_FLAGS: "--no-sandbox --disable-gpu" });
const flags = [`--user-data-dir=${profile}`, "--use-fake-device-for-media-stream"];
if (process.env.FAKE_SPEECH) flags.push(`--use-file-for-fake-audio-capture=${process.env.FAKE_SPEECH}`);
if (process.platform === "linux") flags.push("--no-sandbox", "--password-store=basic", "--enable-transparent-visuals");
const app = await _electron.launch({ executablePath: packaged ?? electronPath, args: packaged ? flags : [".", ...flags] });
app.process().stderr.on("data", (chunk) => { if (process.env.VERBOSE) process.stderr.write(chunk); });

const page = await app.firstWindow();
try {
  const problems = [];
  const watch = (target) => {
    target.on("pageerror", (error) => problems.push(error.message));
    target.on("console", (message) => { if (message.type() === "error") problems.push(message.text()); });
  };
  watch(page);
  const shot = (name, target = page) => target.screenshot({ path: join(shots, `${name}.png`), omitBackground: true });
  // Without a voice, lines pass faster than a test can look, so the page keeps them.
  const listen = () => page.evaluate(() => {
    const note = () => { window.heard = `${window.heard ?? ""}\n${document.querySelector(".caption")?.textContent ?? ""}`; };
    window.heard = "";
    if (!window.listening) { window.listening = new MutationObserver(note); window.listening.observe(document.body, { subtree: true, childList: true, characterData: true }); }
  });
  const say = async (text) => {
    await listen();
    await page.getByLabel("Message NOKTO").fill(text);
    await page.keyboard.press("Enter");
  };
  const replied = (text) => page.waitForFunction((text) => window.heard?.includes(text) || document.querySelector(".caption")?.textContent.includes(text), text, { timeout: 40000 });
  const idle = (target = page) => target.waitForFunction(() => ["idle", "listening"].includes(document.querySelector("main").dataset.voice), null, { timeout: 60000 });
  const lastRequest = () => app.evaluate(() => globalThis.sent.at(-1));
  const choose = async (...names) => {
    await page.getByRole("button", { name: "Menu", exact: true }).click();
    for (const name of names) await page.getByRole("navigation", { name: "NOKTO menu" }).getByRole("button", { name, exact: true }).click();
  };

  // Replace the network in the main process with a scripted Gemini, Wikipedia and GitHub.
  await app.evaluate((_electron, { rocket, pyramids, catalogue }) => {
    globalThis.sent = [];
    globalThis.fetch = async (url, init) => {
      const address = String(url);
      if (address.includes("generativelanguage")) {
        const body = JSON.parse(init.body);
        const parts = body.contents.at(-1).parts;
        globalThis.lastBody = init.body;
        globalThis.sent.push({ images: parts.filter((part) => part.inlineData?.mimeType.startsWith("image/")).length, audio: parts.some((part) => part.inlineData?.mimeType === "audio/wav") });
        const asked = JSON.stringify(body);
        // The AI asks for an action, gets the result, and then says a sentence.
        const said = body.contents.findLast((turn) => turn.parts.some((part) => part.text) && turn.role === "user").parts[0].text;
        if (/on the song website/.test(said)) {
          // Finds its way by the page that came back, like the real AI does.
          const views = body.contents.flatMap((turn) => turn.parts).filter((part) => part.functionResponse).map((part) => part.functionResponse.response);
          const page = views.at(-1)?.view?.content ?? "", ref = (label) => page.match(new RegExp(`"${label}".*?\\[ref=(\\w+)\\]`))?.[1];
          globalThis.steps = views;
          const next = [
            () => ({ name: "browser_open", args: { url: said.match(/http:\S+/)[0] } }),
            () => ({ name: "browser_click", args: { ref: ref("Second song") } }),
            () => ({ name: "browser_click", args: { ref: ref("Play") } }),
            () => ({ name: "browser_type", args: { ref: ref("Password"), text: "secret" } }),
            () => ({ name: "browser_look", args: {} }),
            () => ({ name: "browser_type", args: { ref: ref("Message"), text: "hello from NOKTO", enter: true } }),
          ][views.length]?.();
          return new Response(`data: ${JSON.stringify({ candidates: [{ content: { parts: [next ? { functionCall: next } : { text: "The second song is playing." }] } }] })}\n\n`);
        }
        if (/how to save a copy/.test(said)) {
          const next = [{ name: "teach_on_screen", args: { skill: "Save a copy", app: "Word" } }, { name: "guide_step", args: { ref: "s0", say: "Click File.", hint: "Where does a document leave Word?", action: "click" } }, { name: "guide_step", args: { ref: "s1", say: "Click Save a Copy.", hint: "You want a second one.", action: "click" } }, { name: "finish_guide", args: { worked: true } }][body.contents.flatMap((turn) => turn.parts).filter((part) => part.functionResponse).length];
          return new Response(`data: ${JSON.stringify({ candidates: [{ content: { parts: [next ? { functionCall: next } : { text: "You saved a copy." }] } }] })}\n\n`);
        }
        if (/plan my party/.test(said)) {
          const step = body.contents.flatMap((turn) => turn.parts).filter((part) => part.functionResponse).length;
          const next = [{ name: "ask_user", args: { question: "How many guests?", choices: ["Ten", "Fifty"] } }, { name: "make_plan", args: { title: "The party", steps: ["Write the list", "Check it"] } }, { name: "mark_step", args: { number: 1 } }, { name: "write_file", args: { path: "Downloads/Party.txt", content: "Cake" } }, { name: "mark_step", args: { number: 2 } }][step];
          if (step > 2) await new Promise((resolve) => setTimeout(resolve, 1200));
          return new Response(`data: ${JSON.stringify({ candidates: [{ content: { parts: [next ? { functionCall: next } : { text: "The party is planned." }] } }] })}\n\n`);
        }
        if (asked.includes("excellent teacher")) return new Response([
          { say: "This is a triangle.", draw: [{ kind: "text", x: 80, y: 90, size: 60, text: "Triangles", ink: "main" }, { kind: "path", points: [[300, 700], [900, 700], [300, 300]], closed: true, ink: "white" }] },
          { say: "How many corners does it have?", draw: [{ kind: "circle", x: 300, y: 300, rx: 40, ry: 40, ink: "accent", fill: true }] },
        ].map((line) => `data: ${JSON.stringify({ candidates: [{ content: { parts: [{ text: `${JSON.stringify(line)}\n` }] } }] })}\n\n`).join(""));
        const wish = parts.at(-1).functionResponse ? null
          : /guide about batteries/.test(said) ? { name: "write_file", args: { path: "Downloads/Battery guide.docx", content: "# Battery guide\n\n## Basics\n\n- Keep them **cool**\n- Do not empty them\n\n| Kind | Use |\n|---|---|\n| Li-ion | Phones |" } }
          : /delete the battery guide/.test(said) ? { name: "delete_item", args: { path: "Downloads/Battery guide.docx" } }
          : /what does it look like from within/.test(said) ? { name: "change_hologram", args: { wish: "Cut it in half" } } : null;
        if (wish) return new Response(`data: ${JSON.stringify({ candidates: [{ content: { parts: [{ text: "On it." }, { functionCall: wish }] } }] })}\n\n`);
        if (parts.at(-1).functionResponse) return new Response(`data: ${JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(parts.at(-1).functionResponse.response).includes("said no") ? "Then it stays." : "The guide is in your Downloads folder." }] } }] })}\n\n`);
        if (asked.includes("ready-made, detailed 3D model")) await new Promise((resolve) => setTimeout(resolve, 2500));
        const text = asked.includes("You choose the 3D model") ? '{"pick":1,"title":"Two pyramids","note":"Pyramids are very stable."}' : asked.includes("The user is in a room with two AIs") ? "VEKTRA: I am right.\nNOKTO: Then one of us has to be wrong." : asked.includes("ready-made, detailed 3D model") ? '{"title":"Pyramids, cut open","note":"There is a chamber inside.","keep":true,"cut":"half","parts":[{"name":"Chamber","shape":"box","size":[0.5,0.4,0.4],"at":[0,-0.6,-0.4],"color":"#ffcc44"}]}' : asked.includes("You design holograms") ? rocket : body.generationConfig.responseMimeType
          ? JSON.stringify({ summary: "Solid state batteries are improving.", blocks: [
            { type: "text", kicker: "Overview", title: "What they are", pages: ["A solid electrolyte replaces the liquid one, which makes the cell harder to ignite and lets it store more energy in the same space."], source: 1 },
            { type: "chart", kicker: "Compare", title: "Energy density by battery type", labels: ["Lead", "Li-ion", "Solid"], values: [40, 250, 400], unit: "Wh/kg", caption: "Test data", source: 1 },
            { type: "text", kicker: "Status", title: "Where they stand", pages: ["Pilot lines are running.", "Cars come next."], source: 1 },
            { type: "figure", kicker: "Energy", value: "400", label: "Watt hours per kilogram in the lab", caption: "Test data", source: 1 }] })
          : parts.at(-1).inlineData?.mimeType === "audio/wav" ? "tell me a fact" : parts.at(-1).text?.includes("the sea") ? "The sea covers about 71% of the planet, and most of it has never been seen by anyone. It is salty because rivers carry minerals from the land. The deepest place is the Challenger Deep, almost 11 kilometers down. Sound travels four times faster there than in air. That is why whales can hear each other across a whole ocean."
          : `This is scripted answer ${globalThis.sent.length}. It is long enough to show how a reply reads.`;
        // Like the real service: the answer comes in pieces.
        const pieces = text.length > 200 ? [text] : text.match(/.{1,24}/gs);
        return new Response(new ReadableStream({ async start(out) {
          for (const piece of pieces) {
            out.enqueue(new TextEncoder().encode(`data: ${JSON.stringify({ candidates: [{ content: { parts: [{ text: piece }] } }] })}\r\n\r\n`));
            await new Promise((resolve) => setTimeout(resolve, 120));
          }
          out.close();
        } }));
      }
      if (address.includes("object-paths")) return new Response(Buffer.from(catalogue, "base64"));
      if (address.includes("/glbs/000-007/")) return new Response(Buffer.from(pyramids, "base64"));
      if (address.includes("media.sketchfab.com")) return new Response("x", { headers: { "content-type": "image/jpeg" } });
      if (address.includes("api.sketchfab.com")) return Response.json({ next: null, results: address.includes("pyramid") ? [{ uid: "f".repeat(32), name: "Pyramids", isDownloadable: true, user: { displayName: "Test author" }, license: { label: "CC Attribution" }, thumbnails: { images: [{ url: "https://media.sketchfab.com/a.jpeg", width: 256 }] } }] : [] });
      if (address.includes("api.github.com")) return Response.json({ tag_name: "v99.0.0", body: "Test release", assets: [{ name: "NOKTO-Setup-99.0.0.exe", browser_download_url: "https://github.com/DaniDoneOne/Project-Nokto/releases/download/v99.0.0/NOKTO-Setup-99.0.0.exe", digest: `sha256:${"0".repeat(64)}`, size: 1 }] });
      if (address.includes("list=search")) return Response.json({ query: { search: [{ title: "Battery", snippet: "a" }, { title: "Cell", snippet: "b" }] } });
      if (address.includes("prop=extracts")) return Response.json({ query: { pages: [{ title: "Battery", extract: "Batteries store energy. They are useful.", fullurl: "https://en.wikipedia.org/wiki/Battery" }] } });
      return Response.json({ query: { pages: [] } });
    };
  }, { rocket: readFileSync(join(import.meta.dirname, "rocket.json"), "utf8"), pyramids: pyramidFile(), catalogue: catalogueFile() });

  // First run: no key yet, so the settings open at the right place.
  await page.getByLabel("Gemini key").waitFor({ timeout: 20000 });
  await page.waitForTimeout(2500);
  await shot("01-first-run");
  await page.getByLabel("Gemini key").fill("test-key-123");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.getByText("Saved", { exact: true }).waitFor();
  assert.ok(!readFileSync(join(profile, "settings.json"), "utf8").includes("test-key-123"), "the key must be encrypted on disk");

  await page.getByRole("button", { name: "Updates", exact: true }).click();
  await page.getByRole("button", { name: "Check for updates" }).click();
  await page.getByText("Version 99.0.0 is ready.").waitFor();
  await page.getByRole("button", { name: "Voice", exact: true }).click();
  await page.getByLabel("Vektra’s voice").selectOption("kokoro:am_michael");
  await page.getByText("Saved", { exact: true }).waitFor();
  await shot("02-voice");
  await page.getByRole("button", { name: "Look", exact: true }).click();
  for (const name of ["Vektra", "Nova", "Ghost", "Rose", "Aurum", "Verdant", "Abyss", "Eclipse", "Ion", "Nokto"]) {
    await page.getByRole("radiogroup", { name: "Theme" }).getByRole("radio", { name: new RegExp(`^${name}`) }).click();
    await page.waitForTimeout(1500);
    await shot(`02-look-${name.toLowerCase()}`);
  }
  await page.getByRole("button", { name: "AI", exact: true }).click();
  await page.getByRole("heading", { name: "AI on this PC" }).scrollIntoViewIfNeeded();
  await shot("02-ai");
  await page.keyboard.press("Escape");
  await page.getByRole("dialog", { name: "Settings" }).waitFor({ state: "detached" });

  assert.equal(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].getBounds().height === BrowserWindow.getAllWindows()[0].getContentBounds().height), true, "there should be no title bar");
  await page.mouse.move(500, 2);
  await page.getByRole("button", { name: "Minimize" }).hover();
  await shot("03-window-bar");
  await page.mouse.move(500, 400);

  await page.keyboard.press("Escape");
  await page.waitForTimeout(1300);
  await page.getByRole("button", { name: "Vision", exact: true }).click();
  await page.waitForTimeout(700);
  await shot("03-menu");
  await page.keyboard.press("Escape");

  await say("hello there");
  await replied("scripted answer");
  await shot("04-answer");
  await idle();

  await say("research solid state batteries");
  await replied("improving");
  await page.waitForTimeout(3000);
  assert.equal(await page.locator(".hb").count(), 4, "research should fill the wall");
  await shot("05-wall");
  const tile = page.locator(".hb").first();
  const before = await tile.evaluate((element) => element.offsetWidth);
  await tile.locator(".grip").hover();
  await page.mouse.down();
  await page.mouse.move(300, 300, { steps: 6 });
  await page.mouse.up();
  await page.waitForTimeout(900);
  assert.notEqual(await tile.evaluate((element) => element.offsetWidth), before, "a tile should resize");
  await tile.locator("header").dblclick({ position: { x: 40, y: 12 } });
  await page.locator(".hb.expanded").waitFor();
  await page.waitForTimeout(700);
  assert.equal(await page.locator(".scrim").evaluate((element) => element.offsetWidth === innerWidth), true, "an enlarged tile should use the whole window");
  await shot("05-expanded");
  await page.keyboard.press("Escape");
  await page.locator(".hb.expanded").waitFor({ state: "detached" });
  await idle();

  await say("can you see me?");
  await page.locator(".hb-camera").waitFor({ timeout: 15000 });
  await idle();
  assert.equal((await lastRequest()).images, 1, "a camera frame should be sent");
  await shot("05-wall-camera");

  if (process.env.SCREEN !== "0") {
    await say("what is on my screen?");
    await page.getByRole("dialog", { name: "Choose what to share" }).locator("img").first().waitFor({ timeout: 15000 });
    await page.locator(".picker-grid button").first().click();
    await page.locator(".hb-screen").waitFor({ timeout: 15000 });
    await idle();
    assert.equal((await lastRequest()).images, 1, "a screen frame should be sent");
  }

  if (process.env.FAKE_SPEECH) {
    await page.getByRole("button", { name: "Turn microphone on" }).click();
    const deadline = Date.now() + 30000;
    while (!await app.evaluate(() => globalThis.sent.some((item) => item.audio))) {
      assert.ok(Date.now() < deadline, "speech should be sent for transcription when the speaker pauses");
      await page.waitForTimeout(200);
    }
    await replied("scripted answer");
    await page.getByRole("button", { name: /Turn microphone off|Stop speaking/ }).click();
    await idle();
    if (await page.getByRole("button", { name: "Turn microphone off" }).count()) await page.getByRole("button", { name: "Turn microphone off" }).click();
  }

  if (voiceFiles) {
    await page.waitForFunction(async () => (await (await fetch("/api/settings")).json()).naturalReady, null, { timeout: 60000 });
    assert.ok(await page.evaluate(async () => (await (await fetch("/api/voice/speak", { method: "POST", headers: { "Content-Type": "application/json" }, body: '{"text":"Hello there."}' })).arrayBuffer()).byteLength > 20000), "the natural voice should make sound");
  }
  const clear = page.getByRole("button", { name: "Close the text" });
  await say("tell me about the sea");
  await page.locator(".transcript").waitFor({ timeout: 30000 });
  // A test machine may have no voice at all, and then there is nothing to follow.
  if (voiceFiles) {
    await page.locator(".orbit-line .word[data-state=said]").nth(1).waitFor({ timeout: 30000 });
    await page.waitForTimeout(4000);
    await shot("06-speech");
    const saying = await page.locator(".orbit-line").first().innerText();
    assert.ok(saying.length > 3 && saying.length < 100, `only a few words belong over his head: ${saying}`);
  }
  await idle();
  assert.match(await page.locator(".transcript").innerText(), /across a whole ocean/, "the whole answer should stay readable");
  await page.locator(".orbits").waitFor({ state: "detached" });
  await page.locator(".transcript").hover();
  await clear.click();
  await page.locator(".transcript").waitFor({ state: "detached" });

  await say("display a holographic display of a moon rocket");
  await page.getByRole("heading", { name: "Moon rocket", exact: true }).waitFor();
  await page.getByRole("button", { name: "Take apart" }).waitFor({ timeout: 15000 });
  await page.waitForTimeout(3500);
  await shot("06-hologram");
  assert.equal((await lastRequest()).images, 1, "the design should be checked against pictures of itself");
  writeFileSync(join(shots, "06-hologram-views.jpg"), Buffer.from(await app.evaluate(() => JSON.parse(globalThis.lastBody).contents.at(-1).parts.find((part) => part.inlineData).inlineData.data), "base64"));
  await page.getByRole("button", { name: "Take apart" }).click();
  await page.waitForTimeout(1800);
  await shot("06-hologram-apart");
  await idle();
  await say("make the fins bigger");
  await replied("burns most of its fuel");
  assert.match(await app.evaluate(() => globalThis.lastBody), /Change it as asked/, "a change should send the current design");
  await page.getByRole("button", { name: "Close", exact: true }).click();
  await idle();

  // A ready-made model: found, chosen, downloaded, shown in its own colors, and explained part by part.
  await say("show me a hologram of a ready-made pyramid");
  await page.getByRole("link", { name: "Model by Test author" }).waitFor({ timeout: 30000 });
  await page.getByRole("button", { name: "Take apart" }).waitFor({ timeout: 15000 });
  await page.waitForTimeout(3500);
  await shot("06-model");
  await idle();
  const box = await page.locator(".scene").boundingBox();
  // The model turns, and on a slow machine its dots are still landing, so it may take a few clicks to hit it.
  const asked = () => app.evaluate(() => /pointed at one part/.test(globalThis.lastBody));
  for (let spot = 0; spot < 24 && !await asked(); spot += 1) {
    await page.mouse.click(box.x + box.width * (0.5 + (spot % 4) * 0.06), box.y + box.height * 0.5);
    await page.waitForTimeout(700);
  }
  await replied("scripted answer");
  assert.match(await app.evaluate(() => globalThis.lastBody), /pointed at one part/, "a click on a part should ask about it");
  assert.equal((await lastRequest()).images, 1, "with a picture of the part");
  await idle();
  for (const look of ["Light", "Solid"]) {
    await page.getByRole("radio", { name: look }).click();
    await page.waitForTimeout(1300);
    await shot(`06-model-${look.toLowerCase()}`);
  }
  await say("show it as cubes");
  await page.getByRole("radio", { name: "Cubes", checked: true }).waitFor();
  await idle();
  // A question in passing still changes the hologram, because the AI may use the projector.
  await say("what does it look like from within?");
  await page.waitForTimeout(2600);
  await shot("06-model-loose");
  await page.getByRole("heading", { name: "Pyramids, cut open" }).waitFor({ timeout: 20000 });
  assert.match(await app.evaluate(() => globalThis.lastBody), /measures \d/, "the change should know the size of the model");
  await page.getByRole("button", { name: "Take apart" }).waitFor({ timeout: 20000 });
  await page.waitForTimeout(3500);
  await shot("06-model-cut");
  await page.getByRole("button", { name: "Close", exact: true }).click();
  await idle();

  if (process.platform === "linux") {
    const guide = join(home, "Downloads", "Battery guide.docx");
    await say("write a guide about batteries in a docx file in Downloads");
    await replied("The guide is in your Downloads folder");
    await page.getByRole("region", { name: "New files" }).getByText("Battery guide.docx").waitFor();
    assert.equal(readFileSync(guide).toString("latin1", 0, 2), "PK", "a real Word file should be there");
    await shot("06-made");
    await idle();
    await say("delete the battery guide file");
    const question = page.getByRole("alertdialog");
    await question.getByText("Delete Downloads › Battery guide.docx?").waitFor({ timeout: 20000 });
    await shot("06-approval");
    await question.getByRole("button", { name: "Don’t allow" }).click();
    await replied("Then it stays");
    assert.ok(readFileSync(guide).length, "without a yes nothing is deleted");
    await idle();
  }

  // A message of two lines with a file.
  await page.getByLabel("Message NOKTO").fill("What does this say?");
  await page.keyboard.press("Shift+Enter");
  await page.keyboard.type("Second line");
  await page.evaluate(() => { const clip = new DataTransfer(); clip.items.add(new File(["The secret word is papaya."], "note.txt", { type: "text/plain" })); document.querySelector(".command textarea").dispatchEvent(new ClipboardEvent("paste", { clipboardData: clip, bubbles: true, cancelable: true })); });
  await page.getByRole("button", { name: "Remove note.txt" }).waitFor();
  await page.keyboard.press("Enter");
  await page.waitForTimeout(1500);
  assert.match(await app.evaluate(() => globalThis.lastBody), /this say\?\\nSecond line[\s\S]*papaya/, "the whole message and the file should be sent");
  assert.equal(await page.locator(".chips").count(), 0);
  await idle();

  // A lesson on the board, a question with a drawing of one's own, and the picture of it all.
  await say("teach me about triangles on the board");
  await page.locator('.board canvas[aria-label*="Triangles"]').waitFor({ timeout: 30000 });
  await idle();
  await page.waitForTimeout(1500);
  await shot("06-board");
  const sheet = await page.locator(".board .page").boundingBox();
  await page.mouse.move(sheet.x + 500, sheet.y + 200);
  await page.mouse.down();
  await page.mouse.move(sheet.x + 600, sheet.y + 260, { steps: 6 });
  await page.mouse.up();
  await say("is this a corner?");
  await page.waitForTimeout(1500);
  assert.match(await app.evaluate(() => globalThis.lastBody), /mine/, "he should see what the user drew");
  assert.equal((await lastRequest()).images, 1, "with a picture of the board");
  await idle();
  await page.locator(".board").getByRole("button", { name: "Save", exact: true }).click();
  await page.getByRole("region", { name: "New files" }).getByText(".png").waitFor();
  await page.getByRole("button", { name: "Hide the new files" }).click();
  await page.locator(".board").getByRole("button", { name: "Close", exact: true }).click();
  await page.locator(".board").waitFor({ state: "detached" });

  if (process.platform === "linux") {
    await say("plan my party");
    await page.getByRole("alertdialog").getByRole("button", { name: "Ten" }).click({ timeout: 20000 });
    await page.getByRole("alertdialog").getByRole("button", { name: "Go ahead" }).click({ timeout: 20000 });
    await page.locator('.plan li[data-state="done"]').first().waitFor({ timeout: 20000 });
    await shot("06-plan");
    await replied("The party is planned");
    assert.equal(readFileSync(join(home, "Downloads", "Party.txt"), "utf8"), "Cake");
    await idle();
  }

  if (drives) {
    // Steps through a real page. The large window makes room, and the small one asks and shows what happens.
    await say(`play the second song on the song website http://127.0.0.1:${site.address().port}/`);
    let small;
    for (let wait = 0; wait < 40 && !small; wait += 1) { small = app.windows().find((window) => window.url().includes("companion")); await page.waitForTimeout(250); }
    const card = small.getByRole("alertdialog");
    await card.getByText("Open http://127.0.0.1").waitFor({ timeout: 30000 });
    await small.waitForTimeout(700);
    await shot("08-card", small);
    await card.getByRole("button", { name: "Allow", exact: true }).click();
    await card.getByText("hello from NOKTO").waitFor({ timeout: 60000 });
    await small.getByRole("button", { name: "Stop Esc" }).waitFor();
    await shot("08-doing", small);
    await card.getByRole("button", { name: "Don’t allow" }).click();
    await small.locator(".bubble", { hasText: "The second song is playing" }).waitFor({ timeout: 30000 });
    await small.getByRole("button", { name: "Stop Esc" }).waitFor({ state: "detached" });
    const steps = await app.evaluate(() => globalThis.steps);
    assert.match(steps[1].view.content ?? steps[1].view, /left out/);
    assert.match(steps[3].error, /never types passwords/);
    assert.match(steps[4].view.content, /Now playing/, "the click should have reached the new tab");
    assert.match(steps[5].error, /said no/);
    await app.evaluate(({ BrowserWindow }) => { const large = BrowserWindow.getAllWindows().find((window) => window.isResizable()); large.restore(); large.show(); });
    await idle();
  }

  await say("bring Vektra here");
  await page.locator('main[data-company="true"]').waitFor();
  await replied("So this is where you keep yourself");
  await page.waitForTimeout(1500);
  await shot("06-two-minds");
  await page.getByRole("button", { name: /Stop speaking/ }).click().catch(() => undefined);
  await idle();
  await say("which of you is right?");
  await replied("one of us has to be wrong");
  assert.match(await app.evaluate(() => globalThis.lastBody), /two AIs/);
  await idle();
  await say("Vektra, leave");
  await page.locator('main[data-company="false"]').waitFor({ timeout: 20000 });

  await choose("Memory");
  await page.waitForTimeout(2600);
  await shot("07-memory");
  await page.locator(".memory-list button", { hasText: "hello there" }).click();
  await page.waitForTimeout(800);
  await page.getByRole("button", { name: "Forget", exact: true }).click();
  await page.getByRole("button", { name: "Forget it for good" }).click();
  await page.locator(".memory-list button", { hasText: "hello there" }).waitFor({ state: "detached" });
  await page.waitForTimeout(2500);
  await page.getByRole("button", { name: "Forget all", exact: true }).click();
  await page.getByRole("button", { name: /^Forget all \d+/ }).click();
  await page.getByText("Nothing remembered yet").waitFor();
  await page.waitForTimeout(3600);
  await shot("07-memory-gone");
  await page.waitForTimeout(3000);
  await page.getByLabel("Close Memory").click();

  await choose("Chat");
  await page.waitForTimeout(900);
  await shot("08-chat");
  await page.getByLabel("Close Chat").click();

  // Windows are moved smoothly, and any wording takes them away.
  await say("run the demo");
  await page.locator(".hb").nth(3).waitFor({ timeout: 30000 });
  await idle();
  await say("open chat");
  const chat = page.locator('[data-panel="chat"]');
  await page.waitForTimeout(1500);
  const place = await chat.boundingBox();
  await page.mouse.move(place.x + 100, place.y + 24);
  await page.mouse.down();
  await page.mouse.move(place.x - 60, place.y + 74, { steps: 5 });
  assert.match(await chat.evaluate((element) => element.style.transform), /translate3d\(-160px, 50px/, "only the graphics card should move it");
  await page.mouse.up();
  assert.ok(Math.abs((await chat.boundingBox()).x - place.x + 160) < 2, "and it stays where it was put");
  await say("could you get rid of all these windows please");
  await page.locator(".hb").first().waitFor({ state: "detached" });
  await chat.waitFor({ state: "detached" });

  // The companion: its buttons, a chat, a look at the screen, and handing a bigger job back to the dashboard.
  const opened = app.windows().find((window) => window.url().includes("companion")) ?? app.waitForEvent("window");
  await choose("Shrink to corner");
  const small = await opened;
  watch(small);
  await small.locator(".body canvas").waitFor({ timeout: 20000 });
  await small.waitForTimeout(1200);
  await shot("09-companion", small);
  await small.getByRole("button", { name: "NOKTO", exact: true }).click();
  await small.waitForTimeout(1200);
  await shot("10-companion-open", small);
  await small.getByRole("button", { name: "Chat" }).click();
  await small.getByLabel("Message NOKTO").fill("hi from the corner");
  await small.keyboard.press("Enter");
  // A few words at a time, never the whole answer.
  await small.locator(".bubble .words").waitFor({ timeout: 20000 });
  assert.ok((await small.locator(".bubble .words").textContent()).length < 90, "the companion should show a few words at a time");
  await small.waitForTimeout(600);
  await shot("11-companion-chat", small);
  await idle(small);
  if (process.env.SCREEN !== "0") {
    await small.getByRole("button", { name: "NOKTO", exact: true }).click();
    await small.getByRole("button", { name: "Watch screen" }).click();
    await small.getByText("Watching your screen").waitFor();
    await small.waitForTimeout(1500);
    await idle(small);
    assert.equal((await lastRequest()).images, 1, "the companion should send the screen");
  }
  await small.getByLabel("Message NOKTO").fill("research batteries");
  await small.keyboard.press("Enter");
  await page.locator(".progress").waitFor({ timeout: 20000 });
  assert.equal(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((window) => window.getTitle() === "NOKTO companion" || !window.isResizable())?.isVisible() ?? false), false, "the companion should leave when the dashboard opens");

  if (process.platform === "linux") {
    // Shown once, then with hints, then alone, then handed over. At the end the guard sees a dangerous command.
    const skills = () => JSON.parse(readFileSync(join(profile, "mastery.json"), "utf8")), until = async (what, test) => { for (let wait = 0; wait < 80; wait += 1) { try { if (test()) return; } catch { /* not written yet */ } await page.waitForTimeout(250); } throw new Error(`Waited in vain: ${what}`); };
    const call = (path, body) => page.evaluate(([path, body]) => { void fetch(`/api/${path}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }); }, [path, body]);
    const coach = small.locator(".coach");
    await idle();
    await say("show me how to save a copy in Word");
    await small.getByRole("alertdialog").getByRole("button", { name: "Allow", exact: true }).click({ timeout: 30000 });
    await coach.getByText("Click File.").waitFor({ timeout: 30000 });
    await page.waitForTimeout(2500);
    const pointer = app.windows().find((window) => window.url().includes("pointer"));
    watch(pointer);
    assert.ok(await pointer.evaluate(() => { const field = document.querySelector("canvas"); return field.getContext("2d").getImageData(0, 0, 200, 120).data.some((value) => value > 0); }), "the frame should be around the File button");
    await shot("12-pointer", pointer);
    await shot("12-guide", small);
    pretend({ plays: ["File"] });
    await coach.getByText("Click Save a Copy.").waitFor({ timeout: 20000 });
    pretend({ plays: ["Save a Copy"] });
    await until("shown once", () => skills()[0].level === 1);
    for (const level of [2, 3]) {
      await coach.waitFor({ state: "detached", timeout: 20000 });
      await idle();
      await call("practice", { name: "Save a copy" });
      await coach.getByText(level === 2 ? "Where does a document leave Word?" : "On your own this time").waitFor({ timeout: 20000 });
      pretend({ plays: ["File", "Save a Copy"] });
      await until(`level ${level}`, () => skills()[0].level === level);
    }
    await small.getByText("Yes, from now on you do it").click({ timeout: 20000 });
    await until("handed over", () => skills()[0].routine);
    await page.waitForTimeout(3000);
    pretend({ app: "WindowsTerminal", text: "PS C:\\x> git reset --hard" });
    await call("settings", { guard: true, guardApps: "windowsterminal" });
    await small.locator(".warning").getByText("cannot be undone").waitFor({ timeout: 20000 });
    await shot("13-guard", small);
    await call("settings", { guard: false });
    // The duel and the map of skills.
    await app.evaluate(({ BrowserWindow }) => { const large = BrowserWindow.getAllWindows().find((window) => window.isResizable()); large.restore(); large.show(); });
    await say("duel me on graphs of lines");
    for (let line = 0; line < 3 && !await page.locator(".duel-why, .duel-truth").count(); line += 1) { const one = page.locator(".duel li > button").nth(line); if (await one.isEnabled()) await one.click({ timeout: 20000 }); await page.waitForTimeout(500); }
    await shot("14-duel");
    await page.locator(".duel").getByRole("button", { name: "Close" }).click();
    await say("show me my skills");
    await page.locator(".learned-count").getByText("1").waitFor({ timeout: 20000 });
    await page.getByRole("button", { name: "Save a copy, yours" }).click();
    await page.getByRole("button", { name: "Do it for me" }).waitFor();
    await shot("14-skills");
  }

  assert.ok(JSON.parse(readFileSync(join(profile, "conversation.json"), "utf8")).some((turn) => turn.content === "hi from the corner"), "both windows share one chat");
  assert.deepEqual(problems, []);
  console.log("SMOKE OK");
} catch (error) {
  // Closing can hang after a failure, so it is told first.
  console.error(error);
  await page.screenshot({ path: join(shots, "failure.png") }).catch(() => undefined);
  throw error;
} finally {
  await app.close();
  site.close();
  // The browser stays open when NOKTO closes, so that music plays on.
  if (drives) spawnSync("pkill", ["-f", join(profile, "browser")]);
}
