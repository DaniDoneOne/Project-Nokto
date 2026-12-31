/** Word documents: written from simple Markdown, and read back as plain text. A .docx is a zip file with XML inside. */
import { crc32, deflateRawSync, inflateRawSync } from "node:zlib";

const escape = (text: string) => text.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

function zip(files: Array<[name: string, data: string | Buffer]>): Buffer {
  const bodies: Buffer[] = [], index: Buffer[] = [];
  let offset = 0;
  for (const [name, data] of files) {
    const plain = Buffer.from(data as string), packed = deflateRawSync(plain), title = Buffer.from(name);
    // The same fields stand in front of each file and again in the index at the end.
    const facts = Buffer.alloc(26);
    facts.writeUInt16LE(20, 0);
    facts.writeUInt16LE(8, 4);
    facts.writeUInt16LE(0x21, 8);
    facts.writeUInt32LE(crc32(plain), 10);
    facts.writeUInt32LE(packed.length, 14);
    facts.writeUInt32LE(plain.length, 18);
    facts.writeUInt16LE(title.length, 22);
    const place = Buffer.alloc(14);
    place.writeUInt32LE(offset, 10);
    bodies.push(Buffer.from("PK\x03\x04", "latin1"), facts, title, packed);
    index.push(Buffer.from("PK\x01\x02\x14\x00", "latin1"), facts, place, title);
    offset += 30 + title.length + packed.length;
  }
  const list = Buffer.concat(index);
  const end = Buffer.alloc(22);
  end.write("PK\x05\x06", "latin1");
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(list.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...bodies, list, end]);
}

/** One file out of a zip, or null. */
function unzip(data: Buffer, wanted: string): Buffer | null {
  const end = data.lastIndexOf("PK\x05\x06", undefined, "latin1");
  if (end < 0) return null;
  let at = data.readUInt32LE(end + 16);
  for (let left = data.readUInt16LE(end + 10); left > 0; left -= 1) {
    const title = data.readUInt16LE(at + 28);
    if (data.toString("utf8", at + 46, at + 46 + title) === wanted) {
      const size = data.readUInt32LE(at + 20), from = data.readUInt32LE(at + 42);
      const start = from + 30 + data.readUInt16LE(from + 26) + data.readUInt16LE(from + 28);
      const packed = data.subarray(start, start + size);
      return data.readUInt16LE(at + 10) ? inflateRawSync(packed, { maxOutputLength: 40_000_000 }) : packed;
    }
    at += 46 + title + data.readUInt16LE(at + 30) + data.readUInt16LE(at + 32);
  }
  return null;
}

const run = (text: string, look = "") => (text ? `<w:r>${look ? `<w:rPr>${look}</w:rPr>` : ""}<w:t xml:space="preserve">${escape(text)}</w:t></w:r>` : "");
/** Word wants these in a fixed order. */
const code = (look = "") => `<w:rFonts w:ascii="Consolas" w:hAnsi="Consolas" w:cs="Consolas"/>${look}<w:sz w:val="20"/>`;
/** **bold**, *italic*, `code` and [links](https://...). */
function runs(text: string, look = ""): string {
  let out = "", from = 0;
  for (const match of text.matchAll(/\*\*(.+?)\*\*|(?<![\w*])\*([^\s*](?:[^*]*[^\s*])?)\*(?![\w*])|`([^`]+)`|\[([^\]]+)\]\((https?:[^)\s]+)\)/g)) {
    const [all, bold, italic, literal, label, url] = match;
    out += run(text.slice(from, match.index), look);
    out += bold ? run(bold, `<w:b/>${look}`) : italic ? run(italic, `<w:i/>${look}`) : literal ? run(literal, code(look)) : run(label === url ? url : `${label} (${url})`, look);
    from = match.index + all.length;
  }
  return out + run(text.slice(from), look);
}
const paragraph = (text: string, style = "", extra = "") => `<w:p><w:pPr>${style ? `<w:pStyle w:val="${style}"/>` : ""}${extra}</w:pPr>${runs(text)}</w:p>`;

function table(rows: string[][]): string {
  const columns = Math.max(...rows.map((row) => row.length)), width = Math.floor(9360 / columns);
  const edge = ["top", "left", "bottom", "right", "insideH", "insideV"].map((side) => `<w:${side} w:val="single" w:sz="4" w:space="0" w:color="BFC7CE"/>`).join("");
  return `<w:tbl><w:tblPr><w:tblW w:w="9360" w:type="dxa"/><w:tblBorders>${edge}</w:tblBorders><w:tblCellMar><w:left w:w="100" w:type="dxa"/><w:right w:w="100" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid>${`<w:gridCol w:w="${width}"/>`.repeat(columns)}</w:tblGrid>${rows.map((row, line) => (
    `<w:tr>${line ? "" : "<w:trPr><w:tblHeader/></w:trPr>"}${Array.from({ length: columns }, (_, at) => `<w:tc><w:tcPr><w:tcW w:w="${width}" w:type="dxa"/>${line ? "" : '<w:shd w:val="clear" w:color="auto" w:fill="E8EEF2"/>'}</w:tcPr><w:p><w:pPr><w:spacing w:before="60" w:after="60"/></w:pPr>${runs(row[at] ?? "", line ? "" : "<w:b/>")}</w:p></w:tc>`).join("")}</w:tr>`)).join("")}</w:tbl><w:p/>`;
}

const cells = (line: string) => line.trim().replace(/^\||\|$/g, "").split("|").map((cell) => cell.trim());
const NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const style = (id: string, name: string, size: number, before: number, after: number, look = "", level = -1) => `<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="${name}"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:spacing w:before="${before}" w:after="${after}"/>${level < 0 ? "" : `<w:outlineLvl w:val="${level}"/>`}</w:pPr><w:rPr>${look}<w:sz w:val="${size}"/></w:rPr></w:style>`;
const STYLES = `${HEAD}<w:styles ${NS}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:eastAsia="Calibri" w:cs="Calibri"/><w:sz w:val="22"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="140" w:line="276" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>`
  + style("Title", "Title", 52, 0, 240, "<w:b/>") + style("Heading1", "heading 1", 34, 360, 120, '<w:b/><w:color w:val="1F4E6B"/>', 0) + style("Heading2", "heading 2", 28, 280, 100, '<w:b/><w:color w:val="1F4E6B"/>', 1) + style("Heading3", "heading 3", 24, 220, 80, "<w:b/>", 2) + "</w:styles>";
const list = (id: number, format: string, text: string) => `<w:abstractNum w:abstractNumId="${id}"><w:multiLevelType w:val="hybridMultilevel"/>${[0, 1, 2].map((level) => `<w:lvl w:ilvl="${level}"><w:start w:val="1"/><w:numFmt w:val="${format}"/><w:lvlText w:val="${text.replace("%", `%${level + 1}`)}"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="${(level + 1) * 500}" w:hanging="360"/></w:pPr></w:lvl>`).join("")}</w:abstractNum>`;

/** Width and height of a JPEG. */
function sizeOf(jpeg: Buffer): [number, number] {
  for (let at = 2; at + 9 < jpeg.length && jpeg[at] === 0xff;) {
    if (jpeg[at + 1] >= 0xc0 && jpeg[at + 1] <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(jpeg[at + 1])) return [jpeg.readUInt16BE(at + 7), jpeg.readUInt16BE(at + 5)];
    at += 2 + jpeg.readUInt16BE(at + 2);
  }
  return [16, 9];
}
/** A picture as wide as the text. Word measures in 914400ths of an inch. */
function picture(number: number, jpeg: Buffer, caption: string): string {
  const [width, height] = sizeOf(jpeg), cx = 5_760_000, cy = Math.round((cx * height) / width), name = escape(caption || `Picture ${number}`);
  return `<w:p><w:pPr><w:spacing w:before="80" w:after="200"/></w:pPr><w:r><w:drawing><wp:inline xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${number}" name="${name}" descr="${name}"/><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="${number}" name="${name}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" r:embed="rIdP${number}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>`;
}

/** Headings, paragraphs, lists, tables, quotes and code blocks. `![caption](picture:1)` is the first of the JPEGs. Anything else stays as it was written. */
export function makeDocx(markdown: string, pictures: Buffer[] = []): Buffer {
  const lines = markdown.replace(/\r/g, "").split("\n");
  const body: string[] = [];
  /** Every numbered list starts again at 1, which takes a number of its own. */
  let lists = 1, counting = false;
  const used = new Set<number>();
  for (let at = 0; at < lines.length; at += 1) {
    const line = lines[at];
    const heading = line.match(/^(#{1,6})\s+(.*?)\s*#*$/), item = line.match(/^(\s*)(?:([-*+•])|(\d+)[.)])\s+(.*)$/);
    if (item) {
      if (!item[2] && !counting) { lists += 1; counting = true; }
      const level = Math.min(2, Math.floor(item[1].replace(/\t/g, "  ").length / 2));
      body.push(paragraph(item[4], "", `<w:numPr><w:ilvl w:val="${level}"/><w:numId w:val="${item[2] ? 1 : lists}"/></w:numPr><w:spacing w:after="60"/>`));
      continue;
    }
    if (!line.trim()) continue;
    const shot = line.match(/^\s*!\[([^\]]*)\]\(picture:(\d+)\)\s*$/), jpeg = shot && pictures[Number(shot[2]) - 1];
    // A picture between two steps does not start the numbering again.
    if (jpeg) { used.add(Number(shot[2])); body.push(picture(Number(shot[2]), jpeg, shot[1])); continue; }
    counting = false;
    if (/^\s*```/.test(line)) {
      const block: string[] = [];
      for (at += 1; at < lines.length && !/^\s*```/.test(lines[at]); at += 1) block.push(lines[at]);
      body.push(...block.map((text) => `<w:p><w:pPr><w:shd w:val="clear" w:color="auto" w:fill="F2F4F6"/><w:spacing w:after="0"/></w:pPr>${run(text, code())}</w:p>`), "<w:p/>");
    } else if (line.includes("|") && /^\s*\|?\s*:?-{2,}/.test(lines[at + 1] ?? "") && lines[at + 1].includes("|")) {
      const rows = [cells(line)];
      for (at += 2; at < lines.length && lines[at].includes("|"); at += 1) rows.push(cells(lines[at]));
      at -= 1;
      body.push(table(rows));
    } else if (heading) body.push(paragraph(heading[2], heading[1].length === 1 && !body.length ? "Title" : `Heading${Math.min(3, heading[1].length)}`));
    else if (/^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/.test(line)) body.push('<w:p><w:pPr><w:pBdr><w:bottom w:val="single" w:sz="6" w:space="1" w:color="BFC7CE"/></w:pBdr></w:pPr></w:p>');
    else if (/^\s*>/.test(line)) body.push(paragraph(line.replace(/^\s*>\s?/, ""), "", '<w:ind w:left="500"/>'));
    else body.push(paragraph(line.trim()));
  }
  return zip([
    ["[Content_Types].xml", `${HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="jpeg" ContentType="image/jpeg"/>${[["document", "document.main"], ["styles", "styles"], ["numbering", "numbering"]].map(([part, type]) => `<Override PartName="/word/${part}.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.${type}+xml"/>`).join("")}</Types>`],
    ["_rels/.rels", `${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`],
    ["word/_rels/document.xml.rels", `${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${["styles", "numbering"].map((part, index) => `<Relationship Id="rId${index + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/${part}" Target="${part}.xml"/>`).join("")}${[...used].map((number) => `<Relationship Id="rIdP${number}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/${number}.jpeg"/>`).join("")}</Relationships>`],
    ...[...used].map((number): [string, Buffer] => [`word/media/${number}.jpeg`, pictures[number - 1]]),
    ["word/styles.xml", STYLES],
    ["word/numbering.xml", `${HEAD}<w:numbering ${NS}>${list(0, "bullet", "•")}${list(1, "decimal", "%.")}<w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num>${Array.from({ length: lists - 1 }, (_, index) => `<w:num w:numId="${index + 2}"><w:abstractNumId w:val="1"/><w:lvlOverride w:ilvl="0"><w:startOverride w:val="1"/></w:lvlOverride></w:num>`).join("")}</w:numbering>`],
    ["word/document.xml", `${HEAD}<w:document ${NS}><w:body>${body.join("")}<w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="720" w:footer="720" w:gutter="0"/></w:sectPr></w:body></w:document>`],
  ]);
}

const plain = (xml: string) => xml.replace(/<[^>]+>/g, "")
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code))).replace(/&amp;/g, "&").trim();
/** The words of a Word document, a line for each paragraph. */
export function readDocx(data: Buffer): string {
  const xml = unzip(data, "word/document.xml")?.toString("utf8");
  if (!xml) throw new Error("This is not a Word document.");
  return plain(xml.replace(/<w:tab\/>/g, "\t").replace(/<w:br\/>|<\/w:p>/g, "\n"));
}
/** The words on each slide of a presentation. */
export function readPptx(data: Buffer): string {
  const slides: string[] = [];
  for (let number = 1; number <= 300; number += 1) {
    const xml = unzip(data, `ppt/slides/slide${number}.xml`)?.toString("utf8");
    if (!xml) break;
    slides.push(`Slide ${number}:\n${plain(xml.replace(/<\/a:p>/g, "\n"))}`);
  }
  if (!slides.length) throw new Error("This is not a presentation.");
  return slides.join("\n\n");
}
/** The cells of each sheet of a workbook, a line for each row. */
export function readXlsx(data: Buffer): string {
  const shared = (unzip(data, "xl/sharedStrings.xml")?.toString("utf8").match(/<si>[\s\S]*?<\/si>/g) ?? []).map(plain), sheets: string[] = [];
  for (let number = 1; number <= 40; number += 1) {
    const xml = unzip(data, `xl/worksheets/sheet${number}.xml`)?.toString("utf8");
    if (!xml) break;
    const rows = (xml.match(/<row[\s\S]*?<\/row>/g) ?? []).map((row) => [...row.matchAll(/<c([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)].map(([, about, inner = ""]) => { const value = plain(inner.match(/<v>([\s\S]*?)<\/v>/)?.[1] ?? inner.match(/<is>([\s\S]*?)<\/is>/)?.[1] ?? ""); return /t="s"/.test(about) ? shared[Number(value)] ?? "" : value; }).join("\t"));
    sheets.push(`Sheet ${number}:\n${rows.join("\n")}`);
  }
  if (!sheets.length) throw new Error("This is not a workbook.");
  return sheets.join("\n\n");
}

