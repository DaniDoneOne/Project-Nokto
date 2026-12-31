/**
 * Small cubes of light in front of everything: windows, words and ink are made of them. They all live in one buffer on the graphics
 * card and are drawn in one go. This side only says where a particle starts, where it ends and when; the way in between is
 * worked out by the card, so ten thousand of them cost no more than ten.
 */
import { ISO } from "../scene/cubes";
import { due, light } from "../pace";
import { places } from "../scene/places";
import type { Who } from "../hud/duo";
import type { CoreKind } from "../themes";

/** A place in the window, or one of the two minds. Those move, and the particles find them wherever they are. */
export type Spot = { x: number; y: number } | Who;
const MOST = 48_000, EACH = 12, RIM = 2600;

const POINT = `#version 300 es
  precision highp float;
  in vec4 aWay, aTime, aLook; uniform vec2 uSize; uniform float uNow, uDpr; uniform vec3 uNokto, uRival; uniform vec2 uStyle; uniform vec4 uHide[4]; out vec3 vTone; out float vTilt;
  // The way of a word between him and its place, for each body another one. g is 0 in him and 1 where it is read.
  vec2 spoken(vec2 m, vec2 to, float g, float s, float style) {
    vec2 off = to - m; float far = length(off), arch = sin(g * 3.1416), one = fract(s * 61.7) - .5; vec2 side = vec2(-off.y, off.x) / (far + 1.);
    if (style < .5) { float lane = floor(s * 5.) - 2.; return m + off * g + side * arch * (sin(g * 9. + lane * 1.26) * 20. + lane * 9.); }              // nerves: strands that wind around each other
    if (style < 1.5) return m + vec2(off.x * g, off.y * g * g) - vec2(0., arch * (30. + 70. * abs(one)));                                               // liquid: it splashes up and falls into place
    if (style < 2.5) return m + vec2(off.x * smoothstep(0., .6, g), off.y * smoothstep(.35, 1., g)) + vec2(0., arch * (floor(s * 6.) - 2.5) * 9.);      // contour: layer by layer, first across and then down
    if (style < 3.5) { float h = min(1., floor(g * 5. + s) / 5.); return m + off * mix(g, h, arch) + side * arch * one * 90.; }                         // plates: pieces that snap from stop to stop
    if (style < 4.5) { float a = (1. - g) * 9.4 + s * .4; return m + off * g + vec2(cos(a), sin(a) * .5) * arch * (30. + 46. * floor(fract(s * 7.) * 3.)); } // atom: on orbits
    if (style < 5.5) { float a = atan(off.y, off.x) + (1. - g) * (4. + 2.2 * fract(s * 7.)), flat_ = mix(.42, 1., g * g); return m + vec2(cos(a), sin(a) * flat_) * far * g + vec2(0., (1. - flat_) * 0.); } // hole: out along the spiral of its disk, and back in
    if (style < 6.5) { vec2 q = m + vec2(off.x * clamp(g * 2., 0., 1.), off.y * clamp(g * 2. - 1., 0., 1.)); return mix(q, floor(q / 12. + .5) * 12., arch * .8); } // tesseract: along the edges of a grid
    if (style < 7.5) return m + off * g + vec2(one * 300. * arch, 0.);                                                                                   // iris: a fan of rays
    if (style < 8.5) return m + off * g + vec2(sin(g * 14. + s * 40.) * 16., -34. * abs(one)) * arch;                                                    // star: flames
    { vec2 q = m + off * g + side * arch * (floor(s * 5.) - 2.) * 16.; return mix(q, floor(q / 9. + .5) * 9., arch); }                                    // the eyes: in lanes, from cell to cell
  }
  void main() {
    float k = (uNow - aTime.x) / aTime.y, s = aTime.z, f = aLook.w;
    vTone = vec3(0.); gl_Position = vec4(2., 2., 2., 1.); gl_PointSize = 1.;
    if (k <= 0. || k >= 1.) return;
    vec2 a = aWay.xy, b = aWay.zw, wild = vec2(fract(s * 97.13), fract(s * 53.71)) - .5;
    float word = step(16., f), fromWho = mod(f, 4.), toWho = floor(mod(f, 16.) / 4.);
    vTilt = 1.;
    if (fromWho > .5) { vec3 m = fromWho < 1.5 ? uNokto : uRival; a = m.xy + wild * m.z * 1.1; }
    if (toWho > .5) { vec3 m = toWho < 1.5 ? uNokto : uRival; b = m.xy + wild * m.z * .5; }
    // Out of him they burst and settle; into him they let go slowly and are pulled in.
    float e = toWho > .5 ? k * k * (.35 + .65 * k) : 1. - pow(1. - k, 3.);
    vec2 d = b - a; float far = length(d); vec2 side = vec2(-d.y, d.x) / (far + 1.);
    float bow = (fract(s * 31.7) - .5) * min(far, 760.) * .5;
    vec2 p = a + d * e + side * (sin(e * 3.1416) * bow + sin(e * 9. + s * 40.) * 7. * sin(k * 3.1416));
    if (toWho > .5) p += wild * 26. * sin(min(1., k * 2.6) * 3.1416);
    float light = smoothstep(0., .1, k) * (1. - smoothstep(toWho > .5 ? .88 : .72, 1., k));
    float big = 1.;
    if (word > .5) {
      bool out_ = toWho < .5, rival = fromWho > 1.5 || toWho > 1.5; vec3 m = rival ? uRival : uNokto; vec2 to = out_ ? aWay.zw : aWay.xy;
      // They fly first, and then hold the shape of the letters until the letters themselves are there.
      float fly = min(1., k / .6), g = out_ ? 1. - pow(1. - fly, 2.6) : 1. - k * k * (.3 + .7 * k);
      p = spoken(m.xy + wild * m.z * .7 * (1. - g), to, g, s, rival ? uStyle.y : uStyle.x);
      if (!out_) p += wild * 22. * sin(min(1., k * 2.4) * 3.1416);
      light = smoothstep(0., .08, k) * (1. - smoothstep(out_ ? .8 : .9, 1., k)) * (.75 + .5 * sin(uNow * 30. + s * 90.) * step(.99, fly));
      if (rival && g < .97) { big = 1.4; p = floor(p / 5. + .5) * 5.; }
    }
    // Words pass behind the windows, never in front of them.
    if (word > .5) for (int i = 0; i < 4; i++) { vec4 o = uHide[i]; if (p.x > o.x && p.y > o.y && p.x < o.x + o.z && p.y < o.y + o.w) light = 0.; }
    vTone = aLook.rgb * light;
    gl_PointSize = max(1.5, aTime.w * uDpr * big * 1.3 * (.8 + .6 * sin(e * 3.1416)));
    gl_Position = vec4(p.x / uSize.x * 2. - 1., 1. - p.y / uSize.y * 2., 0., 1.);
  }`;
/**
 * The edge of a window is a row of cubes, one beside the other, like a thin bar of light. One slow wave walks around it, once
 * in half a minute, and lifts them off; near the pointer they stand up too. A few loose ones drift away from it and fade.
 * `uForm` tells how many have come out of him, `uLine` how many cubes the row has.
 */
const EDGE = `#version 300 es
  precision highp float;
  in vec4 aSeat; in vec2 aMore; out vec3 vTone; out float vTilt;
  uniform vec2 uSize, uPointer; uniform float uNow, uDpr, uRound, uForm, uLine, uBevel; uniform vec4 uBox, uClip; uniform vec3 uFrom, uA, uB, uHot; uniform vec4 uOver[4]; uniform float uStrong;
  vec4 edge(float at, vec2 size, float r) {
    vec2 straight = size - 2. * r; float bow = (uBevel > .5 ? 1.41421 : 1.5708) * r, left = fract(at) * (2. * (straight.x + straight.y) + 4. * bow);
    for (int i = 0; i < 4; i++) {
      vec2 dir = i == 0 ? vec2(1., 0.) : i == 1 ? vec2(0., 1.) : i == 2 ? vec2(-1., 0.) : vec2(0., -1.);
      vec2 start = i == 0 ? vec2(r, 0.) : i == 1 ? vec2(size.x, r) : i == 2 ? vec2(size.x - r, size.y) : vec2(0., size.y - r);
      vec2 middle = i == 0 ? vec2(size.x - r, r) : i == 1 ? size - r : i == 2 ? vec2(r, size.y - r) : vec2(r);
      float side = i == 0 || i == 2 ? straight.x : straight.y;
      if (left <= side) return vec4(start + dir * left, dir.y, -dir.x);
      left -= side;
      if (left <= bow && uBevel > .5) { float t = -1.5708 + 1.5708 * float(i); vec2 n = vec2(cos(t), sin(t)), m = vec2(-n.y, n.x); return vec4(middle + mix(n, m, left / max(bow, .01)) * r, (n + m) * .7071); }
      if (left <= bow) { float t = -1.5708 + 1.5708 * float(i) + left / max(r, .01); vec2 n = vec2(cos(t), sin(t)); return vec4(middle + n * r, n); }
      left -= bow;
    }
    return vec4(r, 0., 0., -1.);
  }
  void main() {
    float id = float(gl_VertexID), luck = aSeat.w, whole = 2. * (uBox.z + uBox.w), life = fract(luck * 13.7 + uNow * aMore.y); bool row = id < uLine;
    float at = row ? (id + .5) / uLine : fract(aSeat.x + aSeat.y * uNow / whole), cell = whole / uLine;
    vec4 seat = edge(at, uBox.zw, uRound);
    float crest = smoothstep(.80, 1., abs(fract(at - uNow / 30.) - .5) * 2.), near = max(0., 1. - distance(uBox.xy + seat.xy, uPointer) / 110.); near *= near;
    float lift = row ? (crest * crest * (3. + 9. * luck) + near * (2. + luck * 9.)) : aSeat.z + life * (8. + 14. * luck) * (1. + crest);
    vec2 p = uBox.xy + seat.xy + seat.zw * (lift - (row ? cell * .5 : 0.));
    float home = clamp(uForm * 1.7 - luck * .7, 0., 1.); home = home * home * (3. - 2. * home);
    vec2 way = p - uFrom.xy, side = vec2(-way.y, way.x) / (length(way) + 1.);
    p = uFrom.xy + (vec2(luck, fract(luck * 71.)) - .5) * uFrom.z * (1. - home) + way * home + side * sin(home * 3.1416) * (fract(luck * 37.) - .5) * min(length(way), 700.) * .5;
    float light = row ? .30 + .12 * luck + crest * (.35 + .5 * luck) + near * .55 : smoothstep(0., .18, life) * pow(1. - life, 1.4) * (.32 + .3 * luck) * (1. + 1.7 * crest);
    light = mix(.7, light, home); vTilt = max(step(1.5, lift) * step(.3, luck), 1. - step(.98, home)); if (!row) vTilt = 1.;
    light *= smoothstep(0., .06, home);
    if (home > .98) for (int i = 0; i < 4; i++) { vec4 o = uOver[i]; if (o.z > 0. && p.x > o.x && p.y > o.y && p.x < o.x + o.z && p.y < o.y + o.w) light = 0.; }
    if (home > .98 && (p.x < uClip.x || p.y < uClip.y || p.x > uClip.z || p.y > uClip.w)) light = 0.;
    light *= uStrong;
    vTone = mix(uA, uHot, max(crest * luck, near) * .6) * clamp(light, 0., 1.);
    gl_PointSize = max(1.5, (row ? cell * .92 * (1. + .35 * vTilt) : aMore.x * 2.6) * uDpr);
    gl_Position = light <= .004 ? vec4(2., 2., 2., 1.) : vec4(p.x / uSize.x * 2. - 1., 1. - p.y / uSize.y * 2., 0., 1.);
  }`;
const LIGHT = `#version 300 es
  precision mediump float; in vec3 vTone; in float vTilt; out vec4 color; uniform float uSolid; ${ISO}
  void main() {
    // Flat in its row, a cube shows only its front.
    vec2 q = abs(gl_PointCoord * 2. - 1.); float shape = vTilt > .5 ? iso() : 1. - .45 * smoothstep(.5, 1., max(q.x, q.y));
    vec3 c = vTone * shape; color = vec4(c, uSolid * max(c.r, max(c.g, c.b))); }`;

type Tone = [r: number, g: number, b: number];
const tones = new Map<string, Tone>();
let brush: CanvasRenderingContext2D | null = null;
/** Any color that a style sheet may contain. */
export function toneOf(color: string): Tone {
  let tone = tones.get(color);
  if (!tone) {
    brush ??= Object.assign(document.createElement("canvas"), { width: 1, height: 1 }).getContext("2d", { willReadFrequently: true })!;
    brush.clearRect(0, 0, 1, 1);
    brush.fillStyle = "#fff"; brush.fillStyle = color;
    brush.fillRect(0, 0, 1, 1);
    const [r, g, b] = brush.getImageData(0, 0, 1, 1).data;
    tone = [r / 255, g / 255, b / 255];
    if (tones.size > 200) tones.clear();
    tones.set(color, tone);
  }
  return tone;
}
/** What a custom property says on an element, through all its references. */
export function styled(element: Element, name: string) {
  const style = getComputedStyle(element);
  let value = style.getPropertyValue(name).trim();
  for (let hop = 0; hop < 4 && value.startsWith("var("); hop += 1) value = style.getPropertyValue(value.slice(4, -1).split(",")[0].trim()).trim();
  return value;
}

type Edge = { host: HTMLElement; style: CSSStyleDeclaration; lamp: HTMLElement | null; dense: number; box: DOMRect; clip: Element | null; z: number; strong: number; /** Seconds to hold back. */ wait: number; form: number; /** Seconds since it came or left. */ age: number; leaving: boolean; shown: boolean; round: number; a: Tone; b: Tone; hot: Tone; checked: number };
/** How an element says that it is about to go. */
const LEAVES = "[data-leaving], .closing";
/** Seconds until a window stands, and until it is gone. */
export const FORM = 1.25, DISSOLVE = 0.72;
/** In the order of the ways in `spoken`. */
const STYLES: CoreKind[] = ["neural", "liquid", "contour", "shards", "atom", "vortex", "tesseract", "iris", "star", "eye", "slit"];

class Flow {
  #gl: WebGL2RenderingContext | null = null;
  #canvas: HTMLCanvasElement | null = null;
  #points!: { program: WebGLProgram; array: WebGLVertexArrayObject; buffer: WebGLBuffer; at: Record<string, WebGLUniformLocation | null> };
  #edges!: { program: WebGLProgram; array: WebGLVertexArrayObject; at: Record<string, WebGLUniformLocation | null> };
  #data = new Float32Array(MOST * EACH);
  #next = 0; /** How many of the places in the ring have been used. */ #used = 0; #dirty: [from: number, to: number] | null = null; #alive = 0;
  #rims = new Set<Edge>();
  #loop = 0; #last = 0; #now = 0;
  /** What the edges looked like when they were drawn last. */
  #seen = "";
  pointer = { x: -9999, y: -9999 };
  calm = false;
  /** Which bodies the two minds have: words fly in their way. */
  bodies: Record<Who, CoreKind> = { nokto: "eye", rival: "slit" };
  /** The window behind has no color of its own: light has to cover what is under it. */
  solid = false;
  /** Windows have cut corners instead of round ones. */
  bevel = false;

  mount(canvas: HTMLCanvasElement) {
    this.#canvas = canvas;
    const gl = this.#gl = canvas.getContext("webgl2", { alpha: true, antialias: false, depth: false, stencil: false, premultipliedAlpha: true, powerPreference: "high-performance" });
    const move = (event: PointerEvent) => { this.pointer = { x: event.clientX, y: event.clientY }; };
    window.addEventListener("pointermove", move, { passive: true, capture: true });
    const lost = (event: Event) => { event.preventDefault(); this.#gl = null; };
    canvas.addEventListener("webglcontextlost", lost);
    const back = () => { this.#gl = gl; if (gl) this.#build(gl); };
    canvas.addEventListener("webglcontextrestored", back);
    if (gl) this.#build(gl);
    this.#wake();
    return () => { window.removeEventListener("pointermove", move, true); canvas.removeEventListener("webglcontextlost", lost); cancelAnimationFrame(this.#loop); this.#loop = 0; this.#gl = null; this.#canvas = null; };
  }

  #build(gl: WebGL2RenderingContext) {
    const program = (vertex: string, names: string[]) => {
      const made = gl.createProgram();
      for (const [kind, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, LIGHT]] as const) { const shader = gl.createShader(kind)!; gl.shaderSource(shader, source); gl.compileShader(shader); gl.attachShader(made, shader); }
      names.forEach((name, index) => gl.bindAttribLocation(made, index, name));
      gl.linkProgram(made);
      return made;
    };
    const attributes = (stride: number, sizes: number[]) => { let offset = 0; sizes.forEach((size, index) => { gl.enableVertexAttribArray(index); gl.vertexAttribPointer(index, size, gl.FLOAT, false, stride * 4, offset * 4); offset += size; }); };
    const point = program(POINT, ["aWay", "aTime", "aLook"]), array = gl.createVertexArray(), buffer = gl.createBuffer();
    gl.bindVertexArray(array); gl.bindBuffer(gl.ARRAY_BUFFER, buffer); gl.bufferData(gl.ARRAY_BUFFER, this.#data.byteLength, gl.DYNAMIC_DRAW); attributes(EACH, [4, 4, 4]);
    this.#points = { program: point, array, buffer, at: {} };
    const seats: number[] = [];
    for (let dot = 0; dot < RIM; dot += 1) { const luck = Math.random(); seats.push(Math.random(), (Math.random() - 0.5) * 5, -3 - Math.random() * 3, luck, 0.55 + luck * luck * 0.75, 0.1 + Math.random() * 0.12); }
    const edge = program(EDGE, ["aSeat", "aMore"]), edges = gl.createVertexArray();
    gl.bindVertexArray(edges); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(seats), gl.STATIC_DRAW); attributes(6, [4, 2]);
    this.#edges = { program: edge, array: edges, at: {} };
    for (const [part, names] of [[this.#points, ["uSize", "uNow", "uDpr", "uSolid", "uNokto", "uRival", "uStyle", "uHide"]], [this.#edges, ["uSize", "uNow", "uDpr", "uPointer", "uRound", "uForm", "uBox", "uClip", "uStrong", "uSolid", "uFrom", "uA", "uB", "uHot", "uOver", "uLine", "uBevel"]]] as const) for (const name of names) part.at[name] = gl.getUniformLocation(part.program, name);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
  }

  #wake() { if (!this.#loop && this.#canvas) { this.#last = performance.now(); this.#loop = requestAnimationFrame(this.#step); } }

  /** One particle. `wait` and `seconds` are its times, `size` is in pixels. */
  point(from: Spot, to: Spot, wait: number, seconds: number, [r, g, b]: Tone, size: number, word = false) {
    if (!this.#gl || this.calm) return;
    const anchor = (spot: Spot) => (spot === "nokto" ? 1 : spot === "rival" ? 2 : 0), a = typeof from === "string" ? { x: 0, y: 0 } : from, z = typeof to === "string" ? { x: 0, y: 0 } : to;
    const at = this.#next; this.#next = (at + 1) % MOST; this.#used = Math.max(this.#used, at + 1);
    // Written one by one: thousands start in the same moment, and a small array for each would have to be cleaned up.
    const data = this.#data, slot = at * EACH;
    data[slot] = a.x; data[slot + 1] = a.y; data[slot + 2] = z.x; data[slot + 3] = z.y;
    data[slot + 4] = this.#now + wait; data[slot + 5] = seconds; data[slot + 6] = Math.random(); data[slot + 7] = size;
    data[slot + 8] = r; data[slot + 9] = g; data[slot + 10] = b; data[slot + 11] = anchor(from) + anchor(to) * 4 + (word ? 16 : 0);
    // When the ring starts over, everything goes to the card once.
    this.#dirty = !this.#dirty ? [at, at + 1] : at + 1 > this.#dirty[1] ? [this.#dirty[0], at + 1] : [0, MOST];
    this.#alive = Math.max(this.#alive, this.#now + wait + seconds);
    this.#wake();
  }

  /** Fills a box with particles out of a mind, near side first, or sends what is in the box back to him. */
  box(rect: { left: number; top: number; width: number; height: number }, who: Who, out: boolean, colors: Tone[], wait = 0) {
    const spot = places[who], count = Math.round(Math.min(5200, Math.max(300, (rect.width * rect.height) / 170))), far = Math.hypot(Math.max(Math.abs(rect.left - spot.x), Math.abs(rect.left + rect.width - spot.x)), Math.max(Math.abs(rect.top - spot.y), Math.abs(rect.top + rect.height - spot.y))) || 1;
    for (let index = 0; index < count; index += 1) {
      const rim = index % 3 === 0, along = Math.random(), top = Math.random() < rect.width / (rect.width + rect.height), end = Math.random() < 0.5 ? 0 : 1;
      const place = rim ? { x: rect.left + (top ? along : end) * rect.width, y: rect.top + (top ? end : along) * rect.height } : { x: rect.left + Math.random() * rect.width, y: rect.top + Math.random() * rect.height };
      const order = Math.hypot(place.x - spot.x, place.y - spot.y) / far, tone = colors[Math.random() < 0.72 ? 0 : 1 + Math.floor(Math.random() * (colors.length - 1))] ?? colors[0];
      if (out) this.point(who, place, wait + order * 0.42 + Math.random() * 0.16, 0.72, tone, 1.4 + Math.random() * 2.2);
      else this.point(place, who, wait + (1 - order) * 0.24 + Math.random() * 0.12, 0.7 + Math.random() * 0.35, tone, 1.4 + Math.random() * 2.2);
    }
  }

  #letters = new Map<string, number[]>();
  /** The letters of a word: out of the mind that says it, or back into him. */
  word(element: HTMLElement, who: Who, out: boolean, tone: Tone) {
    const text = element.textContent?.trim() ?? "", rect = element.getBoundingClientRect();
    if (!text || !rect.width || this.calm) return;
    const style = getComputedStyle(element), font = `${style.fontWeight} 32px ${style.fontFamily}`, key = `${font}|${text}`;
    let places_ = this.#letters.get(key);
    if (!places_) {
      const canvas = document.createElement("canvas"), pen = canvas.getContext("2d", { willReadFrequently: true })!;
      pen.font = font;
      canvas.width = Math.ceil(pen.measureText(text).width) + 2; canvas.height = 40;
      pen.font = font; pen.fillStyle = "#fff"; pen.fillText(text, 0, 31);
      const { data, width } = pen.getImageData(0, 0, canvas.width, 40);
      places_ = [];
      for (let y = 0; y < 40; y += 2) for (let x = y % 4 ? 1 : 0; x < width; x += 2) if (data[(y * width + x) * 4 + 3] > 110) places_.push(x / width, y / 40);
      if (this.#letters.size > 300) this.#letters.clear();
      this.#letters.set(key, places_);
    }
    const count = places_.length / 2, skip = Math.max(1, count / 340);
    for (let step = 0; step < count; step += skip) {
      const index = Math.floor(step) * 2, place = { x: rect.left + places_[index] * rect.width, y: rect.top + places_[index + 1] * rect.height };
      if (out) this.point(who, place, places_[index] * 0.1 + Math.random() * 0.08, 0.8 + Math.random() * 0.15, tone, 1.2 + Math.random() * 1.3, true);
      else this.point(place, who, places_[index] * 0.22 + Math.random() * 0.14, 0.75 + Math.random() * 0.35, tone, 1.2 + Math.random() * 1.5, true);
    }
  }

  /** Makes the edge of an element out of particles, and the element itself with them. Returns how to take it away. */
  rim(host: HTMLElement, lamp: HTMLElement | null, dense: number, wait = 0) {
    const edge: Edge = { host, style: getComputedStyle(host), lamp, dense, box: host.getBoundingClientRect(), clip: host.closest(".wall"), z: 0, strong: 1, wait, form: 0, age: 0, leaving: false, shown: false, round: 0, a: [1, 1, 1], b: [1, 1, 1], hot: [1, 1, 1], checked: -1 };
    this.#rims.add(edge);
    if (host.matches(LEAVES)) { edge.shown = true; edge.form = 1; } else if (this.#gl && !this.calm) host.dataset.forming = "";
    this.#wake();
    return () => {
      this.#rims.delete(edge);
      // Taken out of the page without a word: what was there still goes back to him.
      if (edge.shown && !edge.leaving && host.isConnected && host.offsetParent) this.box(host.getBoundingClientRect(), "nokto", false, [edge.a, edge.b, edge.hot]);
    };
  }

  /** The part of an element that already stands: it grows away from the mind that it comes out of. */
  #mask({ host, box }: Edge, share: number) {
    const spot = places.nokto;
    host.style.setProperty("--dir", `${((Math.atan2(box.top + box.height / 2 - spot.y, box.left + box.width / 2 - spot.x) * 180) / Math.PI + 90).toFixed(1)}deg`);
    host.style.setProperty("--form", `${(share * 135).toFixed(1)}%`);
  }

  #step = (time: number) => {
    if (!due(time)) { this.#loop = requestAnimationFrame(this.#step); return; }
    // A pause must not swallow an animation: whatever was running goes on where it was.
    const dt = Math.min(0.05, (time - this.#last) / 1000);
    this.#last = time; this.#now += dt;
    // First everything is measured and then everything is changed, so that the page lays itself out once at most.
    for (const edge of this.#rims) {
      const { host, style } = edge;
      edge.box = host.getBoundingClientRect();
      edge.strong = Number(style.opacity);
      if (this.#now < edge.checked) continue;
      edge.checked = this.#now + 1; this.bevel = document.documentElement.dataset.frame === "armor";
      edge.a = toneOf(styled(host, "--rim") || styled(host, "--a")); edge.b = toneOf(styled(host, "--b")); edge.hot = toneOf(styled(host, "--hot"));
      edge.round = Math.min(parseFloat(style.borderTopLeftRadius) || 0, 34);
      edge.z = 0;
      for (let at: HTMLElement | null = host; at && at.tagName !== "MAIN"; at = at.parentElement) { const z = at === host ? style.zIndex : getComputedStyle(at).zIndex; if (z !== "auto") edge.z = Number(z); }
    }
    for (const edge of this.#rims) {
      const { host, box } = edge, forming = host.dataset.forming !== undefined, colors = [edge.a, edge.b, edge.hot];
      edge.age += dt;
      if (!edge.shown) { edge.shown = true; edge.age = -edge.wait; this.box(box, "nokto", true, colors, edge.wait); }
      if (!edge.leaving && host.matches(LEAVES)) { edge.leaving = true; edge.age = 0; this.box(box, "nokto", false, colors); if (this.#gl && !this.calm) host.dataset.forming = ""; }
      if (edge.leaving) { edge.form = Math.max(0, 1 - edge.age / DISSOLVE); if (host.dataset.forming !== undefined) this.#mask(edge, 1 - Math.min(1, edge.age / (DISSOLVE * 0.7))); }
      else if (edge.form < 1) {
        edge.form = this.calm ? 1 : Math.min(1, Math.max(0, edge.age / FORM));
        if (!forming) continue;
        if (edge.form >= 1) delete host.dataset.forming; else this.#mask(edge, Math.max(0, (edge.age - 0.36) / (FORM - 0.42)));
      }
      if (!edge.lamp) continue;
      const x = this.pointer.x - box.left, y = this.pointer.y - box.top, near = x > -320 && y > -320 && x < box.width + 320 && y < box.height + 320;
      edge.lamp.style.opacity = near ? "1" : "0";
      if (near) edge.lamp.style.transform = `translate3d(${x.toFixed(0)}px, ${y.toFixed(0)}px, 0)`;
    }
    const busy = this.#now < this.#alive;
    // The light way, edges are drawn again only when something about them has changed. Nothing walks along them.
    const still = light.get() && !busy, seen = !still ? "" : [...this.#rims].map(({ box, form, strong, a }) => [box.left, box.top, box.width, box.height, form, strong, a].join()).join("|") + window.innerWidth + window.innerHeight;
    if (!still || seen !== this.#seen) this.#draw(window.innerWidth, window.innerHeight, busy);
    this.#seen = seen;
    if (!busy) this.#next = this.#used = 0;
    this.#loop = busy || this.#rims.size ? requestAnimationFrame(this.#step) : 0;
  };

  #draw(width: number, height: number, busy: boolean) {
    const gl = this.#gl, canvas = this.#canvas;
    if (!gl || !canvas) return;
    const dpr = Math.min(light.get() ? 1 : 1.5, window.devicePixelRatio), w = Math.round(width * dpr), h = Math.round(height * dpr);
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    gl.viewport(0, 0, w, h); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    const { nokto, rival } = places;
    if (busy) {
      const { program, array, buffer, at } = this.#points;
      gl.useProgram(program); gl.bindVertexArray(array);
      if (this.#dirty) { const [from, to] = this.#dirty; gl.bindBuffer(gl.ARRAY_BUFFER, buffer); gl.bufferSubData(gl.ARRAY_BUFFER, from * EACH * 4, this.#data, from * EACH, (to - from) * EACH); this.#dirty = null; }
      gl.uniform2f(at.uSize, width, height); gl.uniform1f(at.uNow, this.#now); gl.uniform1f(at.uDpr, dpr); gl.uniform1f(at.uSolid, Number(this.solid));
      gl.uniform3f(at.uNokto, nokto.x, nokto.y, nokto.r); gl.uniform3f(at.uRival, rival.x, rival.y, rival.r); gl.uniform2f(at.uStyle, STYLES.indexOf(this.bodies.nokto), STYLES.indexOf(this.bodies.rival));
      const hide = new Float32Array(16), windows = [...this.#rims].filter(({ host, leaving }) => !leaving && host.matches(".board, .hb, .transcript, .panel")).sort((a, b) => b.box.width * b.box.height - a.box.width * a.box.height).slice(0, 4);
      windows.forEach(({ box }, index) => hide.set([box.left, box.top, box.width, box.height], index * 4));
      gl.uniform4fv(at.uHide, hide);
      gl.drawArrays(gl.POINTS, 0, this.#used);
    }
    if (!this.#rims.size) return;
    const { program, array, at } = this.#edges;
    gl.useProgram(program); gl.bindVertexArray(array);
    gl.uniform2f(at.uSize, width, height); gl.uniform1f(at.uNow, this.calm || light.get() ? 0 : this.#now); gl.uniform1f(at.uDpr, dpr); gl.uniform1f(at.uSolid, Number(this.solid));
    gl.uniform2f(at.uPointer, light.get() ? -9999 : this.pointer.x, this.pointer.y); gl.uniform3f(at.uFrom, nokto.x, nokto.y, nokto.r);
    const modal = document.querySelector(".scrim"), over = new Float32Array(16);
    for (const edge of this.#rims) {
      const { box, z, host } = edge;
      if (!box.width || edge.strong < 0.02 || (modal && !modal.contains(host))) continue;
      const clip = edge.clip?.getBoundingClientRect();
      gl.uniform4f(at.uClip, -99, (clip?.top ?? -99) - 8, width + 99, (clip?.bottom ?? height + 99) + 8);
      gl.uniform1f(at.uStrong, edge.strong);
      gl.uniform4f(at.uBox, box.left, box.top, box.width, box.height);
      gl.uniform1f(at.uRound, Math.min(edge.round, box.width / 2, box.height / 2)); gl.uniform1f(at.uForm, edge.form);
      gl.uniform3fv(at.uA, edge.a); gl.uniform3fv(at.uB, edge.b); gl.uniform3fv(at.uHot, edge.hot);
      // Windows that lie on top of this one hide its edge.
      over.fill(0);
      let count = 0;
      for (const other of this.#rims) if (other.z > z && count < 4) over.set([other.box.left, other.box.top, other.box.width, other.box.height], 4 * count++);
      gl.uniform4fv(at.uOver, over);
      const around = 2 * (box.width + box.height), line = Math.min(RIM * 0.8, Math.round(around / (around < 1500 ? 3 : 3.6)));
      gl.uniform1f(at.uLine, line); gl.uniform1f(at.uBevel, Number(this.bevel));
      gl.drawArrays(gl.POINTS, 0, Math.min(RIM, Math.round(line + (around / 26) * edge.dense)));
    }
  }
}

export const flow = new Flow();
