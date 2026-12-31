/**
 * The browser that NOKTO drives. It is the user's own Chrome or Edge with a separate profile, because browsers do not let
 * anyone drive the everyday one. It starts as a normal browser, so that the user can sign in to sites there, once.
 */
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import type { Browser as Link, Locator, Page } from "playwright-core";

const PLACES = ["Google/Chrome/Application/chrome.exe", "Microsoft/Edge/Application/msedge.exe", "BraveSoftware/Brave-Browser/Application/brave.exe"];
const MAX_PAGE = 24_000;
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export function findBrowser(): string {
  const { ProgramFiles, "ProgramFiles(x86)": older, LOCALAPPDATA, NOKTO_BROWSER } = process.env;
  const found = [NOKTO_BROWSER, ...PLACES.flatMap((place) => [ProgramFiles, older, LOCALAPPDATA].filter(Boolean).map((root) => join(root!, place)))].find((path) => path && existsSync(path));
  if (!found) throw new Error("No Chrome, Edge or Brave was found on this PC.");
  return found;
}

/** What is known about a button or field before it is used. */
export type Target = { name: string; role: string; kind: string; searches: boolean };

export class Browser {
  #folder: string;
  #flags: string[];
  #link: Link | null = null;
  #page: Page | null = null;
  constructor(folder: string, flags: string[] = []) { this.#folder = folder; this.#flags = flags; }

  get url() { return this.#page && !this.#page.isClosed() ? this.#page.url() : ""; }

  async #connect(): Promise<Link> {
    if (this.#link?.isConnected()) return this.#link;
    const { chromium } = await import("playwright-core");
    const note = join(this.#folder, "DevToolsActivePort");
    // The browser may still be open from before NOKTO was restarted.
    const attach = async () => {
      const port = Number((await readFile(note, "utf8")).split("\n")[0]);
      // Its own settings stay, above all where downloads go.
      return chromium.connectOverCDP(`http://127.0.0.1:${port}`, { noDefaults: true, timeout: 5000 });
    };
    this.#link = await attach().catch(() => null);
    if (!this.#link) {
      await mkdir(this.#folder, { recursive: true });
      await rm(note, { force: true });
      spawn(findBrowser(), [`--user-data-dir=${this.#folder}`, "--remote-debugging-port=0", "--no-first-run", "--no-default-browser-check", ...this.#flags, "about:blank"], { detached: true, stdio: "ignore" }).on("error", () => undefined).unref();
      for (const until = Date.now() + 20000; !this.#link && Date.now() < until;) { await pause(250); this.#link = await attach().catch(() => null); }
    }
    if (!this.#link) throw new Error("The browser did not start.");
    const context = this.#link.contexts()[0];
    // A click may open a new tab; that is where the work goes on.
    context.on("page", (page) => { this.#page = page; });
    this.#page = context.pages().at(-1) ?? null;
    return this.#link;
  }
  async #current(): Promise<Page> {
    const link = await this.#connect();
    if (!this.#page || this.#page.isClosed()) this.#page = link.contexts()[0].pages().at(-1) ?? await link.contexts()[0].newPage();
    return this.#page;
  }
  async #settle(page: Page) {
    await pause(400);
    await page.waitForLoadState("domcontentloaded", { timeout: 10000 }).catch(() => undefined);
    await page.waitForLoadState("networkidle", { timeout: 2500 }).catch(() => undefined);
  }

  /** The page as text. Everything that can be used has a [ref=...]. */
  async look(): Promise<{ title: string; url: string; content: string }> {
    const page = await this.#current();
    const content = await page.ariaSnapshot({ mode: "ai", timeout: 10000 });
    return { title: await page.title(), url: page.url(), content: content.length > MAX_PAGE ? `${content.slice(0, MAX_PAGE)}\n[The rest of the page is left out.]` : content };
  }
  async open(url: string) {
    const page = await this.#current();
    await page.bringToFront();
    await page.goto(url, { waitUntil: "domcontentloaded", timeout: 30000 });
    await this.#settle(page);
  }
  async back() { const page = await this.#current(); await page.goBack({ waitUntil: "domcontentloaded", timeout: 15000 }); await this.#settle(page); }

  async #find(ref: string): Promise<Locator> {
    if (!/^[a-z\d]{1,12}$/i.test(ref)) throw new Error("That is not a ref from the page.");
    const found = (await this.#current()).locator(`aria-ref=${ref}`);
    if (!await found.count().catch(() => 0)) throw new Error("That element is no longer on the page. Look at the page again.");
    return found;
  }
  async about(ref: string): Promise<Target> {
    return (await this.#find(ref)).evaluate((node) => {
      const element = node as HTMLInputElement;
      const own = element.closest<HTMLElement>("button, a, [role=button], [role=link], [role=menuitem], input, textarea, select") ?? element;
      const labelled = (own.getAttribute("aria-labelledby") ?? "").split(/\s+/).map((id) => (id && document.getElementById(id)?.textContent) || "").join(" ");
      const name = [own.getAttribute("aria-label"), labelled, (own as HTMLInputElement).labels?.[0]?.textContent, own.innerText, own.getAttribute("title"), own.getAttribute("placeholder"), own.getAttribute("type") === "submit" ? (own as HTMLInputElement).value || "Submit" : ""].map((text) => (text ?? "").replace(/\s+/g, " ").trim()).find(Boolean) ?? "";
      const all = [name, own.getAttribute("name"), own.getAttribute("placeholder"), own.getAttribute("type"), own.getAttribute("role"), own.closest("[role=search], form[action*=search]") ? "search" : ""].join(" ");
      return { name: name.slice(0, 120), role: own.getAttribute("role") ?? own.tagName.toLowerCase(), kind: `${own.nodeName === "BUTTON" && !(own as HTMLInputElement).form ? "" : element.type ?? ""} ${element.autocomplete ?? ""}`.toLowerCase(), searches: /search|\bfind\b|\bcari\b/i.test(all) };
    });
  }
  async click(ref: string) { const target = await this.#find(ref); const page = await this.#current(); await target.click({ timeout: 8000 }); await this.#settle(page); }
  async type(ref: string, text: string, enter: boolean) {
    const target = await this.#find(ref), page = await this.#current();
    if (await target.evaluate((node) => node.nodeName === "SELECT")) await target.selectOption({ label: text }, { timeout: 8000 });
    else await target.fill(text, { timeout: 8000 });
    if (enter) await target.press("Enter");
    await this.#settle(page);
  }
  async key(name: string) { const page = await this.#current(); await page.keyboard.press(name); await this.#settle(page); }
}
