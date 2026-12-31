/** Free web sources: Wikipedia, DuckDuckGo and Wikimedia Commons. None of them needs a key. */

export type SearchResult = { title: string; url: string; snippet: string };
export type WikiPage = { title: string; url: string; text: string; image: string };
export type ImageData = { url: string; caption: string; credit: string };

const USER_AGENT = "Project-Nokto/1.0 (desktop research agent; https://github.com/DaniDoneOne/Project-Nokto)";
const TIMEOUT_MS = 8000;

const get = async (url: string) => {
  const response = await fetch(url, { headers: { "User-Agent": USER_AGENT }, signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!response.ok) throw new Error(`HTTP ${response.status} from ${new URL(url).host}`);
  return response;
};
const getJson = async (url: string): Promise<any> => (await get(url)).json();

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
const codePoint = (code: number) => (code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : "");
export const plainText = (value: unknown) => String(value ?? "")
  .replace(/<[^>]+>/g, "")
  .replace(/&(?:#x([0-9a-f]+)|#(\d+)|(\w+));/gi, (whole, hex, dec, name) =>
    hex ? codePoint(parseInt(hex, 16)) : dec ? codePoint(Number(dec)) : ENTITIES[name.toLowerCase()] ?? whole)
  .replace(/\s+/g, " ")
  .trim();

const wikiUrl = (title: string) => `https://en.wikipedia.org/wiki/${encodeURIComponent(title.replace(/ /g, "_"))}`;

export async function searchWikipedia(query: string, limit = 5): Promise<SearchResult[]> {
  const data = await getJson(`https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(query)}&format=json&utf8=1&srlimit=${limit}`);
  return (data.query?.search ?? []).map((item: any) => ({ title: String(item.title), url: wikiUrl(String(item.title)), snippet: plainText(item.snippet) }));
}

export function parseDuckDuckGo(page: string, limit = 5): SearchResult[] {
  const snippets = [...page.matchAll(/class="[^"]*result__snippet[^"]*"[^>]*>([\s\S]*?)<\/(?:a|div|span)>/g)].map((match) => plainText(match[1]));
  return [...page.matchAll(/<a\b([^>]*\bresult__a\b[^>]*)>([\s\S]*?)<\/a>/g)].slice(0, limit).flatMap((match, index) => {
    const href = match[1].match(/href="([^"]*)"/)?.[1];
    if (!href) return [];
    const url = new URL(plainText(href), "https://html.duckduckgo.com");
    // Result links go through a redirect that carries the real address in "uddg".
    return [{ title: plainText(match[2]), url: url.searchParams.get("uddg") ?? url.href, snippet: snippets[index] ?? "" }];
  });
}

export async function searchDuckDuckGo(query: string, limit = 5) {
  return parseDuckDuckGo(await (await get(`https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`)).text(), limit);
}

export async function searchWeb(query: string): Promise<SearchResult[]> {
  const results = await searchWikipedia(query);
  return results.length ? results : searchDuckDuckGo(query);
}

/** Plain article text plus the lead image for one Wikipedia page. */
export async function wikiExtract(title: string): Promise<WikiPage | null> {
  const data = await getJson("https://en.wikipedia.org/w/api.php?action=query&prop=extracts%7Cpageimages%7Cinfo&inprop=url"
    + `&explaintext=1&exsectionformat=plain&exchars=3200&piprop=original&redirects=1&titles=${encodeURIComponent(title)}&format=json&formatversion=2`);
  const page = data.query?.pages?.[0];
  if (!page || page.missing) return null;
  return {
    title: String(page.title ?? title),
    text: String(page.extract ?? "").replace(/\n{2,}/g, "\n").trim(),
    url: String(page.fullurl ?? wikiUrl(title)),
    image: String(page.original?.source ?? ""),
  };
}

/** Openly licensed photos from Wikimedia Commons, with credit lines. */
export async function commonsImages(query: string, limit = 4): Promise<ImageData[]> {
  const data = await getJson("https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrnamespace=6"
    + `&gsrlimit=${limit * 3}&gsrsearch=${encodeURIComponent(`${query} filetype:bitmap`)}`
    + "&prop=imageinfo&iiprop=url%7Cmime%7Cextmetadata&iiurlwidth=900&format=json&formatversion=2");
  const pages: any[] = data.query?.pages ?? [];
  return pages
    .sort((a, b) => (a.index ?? 99) - (b.index ?? 99))
    .flatMap((page) => {
      const info = page.imageinfo?.[0];
      if (!info?.thumburl || !["image/jpeg", "image/png"].includes(info.mime)) return [];
      const artist = plainText(info.extmetadata?.Artist?.value).slice(0, 40);
      const licence = plainText(info.extmetadata?.LicenseShortName?.value).slice(0, 20);
      return [{
        url: String(info.thumburl),
        caption: String(page.title ?? "").replace(/^File:|\.[A-Za-z]{3,4}$/g, "").replace(/_/g, " ").slice(0, 90),
        credit: [artist, licence, "Wikimedia Commons"].filter(Boolean).join(" / "),
      }];
    })
    .slice(0, limit);
}

export type Study = { title: string; url: string; text: string };
/** What textbooks, an encyclopedia and research papers say about a subject. Whatever is slow is left out. */
export async function studySources(topic: string, budgetMs = 3500): Promise<Study[]> {
  const soon = <T,>(work: Promise<T[]>) => Promise.race([work.catch((error) => { console.warn("A source for the lesson failed -", error); return [] as T[]; }), new Promise<T[]>((resolve) => setTimeout(resolve, budgetMs, []))]);
  const article = async () => { const [first] = await searchWikipedia(topic, 1); const page = first && await wikiExtract(first.title); return page ? [{ title: `Wikipedia: ${page.title}`, url: page.url, text: page.text.slice(0, 2200) }] : []; };
  const books = async () => (await searchDuckDuckGo(`${topic} (site:openstax.org OR site:libretexts.org OR site:khanacademy.org OR site:bbc.co.uk/bitesize)`, 4)).map(({ title, url, snippet }) => ({ title, url, text: snippet }));
  const papers = async () => ((await getJson(`https://api.openalex.org/works?search=${encodeURIComponent(topic)}&filter=is_oa:true,type:article|review|book-chapter&sort=relevance_score:desc&per-page=3&select=display_name,publication_year,doi,abstract_inverted_index`)).results ?? []).flatMap((work: any) => {
    // The abstract comes as a list of words with their positions.
    const words: string[] = [];
    for (const [word, places] of Object.entries(work.abstract_inverted_index ?? {})) for (const at of places as number[]) words[at] = word;
    return work.doi && words.length ? [{ title: `${work.display_name} (${work.publication_year})`.slice(0, 160), url: String(work.doi), text: words.join(" ").slice(0, 700) }] : [];
  });
  return (await Promise.all([soon(books()), soon(article()), soon<Study>(papers())])).flat().filter(({ url }) => url.startsWith("https://"));
}

const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"];
const MAX_PHOTO_BYTES = 3_000_000;

/** Photos of a thing for the AI to look at: the lead image of its Wikipedia article, then Commons. Never fails; finds none instead. */
export async function referencePhotos(subject: string, limit = 2): Promise<Array<{ mime: string; data: string; title: string }>> {
  const lead = getJson("https://en.wikipedia.org/w/api.php?action=query&generator=search&gsrlimit=1&prop=pageimages&piprop=thumbnail&pithumbsize=960"
    + `&gsrsearch=${encodeURIComponent(subject)}&format=json&formatversion=2`)
    .then((data) => (data.query?.pages ?? []).flatMap((page: any) => (page.thumbnail?.source ? [{ url: String(page.thumbnail.source), title: String(page.title) }] : [])));
  const others = commonsImages(subject, limit).then((images) => images.map((image) => ({ url: image.url, title: image.caption })));
  const found = (await Promise.all([lead, others].map((search) => search.catch(() => [])))).flat();
  const photos = await Promise.all(found.slice(0, limit + 1).map(async ({ url, title }) => {
    try {
      const response = await get(url);
      const mime = (response.headers.get("content-type") ?? "").split(";")[0];
      if (!PHOTO_TYPES.includes(mime) || Number(response.headers.get("content-length")) > MAX_PHOTO_BYTES) return [];
      const bytes = Buffer.from(await response.arrayBuffer());
      return bytes.length && bytes.length <= MAX_PHOTO_BYTES ? [{ mime, data: bytes.toString("base64"), title }] : [];
    } catch { return []; }
  }));
  return photos.flat().slice(0, limit);
}

/** What search engine and encyclopedia find, together. One of them may fail. */
export async function lookUp(query: string): Promise<SearchResult[]> {
  const found = await Promise.allSettled([searchDuckDuckGo(query, 6), searchWikipedia(query, 2)]);
  const results = found.flatMap((part) => (part.status === "fulfilled" ? part.value : []));
  if (!results.length && found.every(({ status }) => status === "rejected")) throw new Error("The search did not answer. Check the internet connection.");
  return results.filter(({ url }, index) => /^https?:/.test(url) && results.findIndex((other) => other.url === url) === index);
}

const MAX_PAGE_BYTES = 3_000_000;
/** The words of a page, without menus and scripts. */
export function articleText(page: string): string {
  const clean = page.replace(/<!--[\s\S]*?-->/g, "").replace(/<(script|style|noscript|svg|nav|header|footer|aside|form|template|iframe)\b[\s\S]*?<\/\1\s*>/gi, " ");
  const main = [...clean.matchAll(/<(article|main)\b[^>]*>([\s\S]*?)<\/\1\s*>/gi)].map((match) => match[2]).sort((a, b) => b.length - a.length)[0];
  const lines = (main && plainText(main).length > 400 ? main : clean.replace(/[\s\S]*?<body\b[^>]*>/i, "")).replace(/<(?:br|\/?(?:p|div|li|h[1-6]|tr|section|ul|ol|table|blockquote|pre|dd|dt))\b[^>]*>/gi, "\u0001").replace(/<\/t[dh]>/gi, " | ").split("\u0001").map(plainText);
  return lines.filter((line, index) => line && line !== lines[index - 1]).join("\n");
}

/** Reads a page of the public web. `refuse` is asked about every address on the way, because a page may lead to another one. */
export async function readPage(address: string, refuse: (url: URL) => boolean, max = 6000): Promise<string> {
  const wiki = address.match(/^https:\/\/en\.(?:m\.)?wikipedia\.org\/wiki\/([^#?]+)/)?.[1];
  if (wiki) { const page = await wikiExtract(decodeURIComponent(wiki).replace(/_/g, " ")); if (page?.text) return page.text.slice(0, max); }
  let url = new URL(address);
  for (let hop = 0; hop < 5; hop += 1) {
    if (!/^https?:$/.test(url.protocol) || refuse(url)) throw new Error("That address is off limits.");
    const response = await fetch(url, { headers: { "User-Agent": USER_AGENT, Accept: "text/html,text/plain" }, redirect: "manual", signal: AbortSignal.timeout(TIMEOUT_MS) });
    const next = response.status >= 300 && response.status < 400 && response.headers.get("location");
    if (next) { url = new URL(next, url); continue; }
    if (!response.ok) throw new Error(`The page answered with HTTP ${response.status}. Try another one.`);
    if (!/text\/(?:html|plain)|xhtml/.test(response.headers.get("content-type") ?? "") || Number(response.headers.get("content-length")) > MAX_PAGE_BYTES) throw new Error("That is not a page to read. Try another one.");
    const page = (await response.text()).slice(0, MAX_PAGE_BYTES), text = /<\w/.test(page) ? articleText(page) : page;
    if (text.length < 80) throw new Error("The page has no readable text. Try another one, or open it in the browser.");
    return text.length > max ? `${text.slice(0, max)}\n(The page goes on.)` : text;
  }
  throw new Error("The page leads from one address to the next. Try another one.");
}

const words = (description: string) => ({ type: "STRING", description });
/** Reading the web without a browser costs a tenth of looking at pages. */
export const LOOKUPS = [
  { name: "search_web", description: "Searches the web and returns titles, addresses and a sentence of each. Cheaper and faster than the browser.", parameters: { type: "OBJECT", properties: { query: words("A few exact words.") }, required: ["query"] } },
  { name: "read_page", description: "Returns the text of a page that search_web has found or that the user has named.", parameters: { type: "OBJECT", properties: { url: words("The full address, exactly as found.") }, required: ["url"] } },
];
