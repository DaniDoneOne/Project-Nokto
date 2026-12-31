/** Sets a formula in the usual notation (\frac{a}{b}, x^2, \sqrt{x}, \pi) the way a hand writes it on a board. */
export type Run = { text: string; x: number; y: number; size: number };
/** Everything is measured from the left end of the line that the letters stand on; `up` and `down` are its reach. */
export type Formula = { w: number; up: number; down: number; runs: Run[]; lines: Array<Array<[x: number, y: number]>> };
export type Measure = (text: string, size: number) => number;

const SIGNS: Record<string, string> = {
  alpha: "α", beta: "β", gamma: "γ", delta: "δ", epsilon: "ε", varepsilon: "ε", zeta: "ζ", eta: "η", theta: "θ", kappa: "κ", lambda: "λ", mu: "μ", nu: "ν", xi: "ξ", pi: "π", rho: "ρ", sigma: "σ", tau: "τ", phi: "φ", varphi: "φ", chi: "χ", psi: "ψ", omega: "ω",
  Gamma: "Γ", Delta: "Δ", Theta: "Θ", Lambda: "Λ", Xi: "Ξ", Pi: "Π", Sigma: "Σ", Phi: "Φ", Psi: "Ψ", Omega: "Ω",
  cdot: " · ", times: " × ", div: " ÷ ", pm: " ± ", mp: " ∓ ", ast: " * ", leq: " ≤ ", le: " ≤ ", geq: " ≥ ", ge: " ≥ ", neq: " ≠ ", ne: " ≠ ", minus: " − ", approx: " ≈ ", equiv: " ≡ ", sim: " ~ ", propto: " ∝ ", ll: " ≪ ", gg: " ≫ ",
  to: " → ", rightarrow: " → ", longrightarrow: " ⟶ ", leftarrow: " ← ", leftrightarrow: " ↔ ", Rightarrow: " ⇒ ", implies: " ⇒ ", Leftrightarrow: " ⇔ ", iff: " ⇔ ", rightleftharpoons: " ⇌ ", uparrow: "↑", downarrow: "↓", mapsto: " ↦ ",
  sum: "∑", prod: "∏", int: "∫", oint: "∮", infty: "∞", partial: "∂", nabla: "∇", angle: "∠", degree: "°", circ: "°", prime: "′", perp: " ⊥ ", parallel: " ∥ ", triangle: "△", in: " ∈ ", notin: " ∉ ", subset: " ⊂ ", subseteq: " ⊆ ", cup: " ∪ ", cap: " ∩ ", emptyset: "∅", forall: "∀", exists: "∃", therefore: "∴ ", because: "∵ ", ldots: "…", cdots: "⋯", dots: "…", hbar: "ħ", ell: "ℓ",
  quad: "   ", qquad: "      ", ",": " ", ";": " ", ":": " ", " ": " ", "!": "", "{": "{", "}": "}", "%": "%", $: "$", "&": "&", "#": "#", _: "_", "|": "‖", langle: "⟨", rangle: "⟩", lbrace: "{", rbrace: "}",
  big: "", Big: "", bigg: "", displaystyle: "", limits: "", mid: " | ", lim: "lim", vert: "|",
};
/** Commands that only choose another letter shape. */
const PLAIN = new Set(["text", "mathrm", "mathbf", "mathit", "mathbb", "mathcal", "operatorname", "textbf", "textit", "boxed", "ce"]);

export function formula(source: string, size: number, measure: Measure): Formula {
  const tokens = source.replace(/^\s*\$+|\$+\s*$/g, "").match(/\\(?:[a-zA-Z]+|.)|[{}^_[\]]|\s+|[^\\{}^_[\]\s]/g) ?? [];
  let next = 0;
  const empty = (): Formula => ({ w: 0, up: 0, down: 0, runs: [], lines: [] });
  const place = (into: Formula, part: Formula, x: number, y: number) => {
    for (const run of part.runs) into.runs.push({ ...run, x: run.x + x, y: run.y + y });
    for (const line of part.lines) into.lines.push(line.map(([px, py]) => [px + x, py + y]));
    into.w = Math.max(into.w, x + part.w); into.up = Math.max(into.up, part.up - y); into.down = Math.max(into.down, part.down + y);
  };
  const letters = (text: string, scale: number): Formula => ({ w: measure(text, scale), up: scale * 0.72, down: scale * 0.22, runs: text.trim() ? [{ text, x: 0, y: 0, size: scale }] : [], lines: [] });
  const raw = () => { let text = "", depth = 1; for (next += 1; next < tokens.length; next += 1) { if (tokens[next] === "{") depth += 1; if (tokens[next] === "}" && !(depth -= 1)) { next += 1; break; } text += tokens[next]; } return text; };
  const skip = () => { while (/^\s/.test(tokens[next] ?? "")) next += 1; };
  /** What the next command or sign belongs to: a group in braces, or a single letter. */
  const one = (scale: number): Formula => {
    skip();
    if (tokens[next] === "{") { next += 1; const inner = row(scale, "}"); next += 1; return inner; }
    return atom(scale);
  };
  /** The sign that closes a bracket, when there is one before the group ends. */
  const closes = (open: string) => {
    const shut = open === "(" ? ")" : "]";
    for (let at = next, depth = 1, braces = 0; at < tokens.length; at += 1) {
      if (tokens[at] === "{") braces += 1; else if (tokens[at] === "}" && (braces -= 1) < 0) return false;
      if (braces) continue;
      if (tokens[at] === open) depth += 1; else if (tokens[at] === shut && !(depth -= 1)) return true;
    }
    return false;
  };
  /** Something in brackets that are as tall as what they hold. */
  const held = (inner: Formula, open: string, shut: string, scale: number): Formula => {
    if (inner.up + inner.down < scale * 1.25 && /^[([|]$/.test(open)) {
      const out = empty(), a = letters(open, scale), b = letters(shut, scale);
      place(out, a, 0, 0); place(out, inner, a.w, 0); place(out, b, a.w + inner.w, 0);
      return out;
    }
    const out = empty(), wide = scale * 0.2, top = -inner.up - scale * 0.04, foot = inner.down + scale * 0.04, half = (top + foot) / 2, room = scale * 0.3;
    const side = (sign: string, x: number, way: number) => {
      if (sign === ".") return;
      const far = x + way * wide;
      if (sign === "(" || sign === ")") out.lines.push([[far, top], [x + way * wide * 0.35, top + (half - top) * 0.45], [x, half], [x + way * wide * 0.35, foot - (foot - half) * 0.45], [far, foot]]);
      else if (sign === "|" ) out.lines.push([[x + way * wide * 0.4, top], [x + way * wide * 0.4, foot]]);
      else if (sign === "{" || sign === "}") out.lines.push([[far, top], [x + way * wide * 0.5, top + scale * 0.12], [x + way * wide * 0.5, half - scale * 0.1], [x, half], [x + way * wide * 0.5, half + scale * 0.1], [x + way * wide * 0.5, foot - scale * 0.12], [far, foot]]);
      else out.lines.push([[far, top], [x + way * wide * 0.3, top], [x + way * wide * 0.3, foot], [far, foot]]);
    };
    side(open, scale * 0.04, 1);
    place(out, inner, open === "." ? 0 : room, 0);
    side(shut, room + inner.w + scale * 0.26, -1);
    out.w = (open === "." ? 0 : room) + inner.w + (shut === "." ? 0 : room);
    out.up = Math.max(out.up, -top); out.down = Math.max(out.down, foot);
    return out;
  };
  const atom = (scale: number): Formula => {
    const token = tokens[next++];
    if (token === undefined || token === "}") return empty();
    if (token === "{") { next -= 1; return one(scale); }
    if (/^\s/.test(token)) return empty();
    if ((token === "(" || token === "[") && closes(token)) { const shut = token === "(" ? ")" : "]", inner = row(scale, shut); next += 1; return held(inner, token, shut, scale); }
    if (!token.startsWith("\\")) return letters(/^[=+<>]$/.test(token) ? ` ${token} ` : token === "-" ? "−" : token, scale);
    const name = token.slice(1);
    if (name === "left") {
      skip();
      const sign = () => (tokens[next++] ?? ".").replace("\\", ""), open = sign(), inner = row(scale, "\\right");
      if (tokens[next] === undefined) return inner;
      next += 1; skip();
      return held(inner, open, sign(), scale);
    }
    if (name === "right") return empty();
    if (name === "int" || name === "oint") { const sign = letters(SIGNS[name], scale * 1.55); return { ...sign, w: sign.w * 0.92 + scale * 0.14, up: scale * 1.02, down: scale * 0.44, runs: sign.runs.map((run) => ({ ...run, x: scale * 0.14, y: scale * 0.22 })) }; }
    if (name === "frac" || name === "dfrac" || name === "tfrac") {
      const top = one(scale * 0.82), low = one(scale * 0.82), w = Math.max(top.w, low.w) + scale * 0.3, out = empty(), line = -scale * 0.26;
      place(out, top, (w - top.w) / 2, line - top.down - scale * 0.1);
      place(out, low, (w - low.w) / 2, line + low.up + scale * 0.14);
      out.lines.push([[scale * 0.04, line], [w - scale * 0.04, line]]);
      out.w = w;
      return out;
    }
    if (name === "sqrt") {
      let root = "";
      skip();
      if (tokens[next] === "[") { for (next += 1; next < tokens.length && tokens[next] !== "]"; next += 1) root += tokens[next]; next += 1; }
      const inner = one(scale), out = empty(), hook = scale * 0.5, top = -inner.up - scale * 0.1, foot = inner.down * 0.8;
      place(out, inner, hook, 0);
      out.lines.push([[scale * 0.04, -scale * 0.24], [scale * 0.14, -scale * 0.3], [scale * 0.26, foot], [hook - scale * 0.06, top], [hook + inner.w + scale * 0.06, top]]);
      if (root) place(out, letters(root, scale * 0.45), 0, -scale * 0.42);
      out.w = hook + inner.w + scale * 0.12; out.up = Math.max(out.up, -top + scale * 0.04);
      return out;
    }
    if (name === "vec" || name === "bar" || name === "overline" || name === "hat") {
      const inner = one(scale), y = -inner.up - scale * 0.04, w = inner.w;
      inner.lines.push(name === "hat" ? [[w * 0.2, y + scale * 0.06], [w * 0.5, y - scale * 0.05], [w * 0.8, y + scale * 0.06]] : name === "vec" ? [[0, y], [w, y], [w - scale * 0.1, y - scale * 0.07]] : [[0, y], [w, y]]);
      inner.up += scale * 0.12;
      return inner;
    }
    if (PLAIN.has(name)) { skip(); return tokens[next] === "{" ? letters(raw(), scale) : empty(); }
    if (name === "begin" || name === "end") { skip(); if (tokens[next] === "{") raw(); return empty(); }
    return letters(SIGNS[name] ?? (/^[a-z]+$/i.test(name) ? `${name} ` : name === "\\" ? "  " : name), scale);
  };
  const row = (scale: number, end: string): Formula => {
    const out = empty();
    let x = 0, before = "";
    while (next < tokens.length && tokens[next] !== end) {
      const token = tokens[next];
      // A minus between two things needs air, one in front of a number does not.
      if (token === "-" && before && !/^(?:[-+=<>(,[]|\\(?:pm|mp|cdot|times|div|to|leq?|geq?|neq?|approx|implies|Rightarrow|rightarrow|iff|quad))$/.test(before)) tokens[next] = "\\minus";
      // "a sin x" and not "asin x".
      if (/^\\(?:sin|cos|tan|cot|sec|csc|arcsin|arccos|arctan|sinh|cosh|tanh|ln|log|exp)$/.test(token) && /[a-z\d)}\]]$/i.test(before)) x += scale * 0.14;
      if (!/^\s/.test(token)) before = token;
      if (token === "^" || token === "_") { next += 1; continue; }
      const base = atom(scale), big = base.runs.length === 1 && /^(?:[∑∏]|lim)$/.test(base.runs[0].text), integral = base.runs.length === 1 && /^[∫∮]$/.test(base.runs[0].text);
      place(out, base, x, 0);
      let wide = base.w;
      for (let part = 0; part < 2; part += 1) {
        skip();
        const sign = tokens[next];
        if (sign !== "^" && sign !== "_") break;
        next += 1;
        const small = one(scale * 0.62);
        // Limits of a sum stand above and below it.
        if (big) { place(out, small, x + (base.w - small.w) / 2, sign === "^" ? -scale * 0.9 - small.down : scale * 0.3 + small.up); wide = Math.max(wide, base.w + Math.max(0, (small.w - base.w) / 2)); }
        else if (integral) { place(out, small, x + base.w * (sign === "^" ? 0.95 : 0.72), sign === "^" ? -scale * 0.78 : scale * 0.5); wide = Math.max(wide, base.w + small.w + scale * 0.16); }
        else { place(out, small, x + base.w + scale * 0.03, sign === "^" ? -Math.max(scale * 0.38, base.up - scale * 0.34) : Math.max(scale * 0.2, base.down)); wide = Math.max(wide, base.w + small.w + scale * 0.06); }
      }
      x += wide;
    }
    out.w = x;
    return out;
  };
  const all = row(size, "\0");
  return { ...all, up: Math.max(all.up, size * 0.7), down: Math.max(all.down, size * 0.2) };
}
