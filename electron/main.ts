import { app, BrowserWindow, desktopCapturer, globalShortcut, nativeTheme, net, protocol, safeStorage, screen, session, shell, utilityProcess } from "electron";
import type { NativeImage } from "electron";
import { execFile, spawn } from "node:child_process";
import { promisify } from "node:util";
import { existsSync } from "node:fs";
import { moveIn } from "./moveIn.ts";
import { dirname, isAbsolute, join, relative } from "node:path";
import { pathToFileURL } from "node:url";
import { createApi } from "./api.ts";
import type { Desktop } from "./api.ts";
import { Browser } from "./browser.ts";
import { ask, canSee } from "./agent.ts";
import { Coach } from "./coach.ts";
import type { Card, Mark } from "./coach.ts";
import { Control } from "./control.ts";
import { Guard } from "./guard.ts";
import { Mastery } from "./mastery.ts";
import type { Stage } from "./control.ts";
import { Hands } from "./hands.ts";
import type { Program, Shell } from "./hands.ts";
import { LocalAi } from "./local.ts";
import { Models } from "./models.ts";
import { NaturalVoice } from "./natural.ts";
import { Learned } from "./learned.ts";
import { Pc } from "./pc.ts";
import type { VoiceProcess } from "./natural.ts";
import { Conversation, Memory } from "./memory.ts";
import { ledger } from "./pool.ts";
import { Skills } from "./skills.ts";
import { Settings } from "./settings.ts";
import { download } from "./update.ts";

// The windows are served from a private secure origin: camera and microphone work, and no port is opened. It keeps the name
// the app had before 3.0, because reports, the board and window places are stored under it.
const ORIGIN = "app://cisco";
const RENDERER = join(__dirname, "renderer");
const CSP = "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; "
  + "media-src 'self' blob: https:; connect-src 'self' blob:; font-src 'self' data:; worker-src 'self' blob:; frame-src https://www.youtube-nocookie.com; object-src 'none'; base-uri 'none'";
const COMPANION = { width: 380, height: 560 };
const HOTKEY = "Control+Shift+Space";
protocol.registerSchemesAsPrivileged([{ scheme: "app", privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } }]);
// Draw the 3D core in software when the PC has no working graphics driver; without this, WebGL fails and blanks the window.
app.commandLine.appendSwitch("enable-unsafe-swiftshader");
// On a PC with two graphics chips, Windows would otherwise give NOKTO the slow one.
app.commandLine.appendSwitch("force_high_performance_gpu");

let settings: Settings;
let local: LocalAi;
let natural: NaturalVoice;
let guard: Guard;
let dashboard: BrowserWindow | null = null;
let companion: BrowserWindow | null = null;
let chosenScreen = "";
let dragTimer: NodeJS.Timeout | undefined;
let lastLook: Buffer | null = null;

const webPreferences = {
  preload: join(__dirname, "preload.cjs"), sandbox: true, contextIsolation: true, nodeIntegration: false, spellcheck: false,
  // NOKTO keeps listening and answering while its window is behind others.
  backgroundThrottling: false,
};

function harden(window: BrowserWindow) {
  window.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith("https://")) void shell.openExternal(url);
    return { action: "deny" };
  });
  window.webContents.on("will-navigate", (event) => { if (!event.url.startsWith(`${ORIGIN}/`)) event.preventDefault(); });
  // A window that ran out of memory comes back by itself, but not again and again.
  let crashed = 0;
  window.webContents.on("render-process-gone", (_event, { reason }) => {
    if (reason === "clean-exit" || Date.now() - crashed < 60000) return;
    crashed = Date.now();
    console.warn("A window stopped -", reason);
    local.stop();
    setTimeout(() => { if (!window.isDestroyed()) window.webContents.reload(); }, 300);
  });
}

const command = (window: BrowserWindow | null, type: string, text?: string) => window?.webContents.send("command", { type, text });

function openDashboard(prompt?: string) {
  if (!dashboard) {
    const window = new BrowserWindow({ width: 1440, height: 860, minWidth: 720, minHeight: 560, show: false, title: "NOKTO", backgroundColor: "#03060a", frame: false, fullscreen: settings.config.fullscreen, webPreferences });
    dashboard = window;
    harden(window);
    window.once("ready-to-show", () => window.show());
    // Text keeps its size on large screens without Windows scaling.
    window.webContents.on("did-finish-load", () => window.webContents.setZoomFactor(Math.max(1, Math.min(1.6, screen.getDisplayMatching(window.getBounds()).workArea.height / 1080))));
    window.on("minimize", () => { command(window, "hidden"); if (settings.config.companion) showCompanion(); });
    for (const event of ["restore", "show", "focus"] as const) window.on(event as "show", () => { command(window, "shown"); hideCompanion(); });
    window.on("closed", () => { dashboard = null; app.quit(); });
    void window.loadURL(`${ORIGIN}/${prompt ? `?prompt=${encodeURIComponent(prompt)}` : ""}`);
    return;
  }
  hideCompanion();
  if (dashboard.isMinimized()) dashboard.restore();
  dashboard.show();
  dashboard.focus();
  if (prompt) command(dashboard, "prompt", prompt);
}

/** Bottom right of the main screen, or wherever the user last dragged it, if that is still on a screen. */
function companionBounds() {
  const saved = settings.config.companionAt.split(",").map(Number);
  if (saved.length === 2 && saved.every(Number.isFinite)) {
    const center = { x: saved[0] + COMPANION.width / 2, y: saved[1] + COMPANION.height - 160 };
    const area = screen.getDisplayNearestPoint(center).workArea;
    if (center.x > area.x && center.x < area.x + area.width && center.y > area.y && center.y < area.y + area.height) return { x: saved[0], y: saved[1], ...COMPANION };
  }
  const { x, y, width, height } = screen.getPrimaryDisplay().workArea;
  return { x: x + width - COMPANION.width, y: y + height - COMPANION.height, ...COMPANION };
}

const isLight = () => { const { power, slow } = settings.config; return power === "light" || (power !== "full" && slow); };
/** Made in a quiet moment, so that the change to the small window does not have to wait for it. */
function prepareCompanion() {
  if (companion || working || !settings.config.companion || isLight()) return;
  showCompanion(true);
}
function showCompanion(hidden = false) {
  if (companion) {
    companion.showInactive();
    command(companion, "shown");
    return;
  }
  const window = new BrowserWindow({
    ...companionBounds(), show: false, title: "NOKTO companion", frame: false, transparent: true, backgroundColor: "#00000000", hasShadow: false,
    resizable: false, maximizable: false, minimizable: false, fullscreenable: false, skipTaskbar: true, alwaysOnTop: true, webPreferences,
  });
  companion = window;
  harden(window);
  window.setAlwaysOnTop(true, "screen-saver");
  if (hidden) window.webContents.once("did-finish-load", () => setTimeout(() => { if (!window.isDestroyed() && !window.isVisible()) command(window, "hidden"); }, 1500));
  else window.once("ready-to-show", () => window.showInactive());
  let seen = "";
  const look = setInterval(() => {
    if (!window.isVisible()) return;
    const mouse = screen.getCursorScreenPoint(), { x, y } = window.getContentBounds(), text = `${mouse.x - x},${mouse.y - y}`;
    if (text !== seen) command(window, "pointer", seen = text);
  }, 50);
  window.on("closed", () => { clearInterval(look); companion = null; });
  void window.loadURL(`${ORIGIN}/?companion`);
}

function hideCompanion() {
  if (!companion?.isVisible()) return;
  command(companion, "hidden");
  companion.hide();
  // On a small PC it gives its memory back soon after, and is made anew the next time.
  const gone = companion;
  if (isLight()) setTimeout(() => { if (!gone.isDestroyed() && !gone.isVisible()) gone.destroy(); }, 5000);
}

/** The window follows the pointer while the button is held. */
function drag(start: boolean) {
  clearInterval(dragTimer);
  if (!companion) return;
  if (!start) {
    const { x, y } = companion.getBounds();
    void settings.update({ companionAt: `${x},${y}` });
    return;
  }
  const cursor = screen.getCursorScreenPoint();
  const from = companion.getBounds();
  dragTimer = setInterval(() => {
    const now = screen.getCursorScreenPoint();
    companion?.setBounds({ x: from.x + now.x - cursor.x, y: from.y + now.y - cursor.y, ...COMPANION });
  }, 16);
}

function windowAction(action: string, body: Record<string, unknown>) {
  if (action === "dashboard") openDashboard(typeof body.prompt === "string" ? body.prompt.slice(0, 4000) : undefined);
  else if (action === "companion") { showCompanion(); dashboard?.minimize(); }
  else if (action === "drag-start" || action === "drag-end") drag(action === "drag-start");
  // Clicks go through the empty parts of the companion's window to whatever is behind it. Linux cannot report the pointer then.
  else if (action === "solid" && process.platform !== "linux") companion?.setIgnoreMouseEvents(body.on !== true, { forward: true });
  // The frame is ready to draw, and may have missed the first place.
  else if (action === "pointing") command(pointer, "point", latest);
  else if (action === "warned") { if (dashboard && !dashboard.isMinimized() && !working) hideCompanion(); }
  else if (action === "minimize") dashboard?.minimize();
  else if (action === "fullscreen" && dashboard) {
    const fullscreen = !dashboard.isFullScreen();
    dashboard.setFullScreen(fullscreen);
    void settings.update({ fullscreen }).then(() => command(dashboard, "settings"));
  }
  else if (action === "stop") for (const window of [dashboard, companion]) command(window, "stop");
  else if (action === "quit") app.quit();
}

/** Settings that Windows itself has to know about. */
function applySettings() {
  const { startAtLogin, hotkey, companion: wanted, brain } = settings.config;
  if (app.isPackaged) app.setLoginItemSettings({ openAtLogin: startAtLogin, args: ["--companion"] });
  globalShortcut.unregisterAll();
  if (working) stopKey(true);
  if (hotkey) {
    globalShortcut.register(HOTKEY, () => {
      if (dashboard && !dashboard.isMinimized() && dashboard.isFocused()) { command(dashboard, "talk"); return; }
      const fresh = !companion;
      showCompanion();
      if (fresh) companion?.webContents.once("did-finish-load", () => setTimeout(() => command(companion, "talk"), 1200));
      else command(companion, "talk");
    });
  }
  if (!wanted) hideCompanion();
  guard.set(settings.config.guard, settings.config.guardApps, settings.config.guardMuted);
  if (brain === "gemini") local.stop(); else if (brain === "local") void local.start();
}

/** The screen that NOKTO looked at last. */
let watched: Electron.Display | null = null;
async function look() {
  const display = watched = companion?.isVisible() ? screen.getDisplayMatching(companion.getBounds()) : screen.getPrimaryDisplay();
  // Leave the companion itself out of the picture, only for the moment it is taken.
  companion?.setContentProtection(true);
  if (pointer && !pointer.isDestroyed()) pointer.hide();
  await new Promise((resolve) => setTimeout(resolve, 80));
  let image: NativeImage | undefined;
  try {
    const { width, height } = display.size;
    const scale = Math.min(1, 1600 / width);
    const sources = await desktopCapturer.getSources({ types: ["screen"], thumbnailSize: { width: Math.round(width * scale), height: Math.round(height * scale) } });
    image = (sources.find((source) => source.display_id === String(display.id)) ?? sources[0])?.thumbnail;
  } finally {
    companion?.setContentProtection(false);
  }
  if (!image || image.isEmpty()) throw new Error("The screen could not be captured.");
  const small = image.resize({ width: 48, height: 27 }).toBitmap();
  const previous = lastLook;
  lastLook = small;
  const difference = previous?.length === small.length ? small.reduce((sum, value, index) => sum + Math.abs(value - previous[index]), 0) / small.length : 255;
  return { frame: { mime: "image/jpeg", data: image.toJPEG(75).toString("base64"), label: "screen" }, changed: difference > 4 };
}

/** While NOKTO uses the browser, the mouse or the keyboard, his large window is out of the way and the small one shows what he does. */
let pc: Pc;
let working = false;
const stopKey = (on: boolean) => { if (on) globalShortcut.register("Escape", () => windowAction("stop", {})); else globalShortcut.unregister("Escape"); };
/** While a guide runs, a click on NOKTO's buttons must not close the menu that the user has just opened elsewhere. */
const quiet = () => { companion?.setFocusable(false); companion?.blur(); };
const stage: Stage = {
  begin: async (guide) => {
    if (working) { if (guide) { stopKey(false); quiet(); } return; }
    working = true;
    if (!guide) stopKey(true);
    const inTheWay = dashboard && !dashboard.isMinimized();
    if (inTheWay) dashboard!.minimize();
    const fresh = !companion;
    showCompanion();
    // Questions go to the small window from now on, so it has to be ready.
    if (fresh) await new Promise<void>((resolve) => { companion?.webContents.once("did-finish-load", () => setTimeout(resolve, 1200)); setTimeout(resolve, 8000); });
    else if (inTheWay) await new Promise((resolve) => setTimeout(resolve, 500));
    if (guide) quiet();
  },
  end: (said) => {
    working = false;
    stopKey(false);
    companion?.setFocusable(true);
    if (!companion?.isVisible()) return;
    if (said) command(companion, "said", said);
    if (!settings.config.companion) setTimeout(() => { if (!working && !settings.config.companion) hideCompanion(); }, 12000);
  },
  look: async () => (await look()).frame.data,
  spot: (x, y) => {
    const { bounds } = watched ?? screen.getPrimaryDisplay();
    const place = { x: Math.round(bounds.x + (x / 1000) * (bounds.width - 1)), y: Math.round(bounds.y + (y / 1000) * (bounds.height - 1)) };
    return process.platform === "win32" ? screen.dipToScreenPoint(place) : place;
  },
  dodge: (spot) => {
    if (!companion?.isVisible()) return;
    const { x, y } = process.platform === "win32" ? screen.screenToDipPoint(spot) : spot;
    const own = companion.getBounds();
    if (x < own.x || x > own.x + own.width || y < own.y || y > own.y + own.height) return;
    const { workArea } = screen.getDisplayMatching(own);
    companion.setBounds({ ...COMPANION, y: own.y, x: x > workArea.x + workArea.width / 2 ? workArea.x : workArea.x + workArea.width - COMPANION.width });
  },
  withEscape: async (press) => { stopKey(false); try { return await press(); } finally { stopKey(working); } },
  order: (what, ...args) => pc.order(what, ...args),
  pid: process.pid,
};

/** The frame of cubes that NOKTO puts around what he points at. It covers the screen, lets every click through, and is there only while he points. */
let pointer: BrowserWindow | null = null;
function point(mark: Mark | null) {
  if (!mark) { if (pointer && !pointer.isDestroyed()) { command(pointer, "point", "null"); pointer.hide(); } return; }
  stage.dodge({ x: mark.x + mark.w / 2, y: mark.y + mark.h / 2 });
  const real = { x: Math.round(mark.x), y: Math.round(mark.y), width: Math.round(mark.w), height: Math.round(mark.h) }, rect = process.platform === "win32" ? screen.screenToDipRect(null, real) : real;
  const { bounds } = screen.getDisplayMatching(rect), from = companion?.isVisible() ? companion.getBounds() : null;
  const text = JSON.stringify({ x: rect.x - bounds.x, y: rect.y - bounds.y, w: rect.width, h: rect.height, from: from && { x: from.x + from.width / 2 - bounds.x, y: from.y + from.height - 70 - bounds.y } });
  if (!pointer || pointer.isDestroyed()) {
    pointer = new BrowserWindow({ ...bounds, show: false, title: "NOKTO pointer", frame: false, transparent: true, backgroundColor: "#00000000", hasShadow: false, resizable: false, movable: false, focusable: false, fullscreenable: false, skipTaskbar: true, alwaysOnTop: true, webPreferences });
    harden(pointer);
    pointer.setIgnoreMouseEvents(true);
    pointer.setAlwaysOnTop(true, "screen-saver");
    void pointer.loadURL(`${ORIGIN}/?pointer`);
  }
  latest = text;
  pointer.setBounds(bounds);
  pointer.showInactive();
  // The small window has the buttons, so it stays above the frame.
  companion?.moveTop();
  command(pointer, "point", text);
}
let latest = "null";
function showCard(card: Card | null) {
  for (const window of [dashboard, companion]) command(window, "coach", JSON.stringify(card));
  if (!card && pointer && !pointer.isDestroyed()) { pointer.destroy(); pointer = null; }
}

/** One window alone, for the guard. */
const seenWindows = new Map<number, Buffer>();
async function lookAt(id: number) {
  const sources = await desktopCapturer.getSources({ types: ["window"], thumbnailSize: { width: 1400, height: 1000 } }), image = sources.find((source) => source.id.startsWith(`window:${id}:`))?.thumbnail;
  if (!image || image.isEmpty()) throw new Error("That window could not be captured.");
  const small = image.resize({ width: 48, height: 34 }).toBitmap(), previous = seenWindows.get(id);
  seenWindows.clear();
  seenWindows.set(id, small);
  const difference = previous?.length === small.length ? small.reduce((sum, value, index) => sum + Math.abs(value - previous[index]), 0) / small.length : 255;
  return { frame: { mime: "image/jpeg", data: image.toJPEG(75).toString("base64"), label: "screen" }, changed: difference > 2 };
}

/** Start a program that outlives NOKTO, then quit so it can replace or remove the app's files. */
function handOver(program: string, args: string[]) {
  spawn(program, args, { detached: true, stdio: "ignore" }).unref();
  setTimeout(() => app.quit(), 400);
}

const desktop: Desktop = {
  version: app.getVersion(),
  screens: async () => {
    const own = new Set([dashboard?.getMediaSourceId(), companion?.getMediaSourceId()]);
    const sources = await desktopCapturer.getSources({ types: ["screen", "window"], thumbnailSize: { width: 320, height: 200 } });
    return sources.filter((source) => !own.has(source.id)).map((source) => ({ id: source.id, name: source.name, thumbnail: source.thumbnail.toDataURL() }));
  },
  chooseScreen: (id) => { chosenScreen = id; },
  look,
  window: windowAction,
  announce: (what) => { command(dashboard, what); command(companion, what); },
  progress: (doing) => { for (const window of [dashboard, companion]) command(window, "doing", doing); },
  ask: (question) => { for (const window of question ? [companion] : [dashboard, companion]) command(window, "confirm", JSON.stringify(question)); },
  plan: (plan) => { for (const window of [dashboard, companion]) command(window, "plan", JSON.stringify(plan)); },
  recording: (now) => { for (const window of [dashboard, companion]) command(window, "recording", JSON.stringify(now)); },
  check: async () => {
    const results: Array<{ name: string; ok: boolean; detail: string }> = [];
    const step = async (name: string, run: () => Promise<string>) => {
      try { results.push({ name, ok: true, detail: await run() }); } catch (error) { results.push({ name, ok: false, detail: (error as Error).message.slice(0, 300) }); }
    };
    await step("Sees the screen", async () => `${Math.round((await look()).frame.data.length * 0.75 / 1024)} KB picture`);
    await step("Sees open windows", async () => `${(await pc.order("windows")).length} windows`);
    await step("Reads buttons and fields", async () => `${(await pc.order("elements")).length} elements in the window in front`);
    await step("Finds installed programs", async () => { const { length } = await (programs ??= listPrograms().catch((error) => { programs = null; throw error; })); if (!length) throw new Error("The Start menu came back empty."); return `${length} programs`; });
    await step("Moves the mouse and types", async () => {
      if (!dashboard) throw new Error("The window is closed.");
      dashboard.show(); dashboard.focus();
      const spotOf = () => dashboard!.webContents.executeJavaScript("(() => { const field = document.querySelector('.command input'), box = field.getBoundingClientRect(); return { x: box.x + box.width / 2, y: box.y + box.height / 2, value: field.value, zoom: 1 }; })()");
      const { x, y } = await spotOf(), bounds = dashboard.getContentBounds(), zoom = dashboard.webContents.getZoomFactor();
      const place = { x: Math.round(bounds.x + x * zoom), y: Math.round(bounds.y + y * zoom) }, real = process.platform === "win32" ? screen.dipToScreenPoint(place) : place;
      await pc.order("click", real.x, real.y, "left", 1);
      await new Promise((resolve) => setTimeout(resolve, 250));
      await pc.order("type", "NOKTO can type é");
      await new Promise((resolve) => setTimeout(resolve, 400));
      const { value } = await spotOf();
      if (!value.includes("NOKTO can type é")) throw new Error(`The text field shows “${String(value).slice(0, 60)}” instead.`);
      return "clicked into NOKTO's own text field and wrote a sentence";
    });
    return results;
  },
  apps: async () => [...new Set((await pc.order("windows")).filter(({ pid }) => pid !== process.pid).map(({ app }) => app).filter(Boolean))].sort((a, b) => a.localeCompare(b)),
  settingsSaved: applySettings,
  openDataFolder: () => { void shell.openPath(app.getPath("userData")); },
  install: async (release, onProgress) => {
    const installer = await download(release, app.getPath("temp"), onProgress);
    if (process.platform !== "win32") throw new Error("Updates install on Windows only.");
    handOver(installer, ["--updated", "/S", "--force-run"]);
  },
  uninstall: (wipe) => {
    const uninstaller = join(dirname(app.getPath("exe")), "Uninstall NOKTO.exe");
    if (!existsSync(uninstaller)) throw new Error("The uninstaller was not found.");
    app.setLoginItemSettings({ openAtLogin: false });
    // The downloaded AI is gigabytes that nobody would find later, so it goes in any case.
    void Promise.allSettled([local.remove(), natural.remove()]).then(() => handOver(uninstaller, wipe ? ["--delete-app-data"] : []));
  },
};

/** The Start menu, with the programs from the Microsoft Store. */
let programs: Promise<Program[]> | null = null;
async function listPrograms(): Promise<Program[]> {
  if (process.platform !== "win32") return [];
  const { stdout } = await promisify(execFile)("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", "[Console]::OutputEncoding=[Text.Encoding]::UTF8; ConvertTo-Json -Compress @(Get-StartApps | Select-Object Name,AppID)"], { windowsHide: true, timeout: 20000, maxBuffer: 8_000_000 });
  return (JSON.parse(stdout) as Array<{ Name: string; AppID: string }>).map(({ Name, AppID }) => ({ name: Name, id: AppID }));
}
const shellForHands = (): Shell => ({
  home: app.getPath("home"),
  folders: Object.fromEntries((["desktop", "documents", "downloads", "pictures", "music", "videos"] as const).map((name) => [name, app.getPath(name)])),
  open: async (path) => { const problem = await shell.openPath(path); if (problem) throw new Error(problem); },
  show: (path) => shell.showItemInFolder(path),
  web: (url) => shell.openExternal(url),
  trash: (path) => shell.trashItem(path),
  programs: () => (programs ??= listPrograms().catch((error) => { programs = null; throw error; })),
  launch: async (id) => { spawn("explorer.exe", [`shell:AppsFolder\\${id}`], { detached: true, stdio: "ignore" }).unref(); },
});

async function serveFile(pathname: string) {
  const file = join(RENDERER, pathname === "/" ? "index.html" : decodeURIComponent(pathname));
  const inside = relative(RENDERER, file);
  if (inside.startsWith("..") || isAbsolute(inside)) return new Response("Not found", { status: 404 });
  const response = await net.fetch(pathToFileURL(file).href).catch(() => new Response("Not found", { status: 404 }));
  const headers = new Headers(response.headers);
  headers.set("Content-Security-Policy", CSP);
  return new Response(response.body, { status: response.status, headers });
}

// Before 3.0 the app had another name, and so had its folder. This has to happen before Chromium opens the folder.
const movedIn = app.getPath("userData") === join(app.getPath("appData"), "NOKTO") && moveIn(join(app.getPath("appData"), "CISCO"), app.getPath("userData"));
if (movedIn && app.isPackaged) app.setLoginItemSettings({ openAtLogin: false, name: "electron.app.CISCO" });

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on("second-instance", () => openDashboard());
  app.on("window-all-closed", () => app.quit());

  void app.whenReady().then(async () => {
    nativeTheme.themeSource = "dark";
    const data = app.getPath("userData");
    settings = await Settings.open(join(data, "settings.json"), {
      encrypt: async (value) => (await safeStorage.encryptStringAsync(value)).toString("base64"),
      decrypt: async (value) => (await safeStorage.decryptStringAsync(Buffer.from(value, "base64"))).result,
    });
    // The new look comes with the new name. The old ones can be chosen again.
    if (movedIn) await settings.update({ theme: "arc", body: "", colors: "", rivalBody: "", rivalColors: "", backdrop: "" });
    local = new LocalAi(join(data, "ai"));
    natural = new NaturalVoice(join(data, "voice"), (folder) => utilityProcess.fork(join(__dirname, "voice-worker.cjs"), [folder], { serviceName: "NOKTO voice" }) as VoiceProcess, () => { for (const window of [dashboard, companion]) command(window, "settings"); });
    pc = new Pc(join(__dirname, "pc").replace("app.asar", "app.asar.unpacked"));
    app.on("will-quit", () => { local.stop(); natural.stop(); pc.stop(); });
    const memory = new Memory(join(data, "memory.json")), conversation = new Conversation(join(data, "conversation.json"));
    if (!settings.config.knowledge) { memory.learn(); void settings.update({ knowledge: true }); }
    app.on("will-quit", () => { memory.flush(); conversation.flush(); });
    ledger.open(join(data, "usage.json"));
    const mastery = new Mastery(join(data, "mastery.json")), coach = new Coach({ order: stage.order, pid: process.pid, point, card: showCard });
    guard = new Guard({
      order: stage.order, pid: process.pid, look: lookAt, canSee: () => canSee(settings.config), ask: (prompt, images) => ask(settings.config, prompt, { images, maxTokens: 200, budgetMs: 20000 }),
      warn: (warning) => { if (working) return; const fresh = !companion; showCompanion(); const tell = () => command(companion, "warn", JSON.stringify(warning)); if (fresh) companion?.webContents.once("did-finish-load", () => setTimeout(tell, 1200)); else tell(); },
    });
    const api = createApi({ coach, mastery, learned: new Learned(join(data, "learned.json")), skills: new Skills(join(data, "skills")), local, natural, hands: new Hands(shellForHands()), control: new Control(new Browser(join(data, "browser"), process.env.NOKTO_BROWSER_FLAGS?.split(" ")), stage, coach, mastery), models: new Models(join(data, "models")), memory, conversation, settings, desktop });

    protocol.handle("app", (request) => {
      const { host, pathname } = new URL(request.url);
      if (`app://${host}` !== ORIGIN) return new Response("Not found", { status: 404 });
      return pathname.startsWith("/api/") ? api(request) : serveFile(pathname);
    });

    // Camera, microphone and screen share, for NOKTO's own page only.
    const allowed = new Set(["media", "display-capture", "fullscreen", "clipboard-sanitized-write"]);
    session.defaultSession.setPermissionRequestHandler((contents, permission, callback) => callback(allowed.has(permission) && contents.getURL().startsWith(`${ORIGIN}/`)));
    session.defaultSession.setPermissionCheckHandler((_contents, permission, origin) => allowed.has(permission) && origin.replace(/\/$/, "") === ORIGIN);
    session.defaultSession.setDisplayMediaRequestHandler((_request, callback) => {
      const id = chosenScreen;
      chosenScreen = ""; // one choice allows one share
      void desktopCapturer.getSources({ types: ["screen", "window"], thumbnailSize: { width: 0, height: 0 } }).then((sources) => {
        const source = sources.find((item) => item.id === id);
        // Electron throws after it has refused a request that got no picture.
        try { callback(source ? { video: source } : {}); } catch { /* the window hears about the refusal */ }
      });
    });

    applySettings();
    if (settings.config.natural) setTimeout(() => void natural.install(), 6000);
    if (process.argv.includes("--companion") && settings.config.companion) showCompanion();
    else openDashboard();
    // Loading a second window and the voice at the start would take the power away from NOKTO's first appearance.
    setTimeout(prepareCompanion, 25_000);
  });
}
