import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import * as THREE from "three";
import { mergeGeometries, mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { voiceBus } from "../hud/voiceBus";
import type { VoiceBus } from "../hud/voiceBus";
import type { Body, CoreKind } from "../themes";
import { eyeOf, isEye, loadEye, randomFigure, seatsOf } from "./cubesLoad";
import { impact } from "../fx/impact";
import { flow } from "../fx/flow";
import { HOLE_CELL, HOLE_REACH, bodyMaterials, drive, eyeCell, glowTexture, makeUniforms, ringMaterial, ringTexture } from "./shaders";
import type { CoreUniforms } from "./shaders";
import { NOVA, NOVA_SECONDS, born, feast, gaze, places, spots } from "./places";
import { HOME, randomShape } from "./shapes";
import type { Shape } from "./shapes";

const scratch = new THREE.Vector3(), second = new THREE.Vector3();
/** Small repeatable random numbers, so a core looks the same every time it is built. */
const randomizer = (seed: number) => () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };

/** Evenly spread directions over a sphere. */
function directions(count: number) {
  const golden = Math.PI * (3 - Math.sqrt(5));
  return Array.from({ length: count }, (_, index) => {
    const y = 1 - (index / (count - 1)) * 2;
    const radius = Math.sqrt(1 - y * y);
    return new THREE.Vector3(Math.cos(golden * index) * radius, y, Math.sin(golden * index) * radius);
  });
}

function shellGeometry(count: number, radius: number, thickness = 0.05) {
  const random = randomizer(11);
  const points = directions(count).map((direction) => direction.multiplyScalar(radius + (random() - 0.5) * thickness));
  const geometry = new THREE.BufferGeometry().setFromPoints(points);
  geometry.setAttribute("aSeed", new THREE.Float32BufferAttribute(points.map(() => random()), 1));
  return geometry;
}

/** A web of nodes through the volume, each joined to its nearest neighbours. */
function webGeometry(count: number, radius: number) {
  const random = randomizer(29);
  const nodes = directions(count).map((direction) => direction.multiplyScalar(radius * (0.42 + 0.58 * Math.cbrt(random()))));
  const position: number[] = [], along: number[] = [], seeds: number[] = [];
  nodes.forEach((node, index) => {
    const near = nodes.map((other, otherIndex) => ({ other, otherIndex, distance: node.distanceToSquared(other) }))
      .filter((item) => item.otherIndex > index).sort((a, b) => a.distance - b.distance).slice(0, 3);
    for (const { other } of near) {
      const seed = random();
      position.push(...node, ...other);
      along.push(0, 1);
      seeds.push(seed, seed);
    }
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute("aAlong", new THREE.Float32BufferAttribute(along, 1));
  geometry.setAttribute("aSeed", new THREE.Float32BufferAttribute(seeds, 1));
  return geometry;
}

function contourGeometry(loops: number, radius: number) {
  const position: number[] = [];
  const steps = 140;
  for (let loop = 1; loop < loops; loop += 1) {
    const angle = (loop / loops) * Math.PI;
    for (let step = 0; step < steps; step += 1) {
      for (const at of [step, step + 1]) {
        const turn = (at / steps) * Math.PI * 2;
        position.push(Math.sin(angle) * Math.cos(turn) * radius, Math.cos(angle) * radius, Math.sin(angle) * Math.sin(turn) * radius);
      }
    }
  }
  return new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute(position, 3)) as THREE.BufferGeometry;
}

type Arc = [inner: number, outer: number, start: number, length: number];
const arcs = (parts: Arc[]) => mergeGeometries(parts.map(([inner, outer, start, length]) => new THREE.RingGeometry(inner, outer, Math.max(6, Math.round(length * 26)), 1, start, length)))!;
const ticks = (count: number, radius: number, length: number) => arcs(Array.from({ length: count }, (_, index): Arc => [radius, radius + (index % 6 ? length : length * 2.1), (index / count) * Math.PI * 2, 0.012]));

/** Rings on three axes, like a gimbal. They spin up while NOKTO thinks. */
function Rings({ uniforms, compact }: { uniforms: CoreUniforms; compact: boolean }) {
  const refs = useRef<Array<THREE.Group | null>>([]);
  const rings = useMemo(() => [
    { tilt: [1.25, 0.15, 0], speed: 0.16, parts: [{ geometry: arcs([[1.925, 1.95, 0, 2.3], [1.925, 1.95, 2.7, 1.1], [1.925, 1.95, 4.2, 1.6]]), second: false, strength: 0.75 }, { geometry: ticks(90, 2.02, 0.035), second: false, strength: 0.4 }] },
    { tilt: [0.35, 1.05, 0.2], speed: -0.23, parts: [{ geometry: arcs([[1.78, 1.795, 0, 6.28]]), second: false, strength: 0.4 }, { geometry: arcs([[1.77, 1.808, 0.4, 0.42], [1.77, 1.808, 3.5, 0.42]]), second: true, strength: 0.95 }] },
    { tilt: [-0.75, -0.5, 0.6], speed: 0.11, parts: [{ geometry: arcs([[2.22, 2.232, 0, 4.6]]), second: false, strength: 0.45 }, { geometry: arcs([[2.205, 2.247, 4.7, 0.16], [2.205, 2.247, 4.95, 0.16], [2.205, 2.247, 5.2, 0.16]]), second: true, strength: 0.8 }] },
  ].slice(0, compact ? 2 : 3).map((ring) => ({ ...ring, parts: ring.parts.map((part) => ({ geometry: part.geometry, material: ringMaterial(uniforms, part.second, part.strength) })) })), [uniforms, compact]);
  useFrame((_, dt) => refs.current.forEach((group, index) => { if (group) group.rotation.z += Math.min(dt, 0.05) * rings[index].speed * (1 + uniforms.uThink.value * 9 + uniforms.uSpeak.value * 1.5); }));
  return rings.map((ring, index) => (
    <group key={index} rotation={ring.tilt as [number, number, number]}>
      <group ref={(group) => { refs.current[index] = group; }}>
        {ring.parts.map((part, partIndex) => <mesh key={partIndex} geometry={part.geometry} material={part.material} />)}
      </group>
    </group>
  ));
}

type PartProps = { uniforms: CoreUniforms; compact: boolean; kind: CoreKind };
/** Geometry and materials of one body, given back to the graphics card when another body takes over. */
function useParts<T extends Record<string, THREE.BufferGeometry>>({ uniforms, compact, kind }: PartProps, make: () => T): { [Name in keyof T]: T[Name] } & { paint: Record<string, THREE.ShaderMaterial> } {
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const [shapes, paint] = useMemo(() => [make(), bodyMaterials(kind, uniforms, compact) as unknown as Record<string, THREE.ShaderMaterial>] as const, [uniforms, compact, kind]);
  useEffect(() => () => { for (const part of [...Object.values(shapes), ...Object.values(paint)]) part.dispose(); }, [shapes, paint]);
  return { ...shapes, paint };
}
/** Bodies that are not made of points travel as dust. */
const dust = (compact: boolean, count: number, radius: number, thickness: number) => ({ dust: shellGeometry(compact ? Math.round(count * 0.3) : count, radius, thickness) });

function Neural(props: PartProps) {
  const { uniforms, compact } = props;
  const parts = useParts(props, () => ({
    shell: shellGeometry(compact ? 1500 : 5200, 1.42),
    web: webGeometry(compact ? 150 : 420, 1.3),
  }));
  return <><points geometry={parts.shell} material={parts.paint.material} frustumCulled={false} /><lineSegments geometry={parts.web} material={parts.paint.web} /></>;
}

/** Bodies that are nothing but particles. What they look like is in shaders.ts. */
function Particles(props: PartProps) {
  const { uniforms, compact } = props;
  const parts = useParts(props, () => ({ cloud: shellGeometry(compact ? 2600 : 11000, 1.42) }));
  return <points geometry={parts.cloud} material={parts.paint.material} frustumCulled={false} />;
}

/** A surface that is drawn once where he was and once where he is going. */
const twice = (shape: THREE.BufferGeometry) => copies(shape, 2, {});

/** The hole and its disk are one flat picture that always faces you. Dust falls towards it. */
function Hole(props: PartProps) {
  const { uniforms, compact } = props;
  const parts = useParts(props, () => {
    // One grain in the middle of each cell. The disk is wide and low, so the corners stay empty.
    const step = HOLE_CELL * (compact ? 2 : 1), cells = Math.floor(HOLE_REACH / step), grid: number[] = [];
    for (let x = -cells; x < cells; x += 1) for (let y = -cells; y < cells; y += 1) if (Math.hypot(x, y * 1.45) < cells) grid.push((x + 0.5) * step, (y + 0.5) * step, 0);
    return { sheet: twice(new THREE.PlaneGeometry(1, 1)), grains: new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute(grid, 3)) as THREE.BufferGeometry, cloud: shellGeometry(compact ? 1400 : 7000, 1.42) };
  });
  return <><mesh geometry={parts.sheet} material={parts.paint.hole} frustumCulled={false} /><points geometry={parts.grains} material={parts.paint.grains} frustumCulled={false} renderOrder={1} /><points geometry={parts.cloud} material={parts.paint.material} frustumCulled={false} renderOrder={1} /></>;
}

/** A ball whose triangles share their corners, so each corner is worked out once instead of six times. */
const ball = (radius: number, detail: number) => {
  const geometry = new THREE.IcosahedronGeometry(radius, detail);
  geometry.deleteAttribute("uv");
  geometry.deleteAttribute("normal");
  return mergeVertices(geometry, 1e-4);
};
/** Copies of one shape in a single draw, each with numbers of its own. */
function copies(shape: THREE.BufferGeometry, count: number, values: Record<string, [size: number, value: (index: number) => number[]]>) {
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.instanceCount = count;
  geometry.setIndex(shape.index);
  for (const [name, attribute] of Object.entries(shape.attributes)) geometry.setAttribute(name, attribute);
  for (const [name, [size, value]] of Object.entries(values)) geometry.setAttribute(name, new THREE.InstancedBufferAttribute(Float32Array.from(Array.from({ length: count }, (_, index) => value(index)).flat()), size));
  return geometry;
}

function Liquid(props: PartProps) {
  const { compact } = props;
  const parts = useParts(props, () => ({
    outer: twice(ball(1.36, compact ? 24 : 56)),
    inner: twice(ball(0.78, compact ? 14 : 30)),
    grains: mergeGeometries([shellGeometry(compact ? 3600 : 17000, 1.36, 0), shellGeometry(compact ? 900 : 4200, 0.78, 0)])!,
  }));
  return <><mesh geometry={parts.outer} material={parts.paint.outer} frustumCulled={false} /><mesh geometry={parts.inner} material={parts.paint.inner} frustumCulled={false} /><points geometry={parts.grains} material={parts.paint.grains} frustumCulled={false} /></>;
}

function Contour(props: PartProps) {
  const { uniforms, compact } = props;
  const parts = useParts(props, () => ({ lines: contourGeometry(compact ? 22 : 46, 1.5), ...dust(compact, 3600, 1.5, 0.05) }));
  return <><lineSegments geometry={parts.lines} material={parts.paint.material} /><points geometry={parts.dust} material={parts.paint.dustMaterial} frustumCulled={false} /></>;
}

/** 0 to 1, the same for the same number. */
const noise = (value: number) => { const wild = Math.sin(value) * 43758.5; return wild - Math.floor(wild); };

function Shards(props: PartProps) {
  const { uniforms, compact } = props;
  const ghosts = useRef<THREE.Group>(null);
  const parts = useParts(props, () => {
    const random = randomizer(5), reach = compact ? 1.5 : 1, count = compact ? 90 : 210, around = directions(count);
    return {
      plates: copies(new THREE.CylinderGeometry(0.148 * reach, 0.12 * reach, 0.035, 6).rotateX(Math.PI / 2), count, { aDir: [3, (index) => around[index].toArray()], aSeed: [1, () => [random()]], aSize: [1, () => [0.75 + random() * 0.5]] }),
      ...dust(compact, 5200, 1.3, 0.4),
    };
  });
  useFrame(() => { if (ghosts.current) ghosts.current.visible = uniforms.uGlitch.value > 0; });
  return <>
    <mesh geometry={parts.plates} material={parts.paint.material} frustumCulled={false} />
    <group ref={ghosts}><mesh geometry={parts.plates} material={parts.paint.cyan} frustumCulled={false} /><mesh geometry={parts.plates} material={parts.paint.red} frustumCulled={false} /></group>
    <points geometry={parts.dust} material={parts.paint.dustMaterial} frustumCulled={false} />
  </>;
}

/** The two eyes: solid cubes that hide each other, so they are drawn like any solid thing. */
function Eye(props: PartProps) {
  const { compact } = props, who = props.kind === "slit" ? "slit" : "eye", { paint } = useParts(props, () => ({}));
  const [cubes, setCubes] = useState(() => eyeOf(who, eyeCell(compact)));
  useEffect(() => { let left = false; void loadEye(who, eyeCell(compact)).then(() => { if (!left) setCubes(eyeOf(who, eyeCell(compact))); }); return () => { left = true; }; }, [who, compact]);
  return cubes ? <points geometry={cubes} material={paint.material} frustumCulled={false} /> : null;
}

type Kind = {
  Part: (props: PartProps) => ReactNode;
  /** Whether the gimbal rings suit it. */
  rings: boolean;
  /** Its surface has to stay closed, so it only takes shapes with a skin. */
  skin?: boolean;
  /** Meant to be seen from the front. */
  front?: boolean;
  /** It looks at the pointer. */
  looks?: boolean;
  /** How large the bright heart is. */
  heart: number;
};
const KINDS: Record<CoreKind, Kind> = {
  neural: { Part: Neural, rings: true, heart: 1 }, liquid: { Part: Liquid, rings: true, skin: true, heart: 1 }, contour: { Part: Contour, rings: true, skin: true, heart: 1 }, shards: { Part: Shards, rings: true, heart: 1 },
  atom: { Part: Particles, rings: false, heart: 0.75 }, vortex: { Part: Hole, rings: false, front: true, heart: 0 }, tesseract: { Part: Particles, rings: false, heart: 0.6 }, iris: { Part: Particles, rings: false, front: true, heart: 0.35 }, star: { Part: Particles, rings: false, heart: 1.25 },
  eye: { Part: Eye, rings: false, front: true, looks: true, heart: 0.8 }, slit: { Part: Eye, rings: false, front: true, looks: true, heart: 0.7 },
};

const SPECK = new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute([0, 0, 0], 3));
/** Has materials compiled in the background. What is shown with them later appears without a pause. */
export async function warm(materials: THREE.ShaderMaterial[], gl: THREE.WebGLRenderer, camera: THREE.Camera, scene: THREE.Scene) {
  const waiting = new THREE.Group();
  for (const material of materials) waiting.add(material.vertexShader.includes("gl_PointSize") ? new THREE.Points(SPECK, material) : new THREE.Mesh(SPECK, material));
  await gl.compileAsync(waiting, camera, scene).catch(() => undefined);
  // The driver finishes a program only when it is used, so each one draws a single pixel out of sight.
  const target = new THREE.WebGLRenderTarget(2, 2), before = gl.getRenderTarget();
  gl.setRenderTarget(target); gl.render(waiting as unknown as THREE.Scene, camera); gl.setRenderTarget(before);
  target.dispose();
}

/**
 * On the way somewhere: `trip` goes from 0 to 1, `way` leads from the new place back to the old one in the space of the scene,
 * `shrink` is the old size measured by the new one.
 */
export type Motion = { trip: number; way: THREE.Vector3; shrink: number };

const tilt = new THREE.Euler(), ray = new THREE.Vector3(), ahead = new THREE.Vector3(), toEye = new THREE.Vector3(), facing = new THREE.Matrix4();
/** Turns an eye so that it looks at the mouse, which floats a little in front of it, or at the other mind. */
function aimAt(out: THREE.Quaternion, { camera, size }: { camera: THREE.Camera; size: { left: number; top: number; width: number; height: number } }, from: THREE.Vector3, scale: number, who: "nokto" | "rival") {
  toEye.subVectors(camera.position, from).normalize();
  if (gaze[who] === "other") ray.copy(spots[who === "rival" ? "nokto" : "rival"]);
  else if (flow.pointer.x < -9000) ray.copy(camera.position);
  else {
    camera.getWorldDirection(ahead);
    ray.set(((flow.pointer.x - size.left) / size.width) * 2 - 1, 1 - ((flow.pointer.y - size.top) / size.height) * 2, 0.5).unproject(camera).sub(camera.position).normalize();
    const deep = second.subVectors(from, camera.position).dot(ahead) - 3 * scale;
    ray.multiplyScalar(deep / ray.dot(ahead)).add(camera.position);
  }
  ray.sub(from).normalize();
  // Never so far that its lens could not be seen any more.
  const most = gaze[who] === "other" ? 1.15 : 1.05, off = ray.angleTo(toEye);
  if (off > most) ray.lerp(toEye, 1 - most / off).normalize();
  out.setFromRotationMatrix(facing.lookAt(ray, second.set(0, 0, 0), camera.up));
}

/** A mind's body. It reads the voice signal itself, so talking never re-renders React. */
export default function Core({ look, calm, compact = false, bus = voiceBus, rival = false, motion }: { look: Body; calm: boolean; compact?: boolean; bus?: VoiceBus; rival?: boolean; motion?: Motion }) {
  const body = useRef<THREE.Group>(null);
  const glow = useRef<THREE.Sprite>(null);
  const heart = useRef<THREE.Sprite>(null);
  const rings = useRef<THREE.Group>(null);
  const shock = useRef<THREE.Sprite>(null);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const uniforms = useMemo(() => makeUniforms(look), []);
  const texture = useMemo(glowTexture, []);
  const wave = useMemo(ringTexture, []);
  useEffect(() => () => { texture.dispose(); wave.dispose(); }, [texture, wave]);
  const height = useThree((state) => state.size.height * state.viewport.dpr);
  // The body on show. A new one takes over when the old one has come apart and the graphics card is ready for it.
  const [core, setCore] = useState(look.core);
  const kind = KINDS[core];
  const { gl, camera, scene } = useThree();
  const ready = useRef(true);
  useEffect(() => {
    if (look.core === core) { ready.current = true; return; }
    ready.current = false;
    const paint = Object.values(bodyMaterials(look.core, uniforms, compact));
    let left = false;
    void Promise.all([warm(paint, gl, camera, scene), isEye(look.core) && loadEye(look.core, eyeCell(compact))]).then(() => { if (!left) ready.current = true; });
    // They are let go only after the real ones have taken over the compiled programs.
    return () => { left = true; window.setTimeout(() => { for (const material of paint) material.dispose(); }, 2000); };
  }, [look.core, core, gl, camera, scene, uniforms, compact]);
  const life = useRef({ next: 9 + Math.random() * 9, shape: HOME as Shape, thinking: false, arrive: 1, away: false, shock: 1, flash: 0, glitch: { next: 0, end: 0, power: 0 }, part: 0, turn: new THREE.Quaternion(), aim: new THREE.Quaternion(), spin: 0, hold: 0, /** The first time he takes longer, and waits until the pictures come evenly. */ first: !rival && Boolean(motion), even: 0, waited: 0 });
  useEffect(() => { uniforms.uPixels.value = height; }, [height, uniforms]);
  // A new body builds itself out of a cloud.
  useEffect(() => {
    const now = life.current;
    now.arrive = 1; now.part = 0; now.shape = HOME;
    uniforms.uFromA.value.set(...HOME.a); uniforms.uToA.value.set(...HOME.a);
    uniforms.uMorph.value = 1;
  }, [core, uniforms]);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    drive(uniforms, look, dt, calm, bus, rival);
    const { uTime, uLevel, uThink, uListen, uMorph, uMood, uTint, uHot, uA, uScatter, uWay, uTrip, uShrink } = uniforms;
    const now = life.current, clock = state.clock.elapsedTime;
    if (now.first && now.arrive === 1 && now.even < 5 && now.waited < 1.6) { now.waited += delta; now.even = delta < 0.036 ? now.even + 1 : 0; }
    else now.arrive = Math.max(0, now.arrive - dt / (now.first ? 2.9 : rival ? 2.4 : 1.3));
    // Another look: he dissolves into a cloud, and the cloud becomes the other body.
    if (look.core !== core) { now.part = Math.min(1, now.part + dt / 0.75); if (now.part >= 1 && ready.current) { ready.current = false; setCore(look.core); } }
    uScatter.value = Math.max(now.arrive, now.part);
    // Then, and only then, a ring of light runs out when he is whole again.
    if (uScatter.value > 0.8) now.away = true; else if (now.away && uScatter.value < 0.25) { now.away = false; now.shock = 0; now.flash = 0.7; if (now.first) { now.first = false; born(); } }

    // ---- he has swallowed all memories: squeezed to a point, thrown apart, trembling, and back
    const { uNova } = uniforms;
    // For a moment after the blow time almost stands still.
    if (!rival && motion && feast.nova) { feast.nova += dt * (now.hold > 0 ? 0.05 : 1); now.hold -= dt; }
    const since = !rival && motion && feast.nova ? feast.nova : -1;
    if (since >= 0) {
      const smooth = (from: number, length: number) => { const t = THREE.MathUtils.clamp((since - from) / length, 0, 1); return t * t * (3 - 2 * t); };
      const { squeeze, burst, hang, gather, rebuild } = NOVA, thrown = squeeze + burst, back = thrown + hang;
      const out = since < squeeze ? 0 : 1 - (1 - Math.min(1, (since - squeeze) / burst)) ** 3;
      const home = THREE.MathUtils.clamp((since - back) / gather, 0, 1) ** 2.4;
      const shake = smooth(thrown - 0.1, hang) * (1 - home);
      uNova.value.set(out * (1 + 0.06 * smooth(thrown, hang)) * (1 - home), since < squeeze ? since / squeeze * 0.25 : shake, since < squeeze ? smooth(0, squeeze) : home > 0.98 ? 1 - smooth(back + gather, rebuild) : 0);
      uScatter.value = Math.max(uScatter.value, since < back + gather ? smooth(0, squeeze * 0.8) : 1 - smooth(back + gather, rebuild));
      if (since >= squeeze && now.shock >= 1 && since < squeeze + 0.1) { now.shock = 0; now.flash = 2.6; now.hold = 0.15; if (!calm) impact(state.gl.domElement, places.nokto.x, places.nokto.y); }
      feast.quake = since < squeeze ? since / squeeze * 0.35 : since < thrown ? 1 - (since - squeeze) / burst : shake * 0.22;
      feast.fill *= Math.exp(-dt * 5);
      if (since > NOVA_SECONDS) { feast.nova = 0; feast.quake = 0; uNova.value.set(0, 0, 0); }
    } else if (!rival && motion) { feast.quake = feast.fill * 0.16; uNova.value.set(0, feast.fill * 0.10, 0); }
    if (!rival && motion) feast.gulp *= Math.exp(-dt * 3.2);
    const gulp = rival || !motion ? 0 : feast.gulp;
    now.flash *= Math.exp(-dt * 3.4);
    now.shock = Math.min(1, now.shock + dt / (since >= 0 ? 1.25 : 0.8));

    // ---- which shape: himself most of the time, now and then something new, and one after the other while he thinks
    const thinking = bus.mode === "thinking";
    uMorph.value = Math.min(1, uMorph.value + dt / (thinking ? 1.1 : 2.2));
    now.next -= dt;
    let shape = now.shape;
    // An open microphone alone does not keep him from it, a voice does.
    if (calm || bus.mode === "speaking" || (bus.mode === "listening" && bus.level > 0.12)) { shape = HOME; now.next = Math.max(now.next, 8); }
    else if (thinking) { if (now.next < 0 || !now.thinking) { shape = kind.looks ? randomFigure(now.shape) : randomShape(now.shape, kind.skin); now.next = kind.looks ? 3.8 : 2; } }
    else if (now.thinking) { shape = HOME; now.next = 15; }
    else if (now.next < 0) {
      shape = now.shape !== HOME ? HOME : kind.looks ? randomFigure(HOME) : randomShape(HOME, kind.skin);
      now.next = shape === HOME ? 15 + Math.random() * 15 : 7;
    }
    now.thinking = thinking;
    if (shape !== now.shape && uMorph.value > 0.6) {
      uniforms.uFromA.value.copy(uniforms.uToA.value); uniforms.uFromB.value.copy(uniforms.uToB.value);
      uniforms.uSeatsA.value = uniforms.uSeatsB.value; uniforms.uSeatsB.value = seatsOf(shape);
      uniforms.uToA.value.set(...shape.a); uniforms.uToB.value.set(...shape.b);
      uMorph.value = 0;
      now.shape = shape;
    }

    // ---- the second mind keeps his form, but his signal is bad: in bursts, and hardly ever clean while he thinks
    const { uGlitch, uTick } = uniforms, { glitch } = now;
    if (rival && !calm) {
      if (clock > glitch.next) {
        glitch.power = thinking ? 0.7 + Math.random() * 0.8 : 0.4 + Math.random() * 0.6;
        glitch.end = clock + (thinking ? 0.25 + Math.random() * 0.5 : 0.12 + Math.random() * 0.35);
        glitch.next = glitch.end + (thinking ? 0.05 + Math.random() * 0.2 : bus.mode === "speaking" ? 0.35 + Math.random() * 1.1 : 0.7 + Math.random() * 1.6);
      }
      uTick.value = Math.floor(clock * (thinking ? 26 : 18)) % 97;
      // While he is moved or written, the signal hardly ever holds.
      uGlitch.value = (motion?.trip ?? 1) < 1 || uScatter.value > 0.05 ? (noise(uTick.value) > 0.6 ? 0.7 : 0.12) : clock < glitch.end ? glitch.power : 0.1;
    } else uGlitch.value = 0;

    if (body.current) {
      body.current.scale.setScalar(1 + gulp * 0.16 + (rival || !motion ? 0 : feast.fill * 0.4));
      // Flat shapes sway, so that they never turn their thin edge to you. Round ones may spin.
      if (kind.looks) {
        now.spin += dt * (calm ? 0.1 : 0.55);
        if (now.shape === HOME) aimAt(now.aim, state, body.current.getWorldPosition(scratch), body.current.getWorldScale(second).x, rival ? "rival" : "nokto");
        else now.aim.setFromEuler(tilt.set(0.16, now.shape.flat ? Math.sin(uTime.value * 0.8) * 0.55 : now.spin, 0)).premultiply(state.camera.quaternion);
        body.current.quaternion.slerp(now.aim, 1 - Math.exp(-dt * (now.shape !== HOME ? 5 : gaze[rival ? "rival" : "nokto"] === "other" ? 4 : 9)));
      } else {
        // Flat shapes sway, so that they never turn their thin edge to you. Round ones may spin.
        if (now.shape === HOME ? kind.front : now.shape.flat) body.current.rotation.y += (Math.round(body.current.rotation.y / (Math.PI * 2)) * Math.PI * 2 + Math.sin(uTime.value * 0.3) * 0.4 - body.current.rotation.y) * Math.min(1, dt * 1.6);
        else body.current.rotation.y += dt * (calm ? 0.05 : 0.07 + uThink.value * 0.5);
        body.current.rotation.x += (-state.pointer.y * 0.22 - body.current.rotation.x) * Math.min(1, dt * 2.5);
        body.current.rotation.z += (state.pointer.x * -0.1 - body.current.rotation.z) * Math.min(1, dt * 2.5);
      }

      uTrip.value = motion?.trip ?? 1;
      if (motion && motion.trip < 1) { uShrink.value = motion.shrink; body.current.getWorldQuaternion(now.turn).invert(); uWay.value.copy(motion.way).divideScalar(body.current.parent!.getWorldScale(scratch).x * body.current.scale.x || 1).applyQuaternion(now.turn); }
    }
    // The heart goes ahead of the body, small and quiet. Rings close in the old place and open in the new one.
    const trip = motion?.trip ?? 1, moving = trip < 1, going = THREE.MathUtils.smoothstep(trip, 0.1, 0.9), calmly = moving ? 1 - 0.55 * Math.sin(trip * Math.PI) : 1;
    if (moving) scratch.copy(motion!.way).divideScalar(body.current?.parent?.getWorldScale(second).x || 1); else scratch.set(0, 0, 0);
    heart.current?.position.copy(scratch).multiplyScalar(1 - going);
    // The light of an eye stands right behind its lens, or the body would hide it.
    if (kind.looks && body.current) heart.current?.position.add(second.set(0, 0, 0.92 * (now.shape === HOME ? uMorph.value : 1 - uMorph.value)).applyQuaternion(body.current.quaternion)); glow.current?.position.copy(scratch).multiplyScalar(1 - going);
    if (rings.current) rings.current.position.copy(scratch).multiplyScalar(trip < 0.5 ? 1 : 0);
    const beat = 0.5 + 0.5 * Math.sin(uTime.value * 1.7), whole = 1 - uScatter.value;
    // Without a body around it, the heart is smaller.
    const home = now.shape === HOME ? uMorph.value : 1 - uMorph.value;
    if (glow.current) {
      glow.current.scale.setScalar((5.4 + uLevel.value * 2.6 + uThink.value * 0.8 * beat) * (1 + gulp * 0.3 + now.flash * 0.9));
      glow.current.material.color.copy(uA.value).lerp(uMood.value, uTint.value);
      glow.current.material.opacity = Math.min(1, (0.34 + uLevel.value * 0.4) * (0.4 + 0.6 * whole) + gulp * 0.25 + now.flash * 0.35) * calmly;
    }
    if (heart.current) {
      heart.current.scale.setScalar((1.15 + beat * 0.12 + uLevel.value * 1.3 - uListen.value * 0.2) * (0.6 + 0.4 * home) * (1 + uTint.value * 0.35) * THREE.MathUtils.lerp(Math.max(0.7, kind.heart), kind.heart, home * whole) * (1 - uNova.value.x) + now.flash * 1.5 + gulp * kind.heart * 0.7 + 0.001);
      if (moving) heart.current.scale.multiplyScalar(calmly);
      heart.current.material.color.copy(uHot.value).lerp(uMood.value, Math.min(1, uTint.value * 1.15));
      heart.current.material.opacity = (0.75 + uLevel.value * 0.25) * (uGlitch.value > 0.2 ? 0.45 + 0.55 * noise(uTick.value) : 1);
    }
    if (shock.current) {
      const t = now.shock, reach = since >= 0 ? 26 : 5.5;
      shock.current.visible = t < 1;
      shock.current.scale.setScalar(0.4 + reach * (1 - (1 - t) ** 2.2));
      shock.current.material.opacity = (1 - t) ** 1.6 * (since >= 0 ? 1 : 0.4);
      shock.current.material.color.copy(uA.value).lerp(uHot.value, 0.45);
    }
    // The rings close around the heart before he leaves.
    if (rings.current) { const open = Math.min(whole, moving ? Math.max(0, Math.abs(trip - 0.5) * 2.6 - 0.3) : 1), size = moving && trip < 0.5 ? motion!.shrink : 1; rings.current.visible = open > 0.01; rings.current.scale.setScalar(Math.max(0.001, open * open * (3 - 2 * open)) * size); }
  });

  const sprite = { map: texture, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending };
  return (
    <group>
      <sprite ref={glow} renderOrder={-1}><spriteMaterial {...sprite} depthTest={false} /></sprite>
      <group ref={body}>
        <kind.Part key={core} uniforms={uniforms} compact={compact} kind={core} />
      </group>
      <sprite ref={heart} renderOrder={1}><spriteMaterial {...sprite} depthTest={!kind.looks} /></sprite>
      <sprite ref={shock} renderOrder={4} visible={false}><spriteMaterial {...sprite} map={wave} depthTest={false} /></sprite>
      {kind.rings && <group ref={rings}><Rings uniforms={uniforms} compact={compact} /></group>}
    </group>
  );
}
