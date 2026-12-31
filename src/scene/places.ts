import * as THREE from "three";
import type { Who } from "../hud/duo";

/** Where each mind is on screen, in CSS pixels: its centre and its reach. The scene writes, the speech bubbles read. */
export const places: Record<Who, { x: number; y: number; r: number }> = { nokto: { x: 0, y: 0, r: 0 }, rival: { x: 0, y: 0, r: 0 } };
/** The same inside the scene. */
export const spots: Record<Who, THREE.Vector3> = { nokto: new THREE.Vector3(), rival: new THREE.Vector3() };
/** Whom each of them looks at: the user, which is where the mouse is, or the other one while they talk to each other. */
export const gaze: Record<Who, "user" | "other"> = { nokto: "user", rival: "user" };
/** The moment when NOKTO stands there for the first time. Everything that comes out of him waits for it. */
export const birth = { done: false, then: new Set<() => void>() };
export const born = () => { if (birth.done) return; birth.done = true; for (const go of birth.then) go(); birth.then.clear(); };
/** Tells when NOKTO stands there. If the graphics card never gets that far, the window must still be usable. */
export function whenBorn(go: () => void) {
  if (birth.done) { go(); return () => undefined; }
  const timer = setTimeout(born, 9000);
  birth.then.add(go);
  return () => { clearTimeout(timer); birth.then.delete(go); };
}
/** The same for NOKTO inside the scene. Holograms come out of him, once he is in one piece. */
export const origin = { at: new THREE.Vector3(), r: 0.4, scatter: 1 };
/**
 * What happens to him when memories are forgotten. The memory field writes, his body reads. `fill` grows from 0 to 1 while
 * all of them are pulled in, `gulp` jumps up when one arrives, `nova` counts the seconds since he began to burst (0 when he does not), `quake`
 * shakes the view.
 */
export const feast = { fill: 0, gulp: 0, nova: 0, quake: 0 };
/** Seconds from the burst until he stands there again. */
export const NOVA = { squeeze: 0.55, burst: 0.95, hang: 1.5, gather: 1.5, rebuild: 1.2 };
export const NOVA_SECONDS = NOVA.squeeze + NOVA.burst + NOVA.hang + NOVA.gather + NOVA.rebuild;
