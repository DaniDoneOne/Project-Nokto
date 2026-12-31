/** A conversation between NOKTO and a second AI: who is asked in, and who says what. */
export type Who = "nokto" | "rival";
export type Line = { who: Who; text: string };

const NAMES = "vektra|sentinel";
const plain = (prompt: string) => prompt.toLowerCase().replace(/[^a-z\s]/g, " ").replace(/^\s*(?:(?:hey|ok|okay)\s+)?nokto\b/, " ").replace(/\b(?:please|can you|could you|now)\b/g, " ").replace(/\s+/g, " ").trim();
const title = (name: string) => name[0].toUpperCase() + name.slice(1);

/** "Bring Vektra here" gives "Vektra". */
export function invited(prompt: string): string {
  const text = plain(prompt);
  const name = text.match(new RegExp(`^(?:bring|call|summon|get|wake|invite|activate|add|fetch|introduce|let me (?:talk|speak) to|i want to (?:talk|speak) to)(?: up| in| over| for| back)? (${NAMES})(?: (?:here|in|over|up|back|to (?:us|me)|(?:in|into|to) (?:the )?(?:room|chat|conversation)|too|next to (?:you|nokto)))*$`))?.[1]
    ?? text.match(new RegExp(`^(?:hi|hello|hey) (${NAMES})$`))?.[1] ?? text.match(new RegExp(`^(${NAMES}) (?:come|join|appear|show up|get)(?: \\w+){0,3}$`))?.[1];
  return name ? title(name) : "";
}
export const dismissed = (prompt: string) => new RegExp(`^(?:dismiss|remove|send|kick|get rid of|bye|goodbye|good bye|shut down|close|turn off) (?:${NAMES})(?: (?:away|out|off|home))*$|^(?:${NAMES}) (?:leave|go away|get out|go home|go|out|bye|goodbye|that is all|thats all)$`).test(plain(prompt));

/**
 * Whom the one who speaks looks at. The first one answers the user. After that they talk to each other, until one of them
 * speaks about the other ("He means hello") or a longer talk ends with a question for the user.
 */
export const looksAt = (text: string, at: number, last: boolean): "user" | "other" => (at === 0 || (/^\W*he\b/i.test(text) && !/\byou\b/i.test(text)) || (last && at >= 4 && /\?\W*$/.test(text)) ? "user" : "other");

/** Splits the script that the model writes. While it is still writing, a name that has only begun is held back. */
export function duoLines(script: string, rival: string, done: boolean): Line[] {
  const text = done ? script : script.replace(/\n[\s*]*[A-Za-z]{0,15}[\s*]*$/, "");
  const lines: Line[] = [];
  for (const part of text.split(new RegExp(`(?:^|\\n)[\\s*]*(?=(?:nokto|${rival})[\\s*]*:)`, "i"))) {
    const match = part.match(/^([A-Za-z]+)[\s*]*:[\s*]*([\s\S]*)$/);
    const said = (match && /^nokto$/i.test(match[1]) ? match[2] : match && match[1].toLowerCase() === rival.toLowerCase() ? match[2] : part).trim();
    if (!said) continue;
    const who: Who = match && match[1].toLowerCase() === rival.toLowerCase() ? "rival" : "nokto";
    // Two turns in a row by the same one are one turn.
    if (lines.at(-1)?.who === who) lines[lines.length - 1].text += ` ${said}`; else lines.push({ who, text: said });
  }
  return lines;
}
