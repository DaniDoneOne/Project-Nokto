/**
 * NOKTO's natural voice: Kokoro-82M (Apache 2.0) on this PC's processor. Text becomes phonemes with espeak-ng, phonemes
 * become sound with ONNX Runtime. The model expects the phoneme alphabet it was trained on, which is not quite espeak's.
 */
import { readFileSync } from "node:fs";
import { phonemize } from "phonemizer";

export const SAMPLE_RATE = 24000;
const MAX_TOKENS = 508;
const STYLE = 256, STYLE_ROWS = 510;

const VOCAB: Record<string, number> = { ";": 1, ":": 2, ",": 3, ".": 4, "!": 5, "?": 6, "—": 9, "…": 10, '"': 11, "(": 12, ")": 13, "“": 14, "”": 15, " ": 16, "̃": 17, "ʣ": 18, "ʥ": 19, "ʦ": 20, "ʨ": 21, "ᵝ": 22, "ꭧ": 23, A: 24, I: 25, O: 31, Q: 33, S: 35, T: 36, W: 39, Y: 41, "ᵊ": 42, a: 43, b: 44, c: 45, d: 46, e: 47, f: 48, h: 50, i: 51, j: 52, k: 53, l: 54, m: 55, n: 56, o: 57, p: 58, q: 59, r: 60, s: 61, t: 62, u: 63, v: 64, w: 65, x: 66, y: 67, z: 68, "ɑ": 69, "ɐ": 70, "ɒ": 71, "æ": 72, "β": 75, "ɔ": 76, "ɕ": 77, "ç": 78, "ɖ": 80, "ð": 81, "ʤ": 82, "ə": 83, "ɚ": 85, "ɛ": 86, "ɜ": 87, "ɟ": 90, "ɡ": 92, "ɥ": 99, "ɨ": 101, "ɪ": 102, "ʝ": 103, "ɯ": 110, "ɰ": 111, "ŋ": 112, "ɳ": 113, "ɲ": 114, "ɴ": 115, "ø": 116, "ɸ": 118, "θ": 119, "œ": 120, "ɹ": 123, "ɾ": 125, "ɻ": 126, "ʁ": 128, "ɽ": 129, "ʂ": 130, "ʃ": 131, "ʈ": 132, "ʧ": 133, "ʊ": 135, "ʋ": 136, "ʌ": 138, "ɣ": 139, "ɤ": 140, "χ": 142, "ʎ": 143, "ʒ": 147, "ʔ": 148, "ˈ": 156, "ˌ": 157, "ː": 158, "ʰ": 162, "ʲ": 164, "↓": 169, "→": 171, "↗": 172, "↘": 173, "ᵻ": 177 };

const money = (sign: string, whole: string, cents = "", scale = "") => {
  const [one, many, small] = sign === "£" ? ["pound", "pounds", "pence"] : sign === "€" ? ["euro", "euros", "cents"] : ["dollar", "dollars", "cents"];
  if (scale) return `${whole}${cents && `.${cents}`}${scale} ${many}`;
  const rest = Number(cents.padEnd(2, "0"));
  return `${whole} ${whole === "1" ? one : many}${rest ? ` and ${rest} ${rest === 1 && small === "cents" ? "cent" : small}` : ""}`;
};
/** 1984 is "19 84", 1905 is "19 oh 5", 2024 is "20 24". 2000 to 2009 and round thousands stay numbers. */
const year = (digits: string, plural: string) => {
  const [left, right] = [digits.slice(0, 2), digits.slice(2)];
  if (Number(digits) < 1100 || Number(digits) > 2099 || digits.startsWith("200") || digits.endsWith("000")) return digits + plural;
  return right === "00" ? `${left} hundred${plural}` : `${left} ${right[0] === "0" ? `oh ${right[1]}` : right}${plural}`;
};

/** Writes out what a person would say, and drops what nobody says. */
export function speakable(text: string): string {
  return text
    .replace(/https?:\/\/(?:www\.)?([^\s/]+)\S*/g, "$1")
    .replace(/[*_`#~|<>\\]+/g, " ").replace(/\p{Extended_Pictographic}\uFE0F?/gu, "")
    .replace(/[‘’]/g, "'").replace(/[“”«»]/g, '"').replace(/\s[–-]\s/g, " — ")
    .replace(/\bDr\.(?= [A-Z])/g, "Doctor").replace(/\bMr\./g, "Mister").replace(/\bMs\./g, "Miss").replace(/\bMrs\./g, "Missus").replace(/\bSt\.(?= [A-Z])/g, "Saint")
    .replace(/\be\.g\./gi, "for example").replace(/\bi\.e\./gi, "that is").replace(/\betc\./gi, "etcetera").replace(/\bvs\.?(?=\s)/gi, "versus").replace(/\bapprox\./gi, "approximately")
    .replace(/(?<=\d),(?=\d{3}\b)/g, "")
    .replace(/([$£€])(\d+)(?:\.(\d{1,2})(?!\d))?( (?:hundred|thousand|million|billion|trillion))?/g, (_all, sign, whole, cents, scale) => money(sign, whole, cents, scale))
    .replace(/\b(\d{1,2}):(\d\d)\b(?!:)/g, (_all, hours, minutes) => `${hours} ${minutes === "00" ? "o'clock" : minutes[0] === "0" ? `oh ${minutes[1]}` : minutes}`)
    .replace(/o'clock (?=[AP]\.?M\b)/gi, "")
    .replace(/(?<=\d)\s?[–-]\s?(?=\d)/g, " to ")
    .replace(/(?<![\d.])(\d{4})(s?)\b(?!\.\d)/g, (_all, digits, plural) => year(digits, plural))
    .replace(/(\d)\s?°\s?C\b/g, "$1 degrees Celsius").replace(/(\d)\s?°\s?F\b/g, "$1 degrees Fahrenheit").replace(/(\d)\s?°/g, "$1 degrees")
    .replace(/(\d)\s?km\/h\b/g, "$1 kilometers per hour").replace(/(\d)\s?km\b/g, "$1 kilometers").replace(/(\d)\s?kg\b/g, "$1 kilograms").replace(/(\d)\s?cm\b/g, "$1 centimeters").replace(/(\d)\s?mm\b/g, "$1 millimeters")
    .replace(/\s?&\s?/g, " and ").replace(/(?<=\w)\s?\+\s?(?=\w)/g, " plus ").replace(/\s=\s/g, " equals ")
    .replace(/\s+/g, " ").trim();
}

/** From espeak's symbols to the ones in the training data, longest first. */
const COMMON: Array<[RegExp, string]> = [
  [/ʔˌ?n̩|ʔn/g, "tᵊn"], [/aɪ/g, "I"], [/aʊ/g, "W"], [/dʒ/g, "ʤ"], [/eɪ/g, "A"], [/tʃ/g, "ʧ"], [/ɔɪ/g, "Y"], [/əl(?=[\s.,!?;:]|$)/g, "ᵊl"], [/ʲ(?=[oə])/g, "j"], [/ʲ/g, ""],
  [/[rɹ]+/g, "ɹ"], [/x|ç/g, "k"], [/ɬ/g, "l"], [/̃|̩/g, ""],
];
const AMERICAN: Array<[RegExp, string]> = [[/oʊ/g, "O"], [/ɚɹ?/g, "əɹ"], [/ɜːɹ?/g, "ɜɹ"], [/ɪə/g, "iə"], [/ɐ/g, "ə"], [/ː/g, ""], [/o/g, "ɔ"], [/ɾ/g, "T"], [/e/g, "A"], [/ʔ/g, "t"]];
const BRITISH: Array<[RegExp, string]> = [[/əʊ|oʊ/g, "Q"], [/eə/g, "ɛː"], [/iə/g, "ɪə"], [/ɐ/g, "ə"], [/ɚ/g, "ə"], [/ɾ/g, "t"], [/e(?!ː)/g, "ɛ"], [/ʔ/g, "t"]];

export async function phonemes(text: string, british = false): Promise<string> {
  const pieces = speakable(text).split(/((?:\s*[;:,.!?…—"()]+\s*)+)/);
  let result = "";
  for (const [index, piece] of pieces.entries()) result += index % 2 ? piece.replace(/\s+/g, " ") : piece.trim() ? (await phonemize(piece, british ? "en" : "en-us")).join(" ") : "";
  for (const [from, to] of [...COMMON, ...(british ? BRITISH : AMERICAN)]) result = result.replace(from, to);
  return [...result.replace(/ z(?=[;:,.!?…—" ]|$)/g, "z")].filter((symbol) => symbol in VOCAB).join("").trim();
}

/** One voice out of the pack, a .npz: an uncompressed zip of plain number files. */
export function readVoice(pack: Buffer, name: string): Float32Array {
  const at = pack.indexOf(`${name}.npy`);
  if (at < 30) throw new Error(`There is no voice "${name}".`);
  const file = at + pack.readUInt16LE(at - 4) + pack.readUInt16LE(at - 2);
  const data = file + 10 + pack.readUInt16LE(file + 8);
  return new Float32Array(pack.buffer.slice(pack.byteOffset + data, pack.byteOffset + data + STYLE * STYLE_ROWS * 4));
}

/** Cuts the silence off both ends and leaves short edges, so that sentences follow each other at a natural pace. */
export function trim(audio: Float32Array, edge = SAMPLE_RATE * 0.04): Float32Array {
  let from = 0, to = audio.length;
  while (from < to && Math.abs(audio[from]) < 0.012) from += 1;
  while (to > from && Math.abs(audio[to - 1]) < 0.012) to -= 1;
  return audio.subarray(Math.max(0, from - edge), Math.min(audio.length, to + edge));
}

export class Speaker {
  #session: any;
  #ort: any;
  #pack: Buffer;
  #voices = new Map<string, Float32Array>();
  constructor(ort: any, session: any, pack: Buffer) { this.#ort = ort; this.#session = session; this.#pack = pack; }

  static async open(ort: any, model: string, pack: string, threads: number) {
    return new Speaker(ort, await ort.InferenceSession.create(model, { intraOpNumThreads: threads }), readFileSync(pack));
  }

  /** The sound of one sentence as 16-bit samples. Empty when there is nothing to say in it. */
  async say(text: string, name: string, speed: number): Promise<Int16Array> {
    const voice = this.#voices.get(name) ?? readVoice(this.#pack, name);
    this.#voices.set(name, voice);
    const tokens = [...await phonemes(text, name.startsWith("b"))].map((symbol) => VOCAB[symbol]).slice(0, MAX_TOKENS);
    if (!tokens.some((token) => token > 16)) return new Int16Array();
    const row = Math.min(tokens.length, STYLE_ROWS) - 1;
    const { audio } = await this.#session.run({
      tokens: new this.#ort.Tensor("int64", BigInt64Array.from([0, ...tokens, 0], BigInt), [1, tokens.length + 2]),
      style: new this.#ort.Tensor("float32", voice.slice(row * STYLE, (row + 1) * STYLE), [1, STYLE]),
      speed: new this.#ort.Tensor("float32", [speed], [1]),
    });
    return Int16Array.from(trim(audio.data as Float32Array), (sample) => Math.max(-1, Math.min(1, sample)) * 32767);
  }
}
