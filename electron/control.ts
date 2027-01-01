/**
 * Lets the AI use websites and programs like a person: look, click, type, look again. This file decides what it may do
 * alone and what needs a yes. The user can stop everything at any moment.
 */
import type { Browser } from "./browser.ts";
import { markOf } from "./coach.ts";
import type { Coach, Mark } from "./coach.ts";
import { isAtHome, isKnown } from "./hands.ts";
import { CODES, keyCodes } from "./keys.ts";
import { stepOf } from "./mastery.ts";
import type { Mastery } from "./mastery.ts";
import type { Call } from "./hands.ts";
import type { Element, Order, Window } from "./pc.ts";

/** What only the desktop can do. Tests replace it. */
export type Stage = {
  /** Clears the way: NOKTO's window gives up the screen, and the Esc key stops him. With `guide` the user works, so Esc stays theirs. */
  begin: (guide?: boolean) => Promise<void>;
  /** The work is over. `said` is the last thing NOKTO said, for the small window. */
  end: (said: string) => void;
  /** A JPEG of the screen, as base64. */
  look: () => Promise<string>;
  /** From the AI's 0 to 1000 to real pixels on that screen. */
  spot: (x: number, y: number) => { x: number; y: number };
  /** Moves the small companion away from there. */
  dodge: (spot: { x: number; y: number }) => void;
  /** Lets NOKTO press Esc himself without stopping himself. */
  withEscape: <T>(press: () => Promise<T>) => Promise<T>;
  order: Order;
  pid: number;
};
/** One request of the user, from the first step to the last. */
export type Task = {
  /** What the user said. */
  asked: string;
  /** Files, pictures or pages have been read, so an address could carry something away. */
  seen: boolean;
  /** What was typed last, to show before it is sent. */
  typed: string;
  /** The window that NOKTO works in. */
  target: number;
};
export type View = { text: unknown; picture?: string };
export type Move = { ask?: string[]; say: string; run: () => Promise<{ result: string; view?: View; /** A skill that has just become theirs. */ earned?: string }> };

const text = (description: string) => ({ type: "STRING", description });
const flag = (description: string) => ({ type: "BOOLEAN", description });
const number = (description: string) => ({ type: "NUMBER", description });
const tool = (name: string, description: string, properties: Record<string, object> = {}, required: string[] = []) => ({ name, description, ...(Object.keys(properties).length ? { parameters: { type: "OBJECT", properties, required } } : {}) });
const FINAL = flag("True when this step sends, posts, buys, books, deletes, or changes something for good. The user is asked first.");
const REF = text("The ref of the element from the latest view, for example e12.");
export const CONTROLS = [
  tool("browser_open", "Opens a page in NOKTO's own browser, where you can click and type. Returns the page.", { url: text("The full address. Write back to go one page back.") }, ["url"]),
  tool("browser_look", "Returns the current page of NOKTO's browser again."),
  tool("browser_click", "Clicks an element of the page. Returns the page afterwards.", { ref: REF, final: FINAL }, ["ref"]),
  tool("browser_type", "Replaces the text of a field, or chooses an entry of a list. Returns the page afterwards.", { ref: REF, text: text("The text, or the entry to choose."), enter: flag("Press Enter afterwards."), final: FINAL }, ["ref", "text"]),
  tool("browser_key", "Presses a key in the page, such as PageDown, Escape, Space or k.", { key: text("The key.") }, ["key"]),
  tool("screen_look", "Shows the user's screen: a picture, the open windows, and the buttons and fields of the window in front."),
  tool("screen_click", "Clicks on the screen, on an element or on a position. Returns the screen afterwards.", { ref: text("The ref of an element from the latest view, for example s12. Better than a position."), x: number("0 is the left edge, 1000 the right edge."), y: number("0 is the top, 1000 the bottom."), button: { type: "STRING", enum: ["left", "right", "middle"] }, double: flag("Double-click."), final: FINAL }),
  tool("screen_type", "Types text where the cursor is, in the window in front. Returns the screen afterwards.", { text: text("The text."), enter: flag("Press Enter afterwards."), final: FINAL }, ["text"]),
  tool("screen_keys", "Presses keys together, such as ctrl+s, alt+tab, win, enter, volumeup, volumemute, playpause. Returns the screen afterwards.", { keys: text("The keys, joined with +."), final: FINAL }, ["keys"]),
  tool("screen_scroll", "Turns the mouse wheel over a position. Returns the screen afterwards.", { x: number("0 to 1000."), y: number("0 to 1000."), steps: number("Below 0 scrolls down, above 0 up. 3 is about a third of a page.") }, ["x", "y", "steps"]),
  tool("use_window", "Brings a window to the front, or minimizes, maximizes or closes it.", { title: text("A part of its title or the name of its program."), action: { type: "STRING", enum: ["focus", "minimize", "maximize", "close"] } }, ["title", "action"]),
  tool("teach_on_screen", "Starts to show the user how THEY do something in a program, in their own real window: you point, they click. Use it when they ask how something is done, or want to learn or practice it. Returns the screen, or the result when they already knew it. To do it for them, use the other tools instead.", { skill: text("What they learn, short and general, such as: Export a PDF. Use exactly the name from the list of skills if it is there."), app: text("The program, such as Word.") }, ["skill", "app"]),
  tool("guide_step", "Points at one thing on the screen and waits until the user has done it. Returns the screen afterwards.", { ref: text("The ref of the element from the latest view, for example s12. Better than a position."), x: number("0 to 1000, when it has no ref."), y: number("0 to 1000."), say: text("What to do and why, in one short sentence: Click Insert, that is where everything lives that you can add."), hint: text("For the next time: a nudge that does not name the button, such as: Where would you find things that you can add?"), action: { type: "STRING", enum: ["click", "type", "keys", "other"], description: "What they do there. Use other when it cannot be seen, such as drawing or choosing something themselves." }, keys: text("For keys: the keys, such as ctrl+s.") }, ["say", "hint", "action"]),
  tool("finish_guide", "Ends the guide after the last step.", { worked: flag("True when you have seen on the screen that they reached the goal.") }, ["worked"]),
  tool("wait", "Waits, for example until a program has started.", { seconds: number("1 to 15.") }, ["seconds"]),
];
const NAMES = new Set(CONTROLS.map(({ name }) => name));
const GUIDES = new Set(["teach_on_screen", "guide_step", "finish_guide"]);
export const isControl = (name: string) => NAMES.has(name);

/** Words on buttons that cannot be taken back, in English and Malay. */
const RISKY = /\b(?:send|post|publish|tweet|reply|comment|submit|confirm|buy|pay|payment|purchase|order(?! (?:by|history|status|details))|checkout|check out|place (?:order|bid)|subscribe|unsubscribe|donate|transfer|withdraw|book(?! ?(?:s|club))|reserve|delete|remove|discard|erase|empty|uninstall|install|format|reset|restart|shut ?down|sign ?out|log ?out|share|invite|accept (?:offer|terms)|agree|hantar|kirim|beli|bayar|padam|buang|sahkan)\b/i;
/** Typing here runs commands or changes Windows. */
const COMMANDS = /^(?:cmd|powershell(?:_ise)?|pwsh|windowsterminal|wt|conhost|openconsole|wsl|bash|mintty|regedit|mmc|taskmgr)$/i;
/** With Enter, these start whatever was typed. */
const STARTS = /^(?:searchhost|searchapp|startmenuexperiencehost|shellexperiencehost)$/i;
/** Never touched. */
const SECRETS = /1password|keepass|bitwarden|lastpass|dashlane|credentialuibroker|logonui|consent/i;
/** Here Enter is only a new line. */
const EDITORS = /^(?:notepad(?:\+\+)?|winword|wordpad|write|code|onenote|soffice(?:\.bin)?|excel|powerpnt|obsidian)$/i;

/** Titles of videos and articles contain such words as well, so a long link does not count. */
const isRisky = (name: string, role: string) => RISKY.test(name) && !(/^(?:a|link|hyperlink|listitem|text|dataitem)$/i.test(role) && name.split(/\s+/).length > 5);

const short = (value: string, max = 160) => { const line = value.replace(/\s+/g, " ").trim(); return line.length > max ? `${line.slice(0, max)}…` : line; };
const say = (value: unknown, name: string, max = 4000) => { if (typeof value !== "string" || !value.trim() || value.length > max) throw new Error(`The ${name} is missing or too long.`); return value; };
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export class Control {
  #browser: Browser;
  #stage: Stage;
  /** The user has let NOKTO use the mouse and keyboard. Lasts until NOKTO closes. */
  #allowed = false;
  #busy = false;
  /** They have let NOKTO look at the screen while he guides them. */
  #sees = false;
  #elements: Element[] = [];
  #coach: Coach;
  #mastery: Mastery;
  constructor(browser: Browser, stage: Stage, coach: Coach, mastery: Mastery) { this.#browser = browser; this.#stage = stage; this.#coach = coach; this.#mastery = mastery; }

  /** Gives the screen back. Does nothing when it was not needed. */
  end(said: string) { if (this.#busy) { this.#coach.end(); this.#busy = false; this.#stage.end(said); } }

  async #page(): Promise<View> { return { text: await this.#browser.look() }; }
  async #screen(task: Task): Promise<View> {
    const { order, look, pid } = this.#stage;
    task.seen = true;
    const [windows, picture] = [await order("windows"), await look()];
    const front = windows.find(({ active }) => active);
    if (front && front.pid !== pid) task.target = front.id;
    // A window that does not answer still shows in the picture.
    this.#elements = front && front.pid !== pid && !SECRETS.test(front.app) ? await order("elements").catch(() => []) : [];
    return { picture, text: {
      front: front ? `${front.title} (${front.app})` : "nothing",
      windows: windows.filter((window) => window.pid !== pid).map(({ title, app, minimized }) => `${short(title, 90)} (${app})${minimized ? ", minimized" : ""}`),
      elements: this.#elements.map(({ role, name, value, password }, index) => `s${index} ${role} "${name}"${password ? " (password)" : value && value !== name ? `: ${value}` : ""}`).join("\n"),
    } };
  }

  /** The window in front. NOKTO's own bubble may have taken its place while the user clicked on it. */
  async #front(task: Task): Promise<Window> {
    const { order, pid } = this.#stage;
    let front = await order("active");
    if (front.pid === pid && task.target) { await order("window", task.target, "focus"); await pause(250); front = await order("active"); }
    if (front.pid === pid) throw new Error("NOKTO's own window is in front, and it is off limits. Bring another window to the front.");
    if (SECRETS.test(front.app)) throw new Error("That window handles passwords or permissions. The user has to do this part.");
    return front;
  }

  /** Checks one step. Throws with a reason that the AI can work with. */
  async prepare({ name, args }: Call, task: Task): Promise<Move> {
    if (name === "wait") { const seconds = Math.max(1, Math.min(15, Number(args.seconds) || 2)); return { say: "Waiting", run: async () => { await pause(seconds * 1000); return { result: "Done waiting. Look again." }; } }; }
    this.#busy = true;
    if (GUIDES.has(name)) { await this.#stage.begin(true); return this.#guide(name, args, task); }
    await this.#stage.begin();
    if (name.startsWith("browser_")) return this.#web(name, args, task);
    const move = await this.#pc(name, args, task);
    if (this.#allowed) return move;
    return { ...move, ask: ["Let NOKTO see your screen and use your mouse and keyboard until you close him? Esc stops him at any time.", ...(move.ask ?? [])], run: () => { this.#allowed = true; return move.run(); } };
  }

  /** Here the user has the mouse. NOKTO looks, points and waits. */
  async #guide(name: string, args: Record<string, unknown>, task: Task): Promise<Move> {
    const coach = this.#coach, mastery = this.#mastery, { lesson } = coach;
    if (name === "teach_on_screen") {
      const wish = say(args.skill, "skill", 80).trim(), app = typeof args.app === "string" ? args.app.trim().slice(0, 40) : "", known = mastery.find(wish, app);
      const ask = this.#allowed || this.#sees ? undefined : ["Let NOKTO see your screen while he guides you, until you close him? He only points. You click."];
      if (known?.steps.length && known.level > 0) return { say: `Practicing: ${known.name}`, ask, run: async () => {
        this.#sees = true;
        const { finished, helped, proven } = await coach.practice(known.name, known.app, known.steps, known.level >= 2);
        if (!finished) return { result: "The user ended the practice before the last step. Say one friendly sentence, and do not go on." };
        if (!proven) return { result: "The user says that it is done, but you have not seen most of the steps, so it does not count. Say so kindly in one sentence." };
        const { skill, earned } = mastery.practiced(known.name, helped)!;
        return { earned: earned ? skill.name : undefined, result: earned ? "They did it completely alone. This skill is theirs now. Be glad with them in one short sentence." : helped ? "They did it with your help. Next time they try the same again. Say one encouraging sentence." : skill.level === 3 ? "They still can do it alone. Say so in one short sentence." : "They did it with hints only. Next time they do it alone. Say so in one short sentence." };
      } };
      return { say: `Showing how: ${wish}`, ask, run: async () => {
        this.#sees = true;
        coach.begin(known?.name ?? wish, known?.app ?? (app || "This PC"));
        return { result: "The guide has begun. Call guide_step for the first thing that they have to do now. If the program is not open, open it with open_item first. One small step at a time, and always look at the new view before the next. When they have reached the goal, call finish_guide.", view: await this.#screen(task) };
      } };
    }
    if (!lesson) throw new Error("No guide is running. Call teach_on_screen first.");
    if (name === "finish_guide") return { say: "Finishing", run: async () => {
      const { skill, app, steps } = lesson;
      coach.end();
      if (args.worked !== true || !steps.length) return { result: "Nothing was noted. Tell the user in one sentence what was in the way." };
      mastery.shown(skill, app, steps);
      return { result: `Noted. They have done it once, with ${steps.length} steps. Say in one or two short sentences what they just did, and that next time they only get hints.` };
    } };
    const known = args.ref === undefined ? undefined : this.#elements[Number(String(args.ref).replace(/^s/, ""))];
    if (args.ref !== undefined && !known) throw new Error("That element is not in the latest view. Look at the screen again.");
    const placed = [args.x, args.y].every((value) => typeof value === "number" && value >= 0 && value <= 1000);
    const step = stepOf({ ...args, name: known?.password ? "" : known?.name, role: known?.role });
    if (!step) throw new Error("Say what the user should do.");
    if (step.action === "click" && !known && !placed) throw new Error("Give a ref, or x and y from 0 to 1000.");
    if (step.action === "keys") keyCodes(step.keys);
    const mark: Mark | null = known ? markOf(known) : placed ? markOf(this.#stage.spot(args.x as number, args.y as number)) : null;
    return { say: step.say, run: async () => {
      const how = await coach.step(step, mark);
      if (how === "stop") return { result: "The user ended the guide. Do not go on. Say one friendly sentence." };
      return { result: how === "done" ? "They did it. This is the screen now. If it went wrong, help them back with the next step." : "They pressed Next. Look whether it is really done.", view: await this.#screen(task) };
    } };
  }

  async #web(name: string, args: Record<string, unknown>, task: Task): Promise<Move> {
    const browser = this.#browser;
    const after = async (result: string) => { task.seen = true; return { result, view: await this.#page() }; };
    if (name === "browser_look") return { say: "Reading the page", run: () => after("This is the page now.") };
    if (name === "browser_key") {
      const key = say(args.key, "key", 30).trim();
      return { say: `Pressing ${key}`, ask: /enter/i.test(key) ? [`Press Enter in ${new URL(browser.url || "about:blank").hostname || "the browser"}?${task.typed ? ` Last typed: “${short(task.typed)}”` : ""}`] : undefined, run: async () => { await browser.key(key); return after("Pressed."); } };
    }
    if (name === "browser_open") {
      const wish = say(args.url, "address").trim();
      if (/^back$/i.test(wish)) return { say: "Going back", run: async () => { await browser.back(); return after("Went back."); } };
      const url = URL.parse(/^[a-z][a-z\d+.-]*:/i.test(wish) ? wish : `https://${wish}`);
      if (!url || !/^https?:$/.test(url.protocol) || url.username) throw new Error("NOKTO opens http and https addresses only.");
      const known = url.hostname === URL.parse(browser.url)?.hostname || isKnown(url, task.asked);
      // An address can carry away what NOKTO has read, and one at home can switch things.
      const ask = isAtHome(url) || (task.seen && !known && (url.search || url.pathname.length > 60)) ? [`Open ${short(url.href, 300)}?`] : undefined;
      return { say: `Opening ${url.hostname}`, ask, run: async () => { await browser.open(url.href); return after("Opened."); } };
    }
    const ref = say(args.ref, "ref", 20).trim(), target = await browser.about(ref), site = URL.parse(browser.url)?.hostname || "the browser";
    const same = async () => { if ((await browser.about(ref)).name !== target.name) throw new Error("The page has changed meanwhile. Look at it again."); };
    if (name === "browser_click") {
      const risky = args.final === true || isRisky(target.name, target.role) || (/submit/.test(target.kind) && !target.searches);
      return { say: `Clicking ${short(target.name, 40) || target.role}`, ask: risky ? [`Click “${short(target.name) || target.role}” on ${site}?${task.typed ? ` Last typed: “${short(task.typed)}”` : ""}`] : undefined, run: async () => { if (risky) await same(); await browser.click(ref); return after("Clicked."); } };
    }
    const words = say(args.text, "text", 20000);
    if (/password|\bcc-|one-time-code/.test(target.kind)) throw new Error("NOKTO never types passwords, codes or card numbers. Ask the user to type it in the browser window, and wait.");
    const sends = args.final === true || (args.enter === true && !target.searches);
    return { say: `Typing in ${short(target.name, 40) || "a field"}`, ask: sends ? [`Type “${short(words)}” into “${short(target.name) || target.role}” on ${site} and send it?`] : undefined, run: async () => { task.typed = words; if (sends) await same(); await browser.type(ref, words, args.enter === true); return after("Typed."); } };
  }

  async #pc(name: string, args: Record<string, unknown>, task: Task): Promise<Move> {
    const { order, spot, dodge, pid, withEscape } = this.#stage;
    const after = async (result: string) => { await pause(700); return { result, view: await this.#screen(task) }; };
    if (name === "screen_look") return { say: "Looking at the screen", run: async () => ({ result: "This is the screen now.", view: await this.#screen(task) }) };
    if (name === "use_window") {
      const wanted = say(args.title, "title", 200).toLowerCase().trim(), action = String(args.action);
      if (!["focus", "minimize", "maximize", "close"].includes(action)) throw new Error("Unknown action.");
      const window = (await order("windows")).find((item) => item.pid !== pid && (item.title.toLowerCase().includes(wanted) || item.app.toLowerCase().includes(wanted)));
      if (!window) throw new Error("No open window has that name.");
      return { say: `${action === "focus" ? "Switching to" : `${action[0].toUpperCase()}${action.slice(1, -1)}ing`} ${short(window.title, 40)}`, ask: action === "close" ? [`Close ${short(window.title)}?`] : undefined, run: async () => { await order("window", window.id, action); return after("Done."); } };
    }
    if (name === "screen_click" || name === "screen_scroll") {
      const known = args.ref === undefined ? undefined : this.#elements[Number(String(args.ref).replace(/^s/, ""))];
      if (args.ref !== undefined && !known) throw new Error("That element is not in the latest view. Look at the screen again.");
      if (!known && ![args.x, args.y].every((value) => typeof value === "number" && value >= 0 && value <= 1000)) throw new Error("Give a ref, or x and y from 0 to 1000.");
      const place = known ? { x: known.x, y: known.y } : spot(args.x as number, args.y as number);
      dodge(place);
      const under = async () => {
        const window = await order("at", place.x, place.y);
        // His own buttons say yes for the user, so he must never reach them.
        if (window.pid === pid) throw new Error("NOKTO's own window is there, and it is off limits.");
        if (SECRETS.test(window.app)) throw new Error("That window handles passwords or permissions. The user has to do this part.");
        return window;
      };
      const window = await under();
      if (name === "screen_scroll") return { say: "Scrolling", run: async () => { await under(); await order("scroll", place.x, place.y, Math.max(-20, Math.min(20, Math.round(Number(args.steps) || -3)))); return after("Scrolled."); } };
      const element = known ?? await order("element", place.x, place.y).catch(() => null), title = short(element?.name ?? "");
      const risky = args.final === true || isRisky(title, element?.role ?? "");
      return {
        say: `Clicking ${title.slice(0, 40) || `in ${window.app}`}`, ask: risky ? [`Click “${title || "here"}” in ${short(window.title, 80)}?${task.typed ? ` Last typed: “${short(task.typed)}”` : ""}`] : undefined,
        run: async () => {
          const now = await under();
          if (now.id !== window.id || (risky && (await order("element", place.x, place.y).catch(() => null))?.name !== element?.name)) throw new Error("The screen has changed meanwhile. Look at it again.");
          await order("click", place.x, place.y, ["right", "middle"].includes(String(args.button)) ? String(args.button) : "left", args.double === true ? 2 : 1);
          return after("Clicked.");
        },
      };
    }

    // Typing goes to the window in front.
    const front = await this.#front(task), field = await order("focused").catch(() => null);
    if (field?.password) throw new Error("NOKTO never types passwords. Ask the user to type it, and wait.");
    task.target = front.id;
    const where = short(front.title, 80) || front.app, searches = /search|\bfind\b|\bcari\b/i.test(field?.name ?? "") && !STARTS.test(front.app);
    const still = async () => { if ((await this.#front(task)).id !== front.id) throw new Error("Another window is in front now. Look at the screen again."); };
    const console_ = COMMANDS.test(front.app) || (/^explorer$/i.test(front.app) && front.kind === "#32770");
    if (name === "screen_type") {
      const words = say(args.text, "text", 20000), sends = args.enter === true || /\n/.test(words);
      const risky = args.final === true || console_ || (sends && !searches && !EDITORS.test(front.app));
      return { say: `Typing in ${front.app}`, ask: risky ? [`Type “${short(words, 600)}”${sends ? " and press Enter" : ""} in ${where}?${console_ ? " This can run a command." : ""}`] : undefined, run: async () => { await still(); task.typed = words; await order("type", args.enter === true ? `${words}\n` : words); return after("Typed."); } };
    }
    if (name !== "screen_keys") throw new Error("NOKTO cannot do that.");
    const keys = say(args.keys, "keys", 60).trim(), codes = keyCodes(keys), has = (...names: string[]) => names.every((key) => codes.includes(CODES[key]));
    const risky = args.final === true || (has("enter") && (console_ || (!searches && !EDITORS.test(front.app)))) || (has("win") && codes.length > 1 && /[rx]$/i.test(keys)) || (has("delete") && /^explorer$/i.test(front.app)) || (has("alt") && codes.includes(115));
    const press = () => order("keys", codes.join(","));
    return { say: `Pressing ${keys}`, ask: risky ? [`Press ${keys} in ${where}?${has("enter") && task.typed ? ` Last typed: “${short(task.typed)}”` : ""}`] : undefined, run: async () => { await still(); await (has("esc") ? withEscape(press) : press()); return after("Pressed."); } };
  }
}
