const LONGEST = 240;
/** Where a long sentence can be split: after the last comma or space before `limit`. */
const breath = (text: string, from: number, limit: number) => {
  const part = text.slice(from, from + limit);
  const comma = Math.max(part.lastIndexOf(", "), part.lastIndexOf("; "), part.lastIndexOf(": "));
  return from + (comma > limit / 3 ? comma + 2 : part.lastIndexOf(" ") > 0 ? part.lastIndexOf(" ") + 1 : limit);
};

/**
 * Where the next piece that is ready to be spoken ends, or -1 while the sentence is still being written. The very first
 * piece may end at a comma, so that the voice starts sooner.
 */
export function nextCut(text: string, from: number, done: boolean): number {
  const ends = /(?:[.!?…]+["'”’)\]]*\s+|[。！？]|\n+)/g;
  ends.lastIndex = from;
  let end = -1;
  for (let match = ends.exec(text); match && end < 0; match = ends.exec(text)) {
    // "Dr. ", "1. " and "e.g. " are not sentences.
    if (text.slice(from, match.index + match[0].length).trim().length >= 12) end = match.index + match[0].length;
  }
  if (end < 0 && done && from < text.length) end = text.length;
  if (from === 0) {
    const comma = text.slice(24, 110).search(/[,;:—]\s/);
    if (comma >= 0 && (end < 0 || 24 + comma + 2 < end - 12)) return 24 + comma + 2;
  }
  return end - from > LONGEST || (end < 0 && text.length - from > LONGEST) ? breath(text, from, LONGEST) : end;
}

/** How long each character takes to say, roughly: digits are read out in full, and punctuation is a pause. */
const weight = (letter: string) => (/\d/.test(letter) ? 3.2 : /[.!?…:;—]/.test(letter) ? 4 : letter === "," ? 2.5 : /[A-Z]/.test(letter) ? 1.3 : /\s/.test(letter) ? 0.4 : /\p{L}/u.test(letter) ? 1 : 0.3);

/** The end of the word that is being said once `share` (0 to 1) of a spoken piece is over. */
export function wordAt(piece: string, share: number): number {
  if (share >= 1) return piece.length;
  const letters = [...piece.trimEnd()];
  // The pause after the last word belongs to nothing on screen.
  const target = share * letters.reduce((sum, letter) => sum + weight(letter), 0);
  let sum = 0, at = 0;
  for (const letter of letters) { sum += weight(letter); at += letter.length; if (sum >= target) break; }
  const rest = piece.slice(at).search(/\s/);
  return rest < 0 ? piece.length : at + rest;
}

/** The few words around the voice, and which of them have been said. Lines of a sentence are about equally long. */
export function subtitle(text: string, chars: number, limit = 64): { start: number; said: string; line: string } {
  let start = 0, line = "";
  for (const sentence of text.match(/[^.!?]+(?:[.!?]+(?!\s|$)[^.!?]*)*[.!?]*\s*/g) ?? [text]) {
    const share = sentence.length / Math.ceil(sentence.trim().length / limit || 1);
    let from = 0;
    while (from < sentence.length) {
      let to = from;
      for (const word of sentence.slice(from).split(/(?<=\s)/)) { if (to > from && to - from + word.length / 2 > share) break; to += word.length; }
      line = sentence.slice(from, to);
      // Between two sentences the last words stay, rather than an empty bubble.
      if (chars <= start + line.length) return { start, said: line.slice(0, Math.max(0, chars - start)), line: line.trimEnd() };
      start += line.length;
      from = to;
    }
  }
  return { start: start - line.length, said: line, line: line.trimEnd() };
}
