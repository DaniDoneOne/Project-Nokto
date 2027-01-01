/** Names of keys as Windows key codes. */
export const CODES: Record<string, number> = {
  ctrl: 17, control: 17, shift: 16, alt: 18, win: 91, windows: 91, enter: 13, return: 13, tab: 9, esc: 27, escape: 27, space: 32, backspace: 8, delete: 46, del: 46, insert: 45, home: 36, end: 35, pageup: 33, pagedown: 34,
  left: 37, up: 38, right: 39, down: 40, printscreen: 44, volumemute: 173, volumedown: 174, volumeup: 175, nexttrack: 176, previoustrack: 177, stop: 178, playpause: 179, "+": 187, "-": 189, ",": 188, ".": 190, "/": 191,
};
/** "ctrl+s" as Windows key codes. */
export function keyCodes(keys: string): number[] {
  const names = keys.toLowerCase().replace(/\s+/g, "").replace(/\+\+$/, "+plus").split("+").map((name) => (name === "plus" ? "+" : name));
  return names.map((name) => {
    const code = CODES[name] ?? (/^[a-z\d]$/.test(name) ? name.toUpperCase().charCodeAt(0) : /^f(?:[1-9]|1[0-2])$/.test(name) ? 111 + Number(name.slice(1)) : 0);
    if (!code) throw new Error(`There is no key called ${name}.`);
    return code;
  });
}
