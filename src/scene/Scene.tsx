import { OrbitControls } from "@react-three/drei";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { memo, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { due, isSoftware, light as lightly, pace } from "../pace";
import type { RefObject } from "react";
import * as THREE from "three";
import type { MemoryGraph } from "../api";
import type { Backdrop as BackdropKind, Body } from "../themes";
import type { Who } from "../hud/duo";
import { rivalBus, voiceBus } from "../hud/voiceBus";
import { usePresence } from "../ui/usePresence";
import Backdrop from "./Backdrop";
import Core, { warm } from "./Core";
import { bodyMaterials, eyeCell, makeUniforms } from "./shaders";
import type { Motion } from "./Core";
import { feast, origin, places, spots, whenBorn } from "./places";
import { isEye, loadEye, loadFigures } from "./cubesLoad";
import type { HoloSpec } from "../hologram";
import Hologram, { prepare } from "./Hologram";
import type { HologramProps, Spin } from "./Hologram";
import MemoryField, { memoryMaterials } from "./MemoryField";

type Mode = "home" | "wall" | "memory" | "hologram" | "board";
const CAMERA = new THREE.Vector3(0, 0, 9);

type BeingProps = { who: Who; mode: Mode; look: Body; calm: boolean; shift: number; company: boolean; leaving?: boolean; onCore?: () => void };
const smooth = (value: number) => { const t = THREE.MathUtils.clamp(value, 0, 1); return t * t * (3 - 2 * t); };
/** A move shorter than this is a drift in one piece; for a longer one the body goes over there part by part. */
const STEP = 0.5;

/**
 * One mind and where it is: in the middle, beside the other one, or small in a corner when the view needs the room. With
 * nothing to do it looks for a new place now and then. To get there it
 * dissolves, the side that faces the goal first, and each part takes its place in the new body at once.
 */
function Being({ who, mode, look, calm, shift, company, leaving = false, onCore }: BeingProps) {
  const group = useRef<THREE.Group>(null);
  const { camera, gl } = useThree();
  const bus = who === "rival" ? rivalBus : voiceBus;
  const motion = useRef<Motion>({ trip: 1, way: new THREE.Vector3(), shrink: 1 }).current;
  const now = useRef({ target: new THREE.Vector3(), rest: new THREE.Vector3(), way: new THREE.Vector3(), aside: 0, roam: new THREE.Vector3(), next: 9, scale: 0.02, time: 1.3, ready: false }).current;
  useFrame((state, delta) => {
    if (!group.current) return;
    const dt = Math.min(delta, 0.05);
    const { target, roam, rest, way } = now, { position } = group.current;
    const height = 2 * CAMERA.z * Math.tan(THREE.MathUtils.degToRad(19));
    const width = height * (state.size.width / state.size.height);
    const fit = Math.min(1, width / 6);
    const rival = who === "rival";
    const beside = shift < 0;
    // An open window leaves two of them only a part of the width.
    let scale = (company ? (beside ? 0.48 : 0.66) : 0.92) * fit;
    let reach = 0;
    if (mode === "home") { target.set((shift + (company ? (beside ? (rival ? 0.09 : -0.19) : rival ? 0.19 : -0.19) : 0)) * width, height * (company ? 0.05 : 0.085), 0); reach = 1; }
    else if (mode === "wall") { target.set(width / 2 - (rival ? 1.55 : 0.62), -height / 2 + 0.62, 0); scale = rival ? 0.17 : 0.2; }
    else if (mode === "memory") { target.set(rival ? -width * 0.24 : 0, rival ? height * 0.3 : 0, 0); scale = rival ? 0.2 : 0.42; }
    else if (mode === "board") { target.set(-width * 0.415, rival ? -height * 0.2 : height * 0.06, 0); scale = (rival ? 0.15 : 0.19) * fit; }
    else { target.set(-width * 0.33, height * (company ? (rival ? -0.24 : 0.16) : 0.04), 0); scale = (company ? 0.24 : 0.3) * fit; }
    if (leaving) target.set(width * 0.85, height * 0.5, 0);
    else {
      // Somewhere new now and then, but never while someone talks: the words are read beside him.
      now.next -= dt;
      if (bus.mode !== "idle" || calm) now.next = Math.max(now.next, 6);
      if (now.next < 0) {
        now.next = 13 + Math.random() * 12;
        roam.set((Math.random() * 2 - 1) * width * (company ? (beside ? 0.02 : 0.07) : 0.2), (Math.random() * 2 - 1) * height * 0.07, (Math.random() * 2 - 1) * 0.8);
      }
      target.addScaledVector(roam, calm ? 0 : reach);
    }
    if (!now.ready) {
      now.ready = true;
      rest.copy(target);
      now.scale = scale;
      // The second one comes in from outside.
      if (rival) { motion.way.set(width * 0.75, height * 0.45, -3); motion.shrink = 1; motion.trip = 0; now.time = 2.1; }
    }
    // He is in the new place at once, and what he is made of follows part by part.
    if (motion.trip >= 1 && rest.distanceTo(target) > STEP) {
      motion.way.subVectors(rest, target);
      motion.shrink = now.scale / scale;
      motion.trip = 0;
      now.time = 1.25 + Math.min(0.95, motion.way.length() * 0.2);
      rest.copy(target);
      now.scale = scale;
    }
    // When he is wanted somewhere else before he has arrived, he hurries.
    if (motion.trip < 1) motion.trip = Math.min(1, motion.trip + (dt / now.time) * (rest.distanceTo(target) > STEP ? 2.4 : 1));
    else {
      const slow = 1 - Math.exp(-dt * 3);
      rest.lerp(target, slow);
      now.scale += (scale - now.scale) * slow;
    }
    // In place he floats, in one piece.
    const clock = state.clock.elapsedTime + (rival ? 40 : 0), float = calm ? 0.3 : 1;
    position.set(rest.x + Math.sin(clock * 0.43) * 0.05 * float * now.scale, rest.y + Math.sin(clock * 0.71) * 0.09 * float * now.scale, rest.z);
    group.current.scale.setScalar(now.scale);

    spots[who].copy(position);
    if (!rival) {
      origin.at.copy(position);
      origin.r = 1.42 * now.scale;
      origin.scatter = mode === "hologram" && motion.trip >= 1 ? 0 : 1;
      // The list of memories covers the right side, so the middle of the view moves left.
      now.aside += ((mode === "memory" ? 0.13 : 0) - now.aside) * (1 - Math.exp(-dt * 3.4));
      const { width: wide, height: high } = state.size;
      // The view trembles with him.
      const quake = feast.quake * high * 0.02, jolt = () => (Math.random() - 0.5) * quake;
      if (now.aside > 0.001 || quake) (camera as THREE.PerspectiveCamera).setViewOffset(wide, high, wide * now.aside + jolt(), jolt(), wide, high); else if ((camera as THREE.PerspectiveCamera).view?.enabled) (camera as THREE.PerspectiveCamera).clearViewOffset();
    }
    if (!rival && mode !== "memory") {
      camera.position.lerp(CAMERA, 1 - Math.exp(-dt * 3.4));
      camera.lookAt(0, 0, 0);
    }
    way.copy(position).addScaledVector(motion.way, motion.trip < 1 ? 1 - THREE.MathUtils.smoothstep(motion.trip, 0.1, 0.9) : 0).project(camera);
    Object.assign(places[who], { x: (way.x + 1) / 2 * state.size.width, y: (1 - way.y) / 2 * state.size.height, r: ((look.core === "slit" ? 1.8 : 1.5) * now.scale / height) * state.size.height });
    // Before the body itself, which draws the journey that is decided here.
  }, -1);
  return (
    <group ref={group}>
      <Core look={look} calm={calm} compact={lightly.get()} bus={bus} rival={who === "rival"} motion={motion} />
      {onCore && <mesh
        visible={false}
        onClick={(event) => { event.stopPropagation(); onCore(); }}
        onPointerOver={() => { gl.domElement.style.cursor = "pointer"; }}
        onPointerOut={() => { gl.domElement.style.cursor = ""; }}
      ><sphereGeometry args={[1.7, 16, 12]} /></mesh>}
    </group>
  );
}

/**
 * Compiles NOKTO's body before he is shown, so that he comes together in one smooth move, and in the quiet seconds after
 * that everything else. Windows takes long for it, and must not do it while something moves.
 */
function Warm({ body, rivalBody, light, onReady }: { body: Body; rivalBody: Body; light: boolean; onReady: () => void }) {
  const { gl, camera, scene } = useThree();
  const first = useRef(body), second = useRef(rivalBody);
  second.current = rivalBody;
  // The materials are kept, so that the programs stay ready for the real ones.
  const ready = (look: Body) => Promise.all([warm(Object.values(bodyMaterials(look.core, makeUniforms(look), light)), gl, camera, scene), isEye(look.core) && loadEye(look.core, eyeCell(light))]);
  const rest = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
  useEffect(() => {
    let left = false;
    void (async () => {
      await Promise.race([ready(first.current), new Promise((resolve) => setTimeout(resolve, 5000))]);
      if (left) return;
      onReady();
      // Nothing else until he stands there, and then one thing after the other.
      await new Promise<void>((resolve) => { whenBorn(resolve); });
      await rest(2500);
      await loadFigures();
      for (const next of [() => warm(Object.values(memoryMaterials), gl, camera, scene), () => prepare(gl, camera, scene), () => ready(second.current)]) { await rest(1200); if (left) return; await next(); }
    })();
    return () => { left = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return null;
}

/** Draws at the pace of src/pace.ts instead of as often as the screen can. */
export function Drive({ paused, onSlow }: { paused: boolean; onSlow?: () => void }) {
  const advance = useThree((state) => state.advance), gl = useThree((state) => state.gl);
  // Asking whether a program is all right makes the window wait for the graphics driver.
  useLayoutEffect(() => { gl.debug.checkShaderErrors = localStorage.getItem("nokto.debug") !== null; }, [gl]);
  useEffect(() => {
    const context = gl.getContext(), info = context.getExtension("WEBGL_debug_renderer_info");
    if (info && isSoftware(String(context.getParameter(info.UNMASKED_RENDERER_WEBGL)))) onSlow?.();
  }, [gl, onSlow]);
  useEffect(() => {
    if (paused) return;
    let frame = requestAnimationFrame(function loop(time) { if (due(time)) advance(time / 1000); frame = requestAnimationFrame(loop); });
    return () => cancelAnimationFrame(frame);
  }, [paused, advance]);
  return null;
}

const QUALITY = "nokto.pace";
/** What this PC could keep up with last time. After two weeks it gets a new chance. */
const savedQuality = () => { try { const { value, at } = JSON.parse(localStorage.getItem(QUALITY) ?? ""); return Date.now() - at < 12e8 && value >= 0.4 && value <= 1 ? value as number : 1; } catch { return 1; } };
/**
 * On a slow PC everything is drawn the light way. If that is not enough, or not needed, fewer pixels when this PC cannot keep up. Changing them costs a jerk of its own, so it is only done after the start, when
 * most pictures of two seconds came late, and it is remembered for the next start.
 */
function Pace({ quality, light, onQuality, onSlow }: { quality: number; light: boolean; onQuality: (quality: number) => void; onSlow?: () => void }) {
  const now = useRef({ rest: 8, times: [] as number[] }).current;
  useFrame((_, dt) => {
    if ((now.rest -= dt) > 0) return;
    // Fewer pictures on purpose say nothing about this PC.
    if (pace.resting) { now.times = []; return; }
    now.times.push(dt);
    if (now.times.length < 90) return;
    const middle = now.times.sort((a, b) => a - b)[45];
    now.times = [];
    if (middle < (light ? 1 / 24 : 1 / 42) || quality <= (light ? 0.4 : 0.5)) return;
    // Far too slow, or already with fewer pixels: that is not a matter of pixels.
    if (!light && onSlow && (middle > 1 / 30 || quality < 0.8)) { now.rest = 8; onSlow(); return; }
    now.rest = 3;
    const next = Math.max(0.4, quality - 0.14);
    try { localStorage.setItem(QUALITY, JSON.stringify({ value: next, at: Date.now() })); } catch { /* then it is found again next time */ }
    onQuality(next);
  });
  return null;
}

/** Points of light look the same with a few pixels less than a 1440p screen has, and the graphics card has a third less to fill. */
const PIXELS = 2_500_000, FEW_PIXELS = 900_000;
const sharpness = (light: boolean) => Math.min(window.devicePixelRatio, 1.75, Math.sqrt((light ? FEW_PIXELS : PIXELS) / (window.innerWidth * window.innerHeight)));

type Props = {
  mode: Mode; body: Body; rivalBody: Body; backdrop: BackdropKind; calm: boolean; paused: boolean;
  /** Called once when this PC turns out to be too slow. */
  onSlow?: () => void;
  /** Moves the core sideways, as a share of the window width, to make room for an open panel. */
  shift: number;
  onCore: () => void;
  graph: MemoryGraph; /** Memories that he has just used for an answer. */ recalled: string[]; selected: string; onSelect: (id: string) => void; labels: RefObject<HTMLDivElement | null>;
  hologram: HoloSpec | null; building: boolean;
  /** The second AI is in the room. */
  rival: boolean;
} & Pick<HologramProps, "apart" | "look" | "onPart" | "onPick" | "onReady">;

/** Memoized: the captions and meters around it change many times a second, and none of that concerns the 3D view. */
export default memo(function Scene({ mode, body, rivalBody, backdrop, calm, paused, onSlow, shift, onCore, graph, recalled, selected, onSelect, labels, hologram, building, rival, apart, look, onPart, onPick, onReady }: Props) {
  const spin = useRef<Spin>({ x: 0.2, y: -0.6, zoom: 1, idle: 9 });
  const [quality, setQuality] = useState(savedQuality), [warmed, setWarmed] = useState(false), onWarm = useCallback(() => setWarmed(true), []);
  useEffect(() => { if (hologram) spin.current = { x: 0.2, y: -0.6, zoom: 1, idle: 9 }; }, [hologram]);
  const turning = mode === "hologram";
  // Long enough for the dots to flow back into the projector.
  const projected = usePresence(turning ? true : null, 1300);
  const second = usePresence(rival ? true : null, 1800);
  // He stays where he is until everything that he projected is back in him.
  const place: Mode = mode === "home" && projected.shown ? "hologram" : mode;
  const light = lightly.use();
  const [sharp, setSharp] = useState(() => sharpness(light));
  useEffect(() => { const measure = () => setSharp(sharpness(light)); measure(); window.addEventListener("resize", measure); return () => window.removeEventListener("resize", measure); }, [light]);
  return (
    <div
      className="scene" data-turning={turning || undefined}
      onPointerMove={(event) => {
        if (!turning || !(event.buttons & 1)) return;
        spin.current.idle = 0;
        spin.current.y += event.movementX * 0.008;
        spin.current.x = THREE.MathUtils.clamp(spin.current.x + event.movementY * 0.006, -1.3, 1.3);
      }}
      onWheel={(event) => { if (turning) spin.current.zoom = THREE.MathUtils.clamp(spin.current.zoom * Math.exp(event.deltaY * -0.001), 0.5, 2.4); }}
    >
      <Canvas key={light ? "light" : "full"} camera={{ position: [0, 0, CAMERA.z], fov: 38 }} dpr={sharp * quality} shadows={false} frameloop="never" gl={{ antialias: !light, powerPreference: "high-performance" }}>
        <Drive paused={paused} onSlow={light ? undefined : onSlow} />
        <Pace quality={quality} light={light} onQuality={setQuality} onSlow={onSlow} />
        <Backdrop kind={backdrop} colors={body} calm={calm} light={light} />
        <Warm body={body} rivalBody={rivalBody} light={light} onReady={onWarm} />
        {warmed && <Being who="nokto" mode={place} look={body} calm={calm} shift={shift} company={rival} onCore={onCore} />}
        {second.shown && <Being who="rival" mode={place} look={rivalBody} calm={calm} shift={shift} company leaving={second.leaving} />}
        {mode === "memory" && <>
          <MemoryField recalled={recalled} calm={calm} graph={graph} theme={body} selected={selected} onSelect={onSelect} labels={labels} />
          <OrbitControls makeDefault enableDamping dampingFactor={0.07} enablePan={false} minDistance={2} maxDistance={18} autoRotate={!calm && selected === "nokto"} autoRotateSpeed={0.5} />
        </>}
        {projected.shown && <Hologram spec={hologram} body={body} busy={building} apart={apart} look={look} spin={spin} calm={calm} onPart={onPart} onPick={onPick} onReady={onReady} />}
      </Canvas>
    </div>
  );
});
