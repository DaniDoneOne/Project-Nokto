import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef, useState } from "react";
import type { RefObject } from "react";
import * as THREE from "three";
import type { MemoryGraph } from "../api";
import { voiceBus } from "../hud/voiceBus";
import type { Body, CoreKind } from "../themes";
import { layout, memoryColors, related } from "./memoryLayout";
import type { Seats } from "./memoryLayout";
import { ISO } from "./cubes";
import { feast } from "./places";

/** Dots for all memories together, and for all streams together. A large memory gets fewer for each. */
const NODE_DOTS = 52_000, STREAM_DOTS = 22_000;
/** What a dot belongs to. */
const ATOM = 0, SOURCE = 1, STREAM = 2, GLOW = 3, ORBIT = 4;

/** Links are arcs. The dots that make up a new memory travel along the same arc. */
const ARC = /* glsl */ `
  uniform float uTime, uBusy, uPixels; uniform sampler2D uState;
  uniform float uStyle; uniform vec3 uHot;
  // x: how visible it is, y: how much it is lifted up, z: how far it has grown, w: how far NOKTO has pulled it in.
  vec4 stateOf(float node) { return texelFetch(uState, ivec2(int(node + .5), 0), 0); }
  vec3 arc(vec3 a, vec3 b, float node, float t) {
    vec3 way = b - a;
    vec3 bend = cross(way, vec3(.3, 1., .2)) * (mod(node, 2.) < .5 ? .2 : -.2);
    return a + way * t + bend * 4. * t * (1. - t);
  }
  vec2 spun(vec2 v, float a) { float c = cos(a), s = sin(a); return vec2(c * v.x - s * v.y, s * v.x + c * v.y); }
  // The way of a forgotten memory into NOKTO. Each body has its own way to take it in.
  vec3 drawnIn(vec3 p, vec3 middle, float node, float k) {
    vec3 off = p - middle; float rest = 1. - k;
    // The hole winds it up and stretches it into a thread.
    if (uStyle < .5) { vec3 q = p * rest * rest; q.xz = spun(q.xz, k * k * 8.); q.y *= rest; return q; }
    // It runs down in an arc and melts together.
    if (uStyle < 1.5) return mix(p, vec3(0.), k) - vec3(0., sin(k * 3.1416) * 1.1, 0.) + off * sin(k * 3.1416) * 1.5;
    // It burns on the way.
    if (uStyle < 2.5) return p * rest + vec3(sin(p.y * 5. + uTime * 6.), sin(p.x * 5. + uTime * 7.), cos(p.x * 4. - uTime * 6.)) * sin(k * 3.1416) * .28;
    // One axis after the other.
    if (uStyle < 3.5) return p * (1. - clamp(vec3(k * 3., k * 3. - 1., k * 3. - 2.), 0., 1.));
    // Flattened to a line of light, which then shoots into the pupil.
    if (uStyle < 4.5) { float flat_ = clamp(k * 2.2, 0., 1.), rush = clamp(k * 2.2 - 1.2, 0., 1.); return vec3(p.x * (1.4 * flat_ + 1. - flat_), p.y * (1. - flat_), p.z * (1. - flat_)) * (1. - rush * rush); }
    // It jumps from orbit to orbit.
    if (uStyle < 5.5) { float jump = floor(k * 4.) + smoothstep(.65, 1., fract(k * 4.)); vec3 q = middle * (1. - jump / 4.) + off * rest; q.xz = spun(q.xz, k * 5.); return q; }
    // It backs away first, and is then yanked in.
    if (uStyle < 6.5) { float back = k < .4 ? -.22 * sin(k * 3.93) : -.22 + 1.22 * pow((k - .4) / .6, 2.5); return p * (1. - back) + off * max(0., -back) * 3.; }
    // It sinks through the layers.
    if (uStyle < 7.5) { vec3 q = p; q.xz *= rest; q.y = mix(p.y, 0., k * k); q.xz = spun(q.xz, floor(k * 7.) * .9); return q; }
    // Back along the thread that it grew on.
    return arc(vec3(0.), middle, node, rest) + off * rest;
  }`;

const DOT_VERTEX = /* glsl */ `${ARC}
  attribute vec3 aCenter, aFrom, aColor; attribute vec4 aLook;
  varying vec4 vShade; varying float vSoft;
  vec3 turned(vec3 p, float angle, float tilt, float swing) {
    p.xz = mat2(cos(angle), sin(angle), -sin(angle), cos(angle)) * p.xz;
    p.yz = mat2(cos(tilt), sin(tilt), -sin(tilt), cos(tilt)) * p.yz;
    p.xz = mat2(cos(swing), sin(swing), -sin(swing), cos(swing)) * p.xz;
    return p;
  }
  void main() {
    float size = aLook.x, kind = aLook.y, seed = aLook.z, node = aLook.w;
    vec4 now = stateOf(node);
    float more = fract(seed * 91.7), grown = now.z, grain = .013 + more * .012, light = 1.;
    vec3 at, tone = aColor;
    vSoft = 0.;
    if (kind < 1.5) {
      // An atom: a bright heart, a breathing shell, and dots that race around it. A source is only the orbits.
      float big = size * (1. + now.y * .75);
      float role = kind > .5 ? .56 + seed * .44 : seed;
      vec3 p;
      if (role < .10) { p = position * .5 * more * more; light = 1.1; tone = mix(tone, vec3(1.), .55 * (1. - more)); grain *= .9; }
      else if (role < .56) {
        float wave = sin(dot(position, vec3(3.1, 4.7, 2.3)) + uTime * 1.6 + node) * .5 + .5;
        p = turned(position, uTime * .3 + node, .3, 0.) * (.86 + wave * .16);
        light = .35 + wave * .55;
      } else {
        float orbit = floor(more * (kind > .5 ? 2. : 3.)), angle = fract(seed * 517.3) * 6.2832;
        p = turned(vec3(cos(angle), 0., sin(angle)) * (1.5 + orbit * .16 + (fract(seed * 77.7) - .5) * .06), uTime * (.9 + orbit * .35), 1.05 + orbit * 1.05, node + orbit * 1.3 + uTime * .12);
        // Each orbit has a head and a tail that fades behind it.
        light = .18 + 1.5 * pow(fract(angle / 6.2832), 5.);
        grain *= .8 + .7 * pow(fract(angle / 6.2832), 5.);
      }
      float own = clamp(grown * 1.7 - more * .7, 0., 1.);
      own = own * own * (3. - 2. * own);
      vec3 stray = position * sin(own * 3.1416) * .3;
      // Out of NOKTO, along the branch, and past the memory that it grows from.
      float near = length(aFrom), turn = near / (near + distance(aFrom, aCenter) + 1e-4);
      at = (own < turn ? arc(vec3(0.), aFrom, node, own / turn) : arc(aFrom, aCenter, node, (own - turn) / (1. - turn))) + stray + p * big * own;
      light *= smoothstep(0., .15, own) * (1. + now.y * .6 + (1. - own) * .8);
      grain *= 1. + now.y * .35;
    } else if (kind < 2.5) {
      // Two strands wind around the arc and carry light outward. While NOKTO thinks, more of it moves.
      float t = fract(seed + uTime * (.05 + more * .05));
      float strand = (fract(seed * 313.1) < .5 ? 0. : 3.1416) + t * 11. + uTime * .5;
      vec3 way = normalize(aCenter - aFrom + 1e-5), side = normalize(cross(way, vec3(.21, .1, .97))), up = cross(way, side);
      at = arc(aFrom, aCenter, node, t) + (side * cos(strand) + up * sin(strand)) * (.045 * sin(t * 3.1416) + position.x * .012);
      float beat = pow(.5 + .5 * sin((t - uTime * .28 + node * .37) * 6.2832), 10.);
      light = (.30 + beat * 1.5 + uBusy * .7) * smoothstep(0., .22, t) * step(t, grown * 1.1) * (1. + now.y);
      grain *= .75 + beat * .9;
    } else if (kind < 3.5) { at = aCenter; grain = size * (1. + now.y * .5); light = smoothstep(.45, 1., grown); vSoft = 1.; }
    else {
      // Faint tracks around everything, like the scale of an instrument.
      at = turned(position * size, uTime * .03 * (mod(node, 2.) < .5 ? 1. : -1.), aFrom.x, aFrom.y);
      light = .32; grain *= .7; now.x = 1.;
    }
    light *= mix(.13, 1., now.x);
    if (now.w > 0. && kind < 3.5) {
      // The front of it goes first, the rest is dragged behind.
      float k = clamp(now.w * 1.7 - more * .7, 0., 1.);
      // First it falls apart where it is, and then NOKTO draws in what is left of it.
      float crumb = smoothstep(0., .3, k) * (1. - smoothstep(.45, .9, k)), pulled = clamp((k - .2) / .8, 0., 1.);
      at += ((at - aCenter) * 1.5 + (vec3(fract(seed * 113.), fract(seed * 57.3), fract(seed * 211.9)) - .5) * .5 * step(kind, 1.5)) * crumb;
      k = pulled * pulled * (3. - 2. * pulled);
      at = drawnIn(at, aCenter, node, k);
      tone = mix(tone, uHot, k * .55); light *= (1. + k * 1.6) * (1. - smoothstep(.94, 1., k)); grain *= mix(1., .55, k);
      if (vSoft > .5) light *= 1. - k;
    }
    vec4 view = modelViewMatrix * vec4(at, 1.);
    gl_Position = projectionMatrix * view;
    gl_PointSize = max(1.4, grain * uPixels * projectionMatrix[1][1] / max(.1, -view.z));
    // Too small to draw at full strength further away.
    vShade = vec4(tone, light * (vSoft > .5 ? 1. : clamp(16. / -view.z / 1.6, .35, 1.)));
    if (light < .004) gl_Position = vec4(2., 2., 2., 1.);
  }`;
const DOT = /* glsl */ `${ISO} varying vec4 vShade; varying float vSoft;
  void main() {
    float far = length(gl_PointCoord - .5) * 2.;
    float shape = vSoft > .5 ? pow(max(0., 1. - far), 2.6) * .42 : iso();
    gl_FragColor = vec4(vShade.rgb, shape * vShade.a);
  }`;

const THREAD_VERTEX = /* glsl */ `${ARC}
  attribute vec3 aFrom, aColor; attribute vec2 aAt; varying vec4 vShade;
  void main() {
    vec4 now = stateOf(aAt.y);
    float beat = pow(.5 + .5 * sin((aAt.x - uTime * .28 + aAt.y * .37) * 6.2832), 10.);
    vShade = vec4(aColor, (.16 + beat * .35 + now.y * .25) * smoothstep(0., .25, aAt.x) * mix(.12, 1., now.x) * step(aAt.x, now.z * 1.05) * max(0., 1. - now.w * 4.));
    gl_Position = projectionMatrix * modelViewMatrix * vec4(arc(aFrom, position, aAt.y, aAt.x), 1.);
  }`;
const THREAD = "varying vec4 vShade; void main() { gl_FragColor = vShade; }";

/** Which way of drawnIn belongs to which body. */
const WAYS: Record<CoreKind, number> = { vortex: 0, liquid: 1, star: 2, tesseract: 3, iris: 4, atom: 5, shards: 6, contour: 7, neural: 8, eye: 4, slit: 6 };
/** Seconds on the way in: for a single memory, for each one of many, and for all of them together. */
const ALONE = 2.1, PULL = 1.7, ALL = 5.8;
/** Seconds in which many new memories grow, from the inner ones to the outer ones, and in which the field unfolds when it is opened. */
const GROWTH = 7, OPENING = 1.6;

type Props = { graph: MemoryGraph; recalled: string[]; calm: boolean; theme: Body; selected: string; onSelect: (id: string) => void; labels: RefObject<HTMLDivElement | null> };

/** One set for good: they are compiled once, in the first quiet seconds, and not when the field is opened. */
const uniforms = { uTime: { value: 0 }, uBusy: { value: 0 }, uPixels: { value: 1 }, uState: { value: null as THREE.Texture | null }, uStyle: { value: 0 }, uHot: { value: new THREE.Color() } };
const options = { uniforms, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending } as const;
const dotMaterial = new THREE.ShaderMaterial({ ...options, vertexShader: DOT_VERTEX, fragmentShader: DOT }), threadMaterial = new THREE.ShaderMaterial({ ...options, vertexShader: THREAD_VERTEX, fragmentShader: THREAD });
export const memoryMaterials = { dotMaterial, threadMaterial };

/** All dots and threads of the graph in two draw calls. */
function buildField(graph: MemoryGraph, seats: Seats, theme: Body) {
  const places = layout(graph, seats);
  const colors = memoryColors(graph);
  const nodes = graph.nodes.filter((node) => node.id !== "nokto" && places.has(node.id)).map((node, index) => {
    const { at, parent, depth } = places.get(node.id)!;
    return { id: node.id, index, at, from: places.get(parent)!.at, depth, source: node.kind === "place", color: new THREE.Color(colors.get(node.id)), size: node.kind === "place" ? 0.085 : 0.125 + Math.min(node.relationship_count, 8) * 0.011 };
  });
  const each = THREE.MathUtils.clamp(Math.floor(NODE_DOTS / (nodes.length || 1)), 40, 1500), flow = THREE.MathUtils.clamp(Math.floor(STREAM_DOTS / (nodes.length || 1)), 12, 260);
  const most = nodes.length * (each + flow + 2) + 3 * 420;
  const [position, center, from, color, look] = [3, 3, 3, 3, 4].map((size) => new Float32Array(most * size));
  let dots_ = 0;
  const add = (place: THREE.Vector3, at: THREE.Vector3, start: THREE.Vector3, tone: THREE.Color, size: number, kind: number, seed: number, node: number) => {
    const slot = 3 * dots_;
    position[slot] = place.x; position[slot + 1] = place.y; position[slot + 2] = place.z;
    center[slot] = at.x; center[slot + 1] = at.y; center[slot + 2] = at.z;
    from[slot] = start.x; from[slot + 1] = start.y; from[slot + 2] = start.z;
    color[slot] = tone.r; color[slot + 1] = tone.g; color[slot + 2] = tone.b;
    look[slot + dots_] = size; look[slot + dots_ + 1] = kind; look[slot + dots_ + 2] = seed; look[slot + dots_ + 3] = node;
    dots_ += 1;
  };
  const way = new THREE.Vector3();
  for (const { index, at, from: start, source, color: tone, size } of nodes) {
    const count = source ? each >> 1 : each;
    for (let dot = 0; dot < count; dot += 1) add(way.randomDirection(), at, start, tone, size, source ? SOURCE : ATOM, Math.random(), index);
    for (let dot = 0; dot < flow; dot += 1) add(way.randomDirection(), at, start, tone, 0, STREAM, Math.random(), index);
    add(way.set(0, 0, 0), at, start, tone, size * 7, GLOW, 0, index);
    // A family is surrounded by a wide, thin cloud of its color.
    if (!source && start.lengthSq() === 0) add(way, at.clone().multiplyScalar(1.12), start, tone.clone().multiplyScalar(0.32), 2.5, GLOW, 0, index);
  }
  const main = new THREE.Color(theme.a);
  for (const [ring, tilt, swing, radius] of [[0, 0.25, 0, 1.75], [1, 1.25, 0.9, 2.05], [2, 1.9, 2.1, 3.1]]) {
    for (let dot = 0; dot < 420; dot += 1) {
      const angle = (Math.floor(dot / 7) * 7 + (dot % 7) * 0.62) / 420 * Math.PI * 2;
      add(way.set(Math.cos(angle), 0, Math.sin(angle)), way, new THREE.Vector3(tilt, swing, 0), main, radius, ORBIT, dot / 420, ring);
    }
  }
  const dots = new THREE.BufferGeometry();
  for (const [name, values, size] of [["position", position, 3], ["aCenter", center, 3], ["aFrom", from, 3], ["aColor", color, 3], ["aLook", look, 4]] as const) dots.setAttribute(name, new THREE.BufferAttribute(values, size));
  dots.setDrawRange(0, dots_);

  const ends: number[] = [], starts: number[] = [], tones: number[] = [], along: number[] = [];
  const steps = 22;
  for (const { index, at, from: start, color: tone } of nodes) for (let step = 0; step < steps; step += 1) for (const t of [step / steps, (step + 1) / steps]) { ends.push(...at); starts.push(...start); tones.push(tone.r, tone.g, tone.b); along.push(t, index); }
  const threads = new THREE.BufferGeometry();
  for (const [name, values, size] of [["position", ends, 3], ["aFrom", starts, 3], ["aColor", tones, 3], ["aAt", along, 2]] as const) threads.setAttribute(name, new THREE.Float32BufferAttribute(values, size));
  const state = new THREE.DataTexture(new Float32Array(Math.max(3, nodes.length) * 4), Math.max(3, nodes.length), 1, THREE.RGBAFormat, THREE.FloatType);
  return { places, nodes, dots, threads, state, reach: nodes.reduce((far, { at }) => Math.max(far, at.length()), 2) };
}

/** The memory graph as atoms of light around the core. Name tags are page elements that follow their memory. */
export default function MemoryField({ graph: latest, recalled, calm, theme, selected, onSelect, labels }: Props) {
  const [hovered, setHovered] = useState("");
  const { camera, size, gl } = useThree();
  const controls = useThree((state) => state.controls) as unknown as (THREE.EventDispatcher<{ start: object }> & { target: THREE.Vector3 }) | null;
  const seats = useRef<Seats>(new Map());
  // What is forgotten stays on show until NOKTO has pulled it in.
  const [graph, setGraph] = useState(latest);
  const leaving = useRef<{ time: number; all: boolean; done: () => void; wait: Map<string, number>; eaten: Set<string> } | null>(null);
  const next = useRef(latest);
  next.current = latest;
  const chosen = useRef(selected);
  chosen.current = selected;
  useEffect(() => {
    if (leaving.current) return;
    const stay = new Set(latest.nodes.map((node) => node.id)), gone = graph.nodes.filter((node) => !stay.has(node.id));
    // The view stays with a forgotten memory until it is gone, so that its way into NOKTO can be seen.
    const settle = () => {
      // What comes back later grows anew.
      for (const { id } of gone) looks.current.delete(id);
      setGraph(next.current); if (gone.some(({ id }) => id === chosen.current)) onSelect("nokto"); };
    if (!gone.length || calm) { settle(); return; }
    const places = layout(graph, seats.current), all = gone.length > 2 && stay.size < 2;
    const reach = gone.map(({ id }) => places.get(id)?.at.length() ?? 0), near = Math.min(...reach), far = Math.max(near + 0.1, ...reach);
    leaving.current = {
      time: 0, all, eaten: new Set(), wait: new Map(gone.map(({ id }) => [id, all ? (((places.get(id)?.at.length() ?? near) - near) / (far - near)) * (ALL - PULL - 0.3) + Math.random() * 0.3 : 0])),
      done: () => {
        leaving.current = null;
        if (all) { feast.nova = 0.001; seats.current.clear(); }
        settle();
      },
    };
  }, [latest, graph, calm, onSelect]);
  useEffect(() => () => { feast.fill = 0; }, []);
  const used = useRef({ ids: new Set<string>(), until: 0 });
  useEffect(() => { used.current = { ids: new Set(recalled), until: performance.now() + 7000 }; }, [recalled]);
  /** What each memory looks like right now; a memory that is not in here yet has still to grow. */
  const looks = useRef(new Map<string, { lit: number; lift: number; grown: number; wait: number; time: number }>());
  const field = useMemo(() => buildField(graph, seats.current, theme), [graph, theme]);
  useEffect(() => () => { field.dots.dispose(); field.threads.dispose(); field.state.dispose(); }, [field]);
  /** How many memories have just arrived together. When there are many, they grow slowly and the view steps back for them. */
  const [grew, setGrew] = useState(0);
  const opened = useRef(false);
  const near = useMemo(() => (selected !== "nokto" && field.places.has(selected) ? related(field.places, selected) : null), [field, selected]);

  // The camera flies to the chosen memory, and back out when none is chosen. Dragging takes over at once.
  const flight = useRef<{ target: THREE.Vector3; from: THREE.Vector3 } | null>(null);
  const place = field.places.get(selected)?.at;
  const [x, y, z] = place ?? [0, 0, 0];
  useEffect(() => {
    const target = new THREE.Vector3(x, y, z);
    // A little from the side, so that NOKTO is seen next to the memory and not behind it.
    const from = target.lengthSq() ? target.clone().setY(target.y * 0.5).normalize().applyAxisAngle(new THREE.Vector3(0, 1, 0), -0.75).multiplyScalar(3.9).add(target).add(new THREE.Vector3(0, 0.45, 0))
      : camera.position.clone().normalize().multiplyScalar(THREE.MathUtils.clamp(field.reach * 3.2, 9, 17));
    flight.current = { target, from };
    // Only a new choice starts a flight, not a memory that arrives meanwhile.
  }, [x, y, z, camera, grew]);
  useEffect(() => {
    const stop = () => { flight.current = null; };
    controls?.addEventListener("start", stop);
    gl.domElement.addEventListener("wheel", stop, { passive: true });
    return () => { controls?.removeEventListener("start", stop); gl.domElement.removeEventListener("wheel", stop); };
  }, [controls, gl]);

  /** Measured once: asking the page for a width again and again would make it lay itself out in every frame. */
  const widths = useRef(new WeakMap<HTMLElement, number>());
  const reticle = useRef<THREE.Group>(null);
  const rings = useMemo(() => [[1.0, 1.008, 0, 6.283], [1.07, 1.1, 0, 1.0], [1.07, 1.1, 3.14, 1.0], [1.17, 1.178, 0.6, 4.2]].map(([inner, outer, start, length]) => new THREE.RingGeometry(inner, outer, 64, 1, start, length)), []);
  useEffect(() => () => rings.forEach((ring) => ring.dispose()), [rings]);
  const point = useMemo(() => new THREE.Vector3(), []);

  useFrame((frame, delta) => {
    const dt = Math.min(delta, 0.05);
    const ease = 1 - Math.exp(-dt * 7);
    uniforms.uTime.value = frame.clock.elapsedTime;
    uniforms.uPixels.value = gl.domElement.height / 2;
    uniforms.uState.value = field.state;
    uniforms.uBusy.value += ((voiceBus.mode === "thinking" ? 1 : 0) - uniforms.uBusy.value) * ease;
    uniforms.uStyle.value = WAYS[theme.core];
    uniforms.uHot.value.set(theme.hot);
    const values = field.state.image.data as Float32Array, { current: out } = leaving, clock = performance.now(), recall = used.current.until > clock ? used.current.ids : null;
    if (out) out.time += dt;
    const fresh = field.nodes.filter(({ id }) => !looks.current.has(id)), first = !opened.current;
    if (fresh.length) {
      const near = Math.min(...fresh.map(({ at }) => at.length())), many = !first && fresh.length > 14, span = first ? OPENING : many ? GROWTH : 0;
      for (const { id, at, depth, index } of fresh) looks.current.set(id, { lit: 1, lift: 0, grown: 0, time: many ? 2.6 : 1.5, wait: span ? ((at.length() - near) / Math.max(0.1, field.reach - near)) * span + Math.random() * 0.25 : (depth - 1) * 0.5 + (index % 12) * 0.05 });
      if (many) setGrew((count) => count + 1);
    }
    opened.current = true;
    for (const { id, index } of field.nodes) {
      const look = looks.current.get(id)!;
      if (look.wait > 0) look.wait -= dt; else look.grown = Math.min(1, look.grown + dt / look.time);
      look.lit += ((!near || near.has(id) || id === hovered ? 1 : 0) - look.lit) * ease;
      look.lift += ((id === selected ? 1 : id === hovered ? 0.6 : recall?.has(id) ? 0.9 + 0.3 * Math.sin(clock / 160) : 0) - look.lift) * ease;
      const wait = out?.wait.get(id), pull = out && wait !== undefined ? THREE.MathUtils.clamp((out.time - wait) / (out.all ? PULL : ALONE), 0, 1) : 0;
      if (out && pull > 0.86 && !out.eaten.has(id)) {
        out.eaten.add(id);
        if (out.all) { feast.fill = out.eaten.size / out.wait.size; feast.gulp = Math.min(0.8, feast.gulp + 0.12); } else feast.gulp = 1;
      }
      values.set([look.lit, look.lift, look.grown, pull], index * 4);
    }
    field.state.needsUpdate = true;
    if (out && out.time > (out.all ? ALL + 0.4 : ALONE + 0.2)) out.done();

    if (flight.current && controls) {
      const glide = 1 - Math.exp(-dt * 3);
      controls.target.lerp(flight.current.target, glide);
      camera.position.lerp(flight.current.from, glide);
      if (camera.position.distanceTo(flight.current.from) + controls.target.distanceTo(flight.current.target) < 0.02) flight.current = null;
    }
    if (reticle.current) {
      const aim = field.nodes.find(({ id }) => id === selected && !out?.wait.has(id));
      if (aim) reticle.current.position.copy(aim.at);
      const wanted = aim ? aim.size * 3.3 : 0.001;
      reticle.current.scale.setScalar(reticle.current.scale.x + (wanted - reticle.current.scale.x) * ease);
      reticle.current.visible = reticle.current.scale.x > 0.01;
      reticle.current.quaternion.copy(camera.quaternion);
      reticle.current.children.forEach((ring, index) => { ring.rotation.z += dt * [0, 0.9, 0.9, -0.5][index]; });
    }

    // Names of near memories come first. One that would cover another stays away.
    const shown: Array<{ element: HTMLElement; id: string; distance: number; x: number; y: number; important: boolean; opacity: number }> = [];
    for (const label of labels.current?.children ?? []) {
      const element = label as HTMLElement;
      const id = element.dataset.id ?? "", look = looks.current.get(id), at = field.places.get(id)?.at;
      if (!at || !look || out?.wait.has(id)) { element.style.opacity = "0"; continue; }
      const distance = point.copy(at).distanceTo(camera.position);
      point.project(camera);
      const important = id === selected || id === hovered;
      // The name of the chosen one stands outside its rings.
      const aside = id === selected && reticle.current ? (reticle.current.scale.x * 1.18 * camera.projectionMatrix.elements[5] * size.height) / 2 / distance : 0;
      shown.push({ element, id, distance, important, x: ((point.x + 1) / 2) * size.width + aside, y: ((1 - point.y) / 2) * size.height, opacity: point.z > 1 ? 0 : (important ? 1 : THREE.MathUtils.clamp(1.8 - distance / 8.5, 0, 0.85) * (0.12 + 0.88 * look.lit)) * look.grown });
    }
    const taken: Array<[number, number, number, number]> = [];
    for (const { element, important, x, y, opacity } of shown.sort((a, b) => Number(b.important) - Number(a.important) || a.distance - b.distance)) {
      const wide = widths.current.get(element) ?? element.offsetWidth;
      widths.current.set(element, wide);
      const box: [number, number, number, number] = [x + 12, y - 14, x + 28 + wide, y + 14];
      const free = important || !taken.some(([left, top, right, bottom]) => box[0] < right && box[2] > left && box[1] < bottom && box[3] > top);
      if (free && opacity > 0.05) taken.push(box);
      element.style.transform = `translate(${x}px, ${y}px)`;
      element.style.opacity = free ? String(opacity) : "0";
      element.style.pointerEvents = free && opacity > 0.05 ? "" : "none";
      element.style.zIndex = important ? "2" : "1";
    }
    gl.domElement.style.cursor = hovered ? "pointer" : "grab";
  });

  return (
    <>
      <lineSegments geometry={field.threads} material={threadMaterial} frustumCulled={false} raycast={() => undefined} />
      <points geometry={field.dots} material={dotMaterial} frustumCulled={false} raycast={() => undefined} />
      <group ref={reticle} scale={0.001}>{rings.map((ring, index) => <mesh key={index} geometry={ring} raycast={() => undefined}><meshBasicMaterial color={theme.hot} transparent opacity={index ? 0.6 : 0.25} depthWrite={false} side={THREE.DoubleSide} blending={THREE.AdditiveBlending} /></mesh>)}</group>
      {field.nodes.map(({ id, at, size: radius }) => (
        <mesh
          key={id} position={at} scale={radius * 1.9} visible={false}
          onClick={(event) => { event.stopPropagation(); if (event.delta < 6) onSelect(id === selected ? "nokto" : id); }}
          onPointerOver={(event) => { event.stopPropagation(); setHovered(id); }}
          onPointerOut={() => setHovered("")}
        ><sphereGeometry args={[1, 8, 6]} /></mesh>
      ))}
    </>
  );
}
