/**
 * What NOKTO can do on this PC. The AI asks for one of these actions; this file decides whether it is allowed, whether the
 * user has to agree first, and does it. There is no way to run a command, and nothing here overwrites or erases for good.
 */
import { existsSync } from "node:fs";
import { cp, mkdir, readdir, readFile, realpath, rename, stat, writeFile } from "node:fs/promises";
import { basename, dirname, extname, isAbsolute, join, parse, relative, resolve, sep } from "node:path";
import { makeDocx, readDocx } from "./docx.ts";

export type Program = { name: string; id: string };
/** What only the desktop can do. Tests replace it. */
export type Shell = {
  home: string;
  /** Desktop, Documents and so on, wherever Windows keeps them. */
  folders: Record<string, string>;
  open: (path: string) => Promise<void>; show: (path: string) => void; web: (url: string) => Promise<void>; trash: (path: string) => Promise<void>;
  programs: () => Promise<Program[]>; launch: (id: string) => Promise<void>;
};
export type Call = { name: string; args: Record<string, unknown> };
/** `ask` is the question for the user when the action needs a yes. `file` is something new that they will want to open. */
export type Step = { ask?: string; run: () => Promise<{ result: unknown; file?: string }> };

const text = (description: string) => ({ type: "STRING", description });
const tool = (name: string, description: string, properties: Record<string, object>, required = Object.keys(properties)) => ({ name, description, parameters: { type: "OBJECT", properties, required } });
const PATH = "Starts with Desktop, Documents, Downloads, Pictures, Music, Videos or Home, for example Downloads/Projects/notes.txt. A full Windows path works too.";
export const TOOLS = [
  tool("write_file", "Creates a file with the given text. If the name is taken, the new file gets a number. Makes missing folders.", {
    path: text(`${PATH} The ending decides the kind: .docx for a Word document, .txt, .md, .csv, .html, .json or another text format.`),
    content: text("The complete text of the file. For .docx and .md use Markdown: # title, ## headings, lists, tables, **bold**. For .txt use plain text without Markdown marks."),
    replace: { type: "BOOLEAN", description: "True only when the user wants an existing file changed. The old one goes to the Recycle Bin." },
  }, ["path", "content"]),
  tool("make_folder", "Creates a folder.", { path: text(PATH) }),
  tool("list_folder", "Lists what is in a folder.", { path: text(PATH) }),
  tool("find_items", "Finds files and folders by a part of their name, also in folders inside.", { name: text("A part of the name."), path: text(`Where to look. ${PATH}`) }),
  tool("read_file", "Reads a text file or a Word document.", { path: text(PATH) }),
  tool("move_item", "Moves or renames a file or folder.", { from: text(PATH), to: text("The new place, with the new name at the end.") }),
  tool("delete_item", "Puts a file or folder into the Recycle Bin.", { path: text(PATH) }),
  tool("open_item", "Opens a file, a folder, an installed program or a website.", { target: text("A path, the name of a program such as Spotify, or a web address.") }),
];

/** Opening these starts code. */
const RUNS = new Set(".exe .msi .msix .appx .bat .cmd .com .ps1 .psm1 .vbs .vbe .js .jse .mjs .wsf .wsh .hta .scr .pif .cpl .msc .lnk .url .website .reg .inf .jar .py .pyw .sh .ahk .appref-ms .application .gadget .chm .iso .img .vhd .vhdx .docm .xlsm .pptm .xll .library-ms .search-ms .settingcontent-ms".split(" "));
/** Kinds that are not text, so writing text into them would only make a broken file. */
const NOT_TEXT = new Set(".pdf .xlsx .xls .pptx .ppt .odt .rtf .png .jpg .jpeg .gif .webp .mp3 .mp4 .wav .zip .rar .7z".split(" "));
/** Search engines and the like get what is searched for anyway. Other sites count as known when the user named them. */
export const isKnown = ({ hostname }: URL, asked: string) => /(?:^|\.)(?:google\.[a-z.]{2,6}|bing\.com|duckduckgo\.com|youtube\.com|wikipedia\.org)$/i.test(hostname) || hostname.split(".").some((part) => part.length > 3 && asked.toLowerCase().includes(part));
/** Routers and other devices in the house, where an address alone can switch something. */
export const isAtHome = ({ hostname }: URL) => /^(?:localhost|127\.|10\.|192\.168\.|169\.254\.|172\.(?:1[6-9]|2\d|3[01])\.|\[)|\.(?:local|lan|internal)$/i.test(hostname);
const MAX_READ = 60_000, MAX_WRITE = 600_000, MAX_LIST = 200;

const inside = (root: string, path: string) => { const way = relative(root, path); return way === "" || (!isAbsolute(way) && way !== ".." && !way.startsWith(`..${sep}`)); };
const words = (value: unknown, name: string, max = 1000) => { if (typeof value !== "string" || !value.trim() || value.length > max) throw new Error(`The ${name} is missing or too long.`); return value.trim(); };

export class Hands {
  #shell: Shell;
  /** Files made since the start. Only these can be opened from the window without the AI. */
  #made = new Set<string>();
  constructor(shell: Shell) { this.#shell = shell; }

  /** Turns "Downloads/notes.txt" into a real place, and refuses everything outside the user's own folders. */
  async #place(value: unknown): Promise<string> {
    const wish = words(value, "path").replace(/^["']|["']$/g, "");
    // Merely looking at \\server\share would send the user's Windows sign-in to that server.
    if (/^[\\/]{2}/.test(wish)) throw new Error("Network folders are off limits.");
    const { home, folders } = this.#shell;
    let path: string;
    if (isAbsolute(wish)) path = resolve(wish);
    else {
      const [first, ...rest] = wish.split(/[\\/]+/);
      const known = Object.entries({ ...folders, home, "~": home }).find(([name]) => name.toLowerCase() === first.toLowerCase())?.[1];
      path = known ? resolve(known, ...rest) : resolve(folders.documents ?? home, first, ...rest);
    }
    if (/[<>"|?*\u0000-\u001f]/.test(path) || path.slice(parse(path).root.length).includes(":")) throw new Error("That name has characters that Windows does not allow.");
    // Windows drops a dot or space at the end, so "tool.bat." would become a program after the check for programs.
    if (path.split(sep).some((part) => /[. ]$/.test(part) || /^(?:con|prn|aux|nul|com\d|lpt\d)(?:\.|$)/i.test(part))) throw new Error("Windows does not allow that name.");
    // A link inside an allowed folder may lead out of it, so the check looks at where the path really ends.
    let known = path;
    while (!existsSync(known) && dirname(known) !== known) known = dirname(known);
    const real = join(await realpath(known), relative(known, path));
    if (/^[\\/]{2}/.test(real)) throw new Error("Network folders are off limits.");
    const roots = await Promise.all([home, ...Object.values(folders)].map((root) => realpath(root).catch(() => root)));
    const root = roots.find((item) => inside(item, real));
    const otherDrive = process.platform === "win32" && parse(real).root.toLowerCase() !== parse(process.env.SystemRoot ?? "C:\\").root.toLowerCase();
    if (!root && !otherDrive) throw new Error("NOKTO only works in the user's own folders and on other drives.");
    // Programs keep passwords and settings in these.
    if (relative(root ?? parse(real).root, real).split(sep).some((part) => part.startsWith(".") || part.toLowerCase() === "appdata")) throw new Error("Hidden folders and AppData are off limits.");
    return real;
  }
  /** The same path with a number when the name is taken. */
  #free(path: string) {
    const { dir, name, ext } = parse(path);
    let next = path;
    for (let number = 2; existsSync(next); number += 1) next = join(dir, `${name} (${number})${ext}`);
    return next;
  }
  /** How the user would say it: "Downloads, Projects". */
  #where(path: string) {
    for (const [name, root] of Object.entries(this.#shell.folders)) if (inside(root, path)) return [name[0].toUpperCase() + name.slice(1), ...relative(root, path).split(sep)].filter(Boolean).join(" › ");
    return path;
  }
  #isTop(path: string) { return parse(path).root === path || [this.#shell.home, ...Object.values(this.#shell.folders)].some((root) => resolve(root) === path); }

  /** Checks an action. Throws with a reason that the AI can pass on. `asked` is what the user said. */
  async prepare({ name, args }: Call, asked: string): Promise<Step> {
    const { open, web, trash, programs, launch } = this.#shell;
    switch (name) {
      case "write_file": {
        let path = await this.#place(args.path);
        const content = typeof args.content === "string" ? args.content : "";
        if (content.length > MAX_WRITE) throw new Error("That is too much text for one file.");
        if (extname(path).toLowerCase() === ".doc") path += "x";
        const kind = extname(path).toLowerCase();
        if (!kind) path += ".txt";
        if (NOT_TEXT.has(kind)) throw new Error(`NOKTO cannot make ${kind} files. It can make .docx, .txt, .md, .csv, .html and other text files.`);
        const old = existsSync(path), replace = args.replace === true && old;
        if (old && (await stat(path)).isDirectory()) throw new Error("There is a folder with that name.");
        return {
          ask: replace ? `Replace ${this.#where(path)}? The old one goes to the Recycle Bin.` : RUNS.has(kind) ? `Create ${this.#where(path)}? This kind of file can run as a program.` : undefined,
          run: async () => {
            await mkdir(dirname(path), { recursive: true });
            const data = kind === ".docx" ? makeDocx(content) : content;
            if (replace && existsSync(path)) await trash(path);
            const target = this.#free(path);
            await writeFile(target, data, { flag: "wx" });
            this.#made.add(target);
            return { result: `Created ${target}`, file: target };
          },
        };
      }
      case "make_folder": {
        const path = await this.#place(args.path);
        return { run: async () => {
          if (existsSync(path)) return { result: "It already exists." };
          await mkdir(path, { recursive: true });
          this.#made.add(path);
          return { result: `Created ${path}`, file: path };
        } };
      }
      case "list_folder": {
        const path = await this.#place(args.path);
        return { run: async () => {
          const items = (await readdir(path, { withFileTypes: true })).filter((item) => !item.name.startsWith(".") && item.name.toLowerCase() !== "desktop.ini");
          const listed = await Promise.all(items.slice(0, MAX_LIST).map(async (item) => {
            const facts = await stat(join(path, item.name)).catch(() => null);
            return { name: item.name, kind: item.isDirectory() ? "folder" : "file", ...(facts && !item.isDirectory() ? { bytes: facts.size } : {}), changed: facts?.mtime.toISOString().slice(0, 10) };
          }));
          return { result: { items: listed, total: items.length } };
        } };
      }
      case "find_items": {
        const path = await this.#place(args.path || "Home"), wanted = words(args.name, "name", 200).toLowerCase();
        return { run: async () => {
          const found: string[] = [];
          let folders = [path];
          // Six levels down and five seconds at most: a whole disk would take minutes.
          const until = Date.now() + 5000;
          for (let depth = 0; depth < 6 && folders.length && found.length < 40 && Date.now() < until; depth += 1) {
            const next: string[] = [];
            for (const folder of folders) {
              if (Date.now() > until) break;
              for (const item of await readdir(folder, { withFileTypes: true }).catch(() => [])) {
                if (item.name.startsWith(".") || /^(?:appdata|node_modules)$/i.test(item.name)) continue;
                if (item.name.toLowerCase().includes(wanted)) found.push(join(folder, item.name));
                if (item.isDirectory()) next.push(join(folder, item.name));
              }
            }
            folders = next;
          }
          return { result: found.length ? found.slice(0, 40) : "Nothing found." };
        } };
      }
      case "read_file": {
        const path = await this.#place(args.path);
        return { run: async () => {
          if ((await stat(path)).size > 20_000_000) throw new Error("That file is too big to read.");
          const data = await readFile(path);
          const kind = extname(path).toLowerCase();
          if (kind !== ".docx" && (NOT_TEXT.has(kind) || data.subarray(0, 4000).includes(0))) throw new Error("NOKTO can only read text files and Word documents.");
          const full = kind === ".docx" ? readDocx(data) : data.toString("utf8");
          return { result: full.length > MAX_READ ? `${full.slice(0, MAX_READ)}\n[The rest is left out.]` : full };
        } };
      }
      case "move_item": {
        const [from, wish] = [await this.#place(args.from), await this.#place(args.to)];
        if (!existsSync(from)) throw new Error("The file or folder to move was not found.");
        if (this.#isTop(from)) throw new Error("That folder belongs to Windows and has to stay.");
        // "Move it to Documents" names the folder only.
        const to = existsSync(wish) && (await stat(wish)).isDirectory() && wish !== from ? join(wish, basename(from)) : wish;
        if (inside(from, to)) throw new Error("A folder cannot be moved into itself.");
        const risky = RUNS.has(extname(to).toLowerCase()) && extname(to).toLowerCase() !== extname(from).toLowerCase();
        return { ask: dirname(from) === dirname(to) ? `Rename ${this.#where(from)} to ${basename(to)}?${risky ? " It could then run as a program." : ""}` : `Move ${this.#where(from)} to ${this.#where(dirname(to))}?`, run: async () => {
          if (existsSync(to)) throw new Error("There is already something with that name.");
          await mkdir(dirname(to), { recursive: true });
          await rename(from, to).catch(async (error: NodeJS.ErrnoException) => {
            if (error.code !== "EXDEV") throw error;
            await cp(from, to, { recursive: true, errorOnExist: true, force: false });
            await trash(from);
          });
          return { result: `Now at ${to}` };
        } };
      }
      case "delete_item": {
        const path = await this.#place(args.path);
        if (!existsSync(path)) throw new Error("It was not found.");
        if (this.#isTop(path)) throw new Error("That folder belongs to Windows and has to stay.");
        return { ask: `Delete ${this.#where(path)}? It goes to the Recycle Bin.`, run: async () => { await trash(path); return { result: "It is in the Recycle Bin." }; } };
      }
      case "open_item": {
        const target = words(args.target, "name");
        const said = asked.toLowerCase();
        if (/^[a-z][a-z\d+.-]+:\/\//i.test(target) || /^[\w-]+(?:\.[\w-]+)*\.(?:com|org|net|io|dev|ai|app|gg|tv|co|my|uk|edu|gov|me|info)(?:[/?#]\S*)?$/i.test(target)) {
          const url = URL.parse(/:\/\//.test(target) ? target : `https://${target}`);
          if (!url || !/^https?:$/.test(url.protocol) || url.username) throw new Error("NOKTO opens http and https addresses only.");
          // An address can carry data away, so one that the user did not name is shown first.
          const named = isKnown(url, asked) && !isAtHome(url);
          return { ask: named ? undefined : `Open ${url.href.slice(0, 300)} in your browser?`, run: async () => { await web(url.href); return { result: "Opened in the user's own browser." }; } };
        }
        const isPath = /[\\/]/.test(target) || isAbsolute(target) || Object.keys(this.#shell.folders).includes(target.toLowerCase());
        if (isPath) {
          const path = await this.#place(target);
          if (!existsSync(path)) throw new Error("It was not found.");
          return { ask: RUNS.has(extname(path).toLowerCase()) ? `Run ${this.#where(path)}? Only say yes if you trust it.` : undefined, run: async () => { await open(path); return { result: "Opened." }; } };
        }
        const wanted = target.toLowerCase().replace(/\.(?:exe|lnk)$/, "");
        const all = await programs();
        const rank = ({ name: title }: Program) => { const own = title.toLowerCase(); return own === wanted ? 0 : own.startsWith(wanted) ? 1 : own.includes(wanted) ? 2 : 9; };
        const program = all.filter((item) => rank(item) < 9).sort((a, b) => rank(a) - rank(b) || a.name.length - b.name.length)[0];
        if (!program) throw new Error(`No program called ${target} was found on this PC.`);
        const named = wanted.split(/\s+/).some((part) => part.length > 2 && said.includes(part));
        return { ask: named ? undefined : `Open the program ${program.name}?`, run: async () => { await launch(program.id); return { result: `Opened ${program.name}.` }; } };
      }
      default: throw new Error("NOKTO cannot do that.");
    }
  }

  /** Puts something that NOKTO made himself into Documents. With `path` it takes the place of an earlier version of his own. */
  async keep(name: string, data: Buffer, path = ""): Promise<string> {
    if (path && !this.#made.has(path)) throw new Error("That file is not NOKTO's own.");
    const { name: title, ext } = parse(name);
    const target = path || this.#free(await this.#place(`${title.replace(/[^\p{L}\p{N} _-]+/gu, " ").replace(/\s+/g, " ").trim().slice(0, 80) || "NOKTO"}${ext}`));
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, data);
    this.#made.add(target);
    return target;
  }

  /** The buttons under a new file. */
  async reveal(path: string, folder: boolean) {
    if (!this.#made.has(path) || !existsSync(path)) throw new Error("That file is no longer there.");
    if (folder || RUNS.has(extname(path).toLowerCase())) this.#shell.show(path); else await this.#shell.open(path);
  }
}
