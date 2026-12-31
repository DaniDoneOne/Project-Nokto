import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import type { Backdrop as Kind, Body } from "../themes";
import { voiceBus } from "../hud/voiceBus";
import { ISO } from "./cubes";
import { origin } from "./places";
import { NOISE } from "./shaders";

const FAR = `gl_Position = vec4(position.xy, .9999, 1.);`;
/** Soft light is worked out on a tiny picture and stretched over the window. Nobody can see that, and it costs next to nothing. */
const SOFT: Partial<Record<Kind, string>> = {
  nebula: `vec3 p = vec3(vAt * vec2(2.4, 1.4), uTime * .018);
    vec3 bend = vec3(fbm(p + 3.), fbm(p + 11.), fbm(p + 23.));
    float gas = fbm(p * 1.3 + bend * 2.2), veil = fbm(p * 2.4 - bend * 1.6 + 40.);
    float thick = smoothstep(.36, .86, gas);
    c = uA * thick * .34 + uB * smoothstep(.40, .88, veil) * thick * .55 + uHot * pow(thick, 4.) * .14;`,
  aurora: `float x = vAt.x * 2.2;
    for (float i = 0.; i < 3.; i++) {
      float fold = noise(vec3(x * .9 + i * 7., uTime * .05, i)) + .35 * noise(vec3(x * 3.1, uTime * .12, i + 5.));
      float foot = -.30 + i * .26 + (fold - .6) * .62, up = vAt.y - foot;
      float curtain = smoothstep(-.02, .05, up) * exp(-up * (1.9 + i * .5)) * (.35 + .65 * noise(vec3(x * 11. + fold * 5., uTime * .22, i * 3.)));
      c += mix(uA, uB, clamp(up * 1.1 + i * .12, 0., 1.)) * curtain * (.30 - i * .06);
    }`,
};

function Soft({ kind, uniforms }: { kind: Kind; uniforms: ReturnType<typeof makeUniforms> }) {
  const parts = useMemo(() => {
    const target = new THREE.WebGLRenderTarget(288, 162, { type: THREE.HalfFloatType, depthBuffer: false });
    const sheet = new THREE.PlaneGeometry(2, 2), vertexShader = `varying vec2 vAt; void main() { vAt = position.xy; ${FAR} }`;
    const paint = new THREE.ShaderMaterial({ uniforms, vertexShader, depthTest: false, depthWrite: false, fragmentShader: `${NOISE} uniform float uTime; uniform vec3 uA, uB, uHot; varying vec2 vAt; void main() { vec3 c = vec3(0.); ${SOFT[kind]} gl_FragColor = vec4(c, 1.); }` });
    const show = new THREE.ShaderMaterial({ uniforms: { uMap: { value: target.texture } }, vertexShader, depthTest: false, depthWrite: false, transparent: true, blending: THREE.AdditiveBlending, fragmentShader: `uniform sampler2D uMap; varying vec2 vAt;
      void main() {
        vec3 c = texture2D(uMap, vAt * .5 + .5).rgb;
        // A little grain, because a dark gradient would show steps.
        c += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - .5) / 160.;
        float a = clamp(max(c.r, max(c.g, c.b)), 0.001, 1.); gl_FragColor = vec4(c / a, a);
      }` });
    const scene = new THREE.Scene().add(new THREE.Mesh(sheet, paint));
    (scene.children[0] as THREE.Mesh).frustumCulled = false;
    return { target, sheet, paint, show, scene, camera: new THREE.Camera() };
  }, [kind, uniforms]);
  useEffect(() => () => { for (const part of [parts.target, parts.sheet, parts.paint, parts.show]) part.dispose(); }, [parts]);
  const odd = useRef(false);
  useFrame(({ gl }) => {
    if ((odd.current = !odd.current)) return;
    gl.setRenderTarget(parts.target);
    gl.render(parts.scene, parts.camera);
    gl.setRenderTarget(null);
  });
  return <mesh geometry={parts.sheet} material={parts.show} frustumCulled={false} renderOrder={-10} raycast={() => undefined} />;
}

/** Everything else is points in one draw. `x`, `y`, `z` are random numbers of the point; each kind makes its own place out of them. */
const POINTS: Partial<Record<Kind, { count: number; place: string }>> = {
  dust: { count: 520, place: "p = vec3((x - .5) * 26. , (y - .5) * 15., z * -14. + 2.); p.xz = mat2(cos(uTime * .012), sin(uTime * .012), -sin(uTime * .012), cos(uTime * .012)) * p.xz; size = .05; light = .7;" },
  stars: { count: 1500, place: "float depth = fract(z - uTime * (.018 + y * .012)); p = vec3((x - .5) * 34., (fract(y * 57.3) - .5) * 20., -34. + depth * 40.); size = .035 + .05 * fract(x * 91.); light = smoothstep(0., .25, depth) * smoothstep(1., .85, depth) * (.6 + .6 * fract(y * 33.)); tone = step(.8, fract(x * 47.));" },
  rain: { count: 5200, place: `float column = floor(x * 96.), own = fract(column * .6180), row = floor(z * 54.), speed = 3. + own * 5., far = fract(column * .381);
      float fall = fract(own * 7. + uTime * speed / 54.), lag = fract(fall + row / 54.);
      p = vec3((column / 95. - .5) * 24., 7. - row * .27, -2.5 - far * 6.);
      light = pow(lag, 4.) * (1.7 - far * .9) * step(.25, fract(sin(row * 12.9 + column * 78.2 + floor(uTime * 3. + own * 9.)) * 43758.5)); tone = step(.985, lag); size = .1; p.xy += (vec2(fract(y * 13.), fract(y * 29.)) - .5) * .17;` },
};

function Points({ kind, uniforms }: { kind: Kind; uniforms: ReturnType<typeof makeUniforms> }) {
  const parts = useMemo(() => {
    const { count, place } = POINTS[kind]!;
    return {
      cloud: new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute(Array.from({ length: count * 3 }, () => Math.random()), 3)),
      material: new THREE.ShaderMaterial({ uniforms, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexShader: `uniform float uTime, uPixels; uniform vec3 uA, uB, uHot; uniform vec2 uLean; varying vec4 vShade;
        void main() {
          float x = position.x, y = position.y, z = position.z, size = .05, light = 1., tone = 0.; vec3 p;
          ${place}
          p.xy += uLean * vec2(-.35, -.2);
          vec4 view = modelViewMatrix * vec4(p, 1.);
          vShade = vec4(mix(uA, ${kind === "rain" ? "uHot" : "uB"}, tone), light);
          gl_Position = projectionMatrix * view;
          gl_PointSize = light < .01 ? 0. : max(1.2, size * uPixels * projectionMatrix[1][1] / max(.1, -view.z));
        }`, fragmentShader: `${ISO} varying vec4 vShade; void main() { gl_FragColor = vec4(vShade.rgb, vShade.a * iso() * .8); }` }),
    };
  }, [kind, uniforms]);
  useEffect(() => () => { parts.cloud.dispose(); parts.material.dispose(); }, [parts]);
  return <points geometry={parts.cloud} material={parts.material} frustumCulled={false} renderOrder={-9} raycast={() => undefined} />;
}

/** A floor of lines that runs to the horizon. */
function Grid({ uniforms }: { uniforms: ReturnType<typeof makeUniforms> }) {
  const parts = useMemo(() => ({
    sheet: new THREE.PlaneGeometry(90, 60).rotateX(-Math.PI / 2).translate(0, -3.4, -22),
    material: new THREE.ShaderMaterial({ uniforms, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexShader: "varying vec3 vAt; void main() { vAt = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }", fragmentShader: `uniform float uTime; uniform vec3 uA, uB; varying vec3 vAt;
      void main() {
        vec2 q = vec2(vAt.x, vAt.z + uTime * -.35) / 1.5, w = fwidth(q);
        vec2 lines = (1. - smoothstep(vec2(0.), vec2(1.4), abs(fract(q - .5) - .5) / w)) * (1. - smoothstep(.2, .7, w));
        float far = length(vAt.xz - vec2(0., 4.)), run = pow(.5 + .5 * sin(far * .5 - uTime * .9), 12.);
        gl_FragColor = vec4(mix(uA, uB, run), max(lines.x, lines.y) * (.20 + run * .35) * smoothstep(38., 8., far));
      }` }),
  }), [uniforms]);
  useEffect(() => () => { parts.sheet.dispose(); parts.material.dispose(); }, [parts]);
  return <mesh geometry={parts.sheet} material={parts.material} frustumCulled={false} renderOrder={-9} raycast={() => undefined} />;
}

const ACROSS = 66, DOWN = 32, CELL = 0.46;
/**
 * A wall of steel cubes behind everything, with light behind it. It is flat and dark, until a wave pushes the cubes out and
 * the light comes through between them: a slow one now and then, and rings around him while he speaks.
 */
function Wall({ uniforms, light }: { uniforms: ReturnType<typeof makeUniforms>; light: boolean }) {
  const parts = useMemo(() => ({
    // Without its back, which nobody sees.
    block: (() => { const box = new THREE.BoxGeometry(CELL, CELL, 1.6).translate(0, 0, -0.8); box.setIndex([...box.index!.array].slice(0, 30)); return box; })(),
    material: new THREE.ShaderMaterial({ uniforms, vertexShader: `uniform float uTime, uLevel; uniform vec3 uAt; uniform vec2 uLean; varying vec3 vN, vAt; varying vec2 vEdge; varying float vOut, vNear, vLuck;
      void main() {
        float id = float(gl_InstanceID); vec2 seat = (vec2(mod(id, ${ACROSS}.), floor(id / ${ACROSS}.)) - vec2(${ACROSS / 2 - 0.5}, ${DOWN / 2 - 0.5})) * ${CELL};
        vec2 him = uAt.xy * 2.05; float far = distance(seat, him); vLuck = fract(sin(dot(seat, vec2(12.9, 78.2))) * 43758.5);
        // The slow wave comes from a new side each time.
        float turn = uTime / 13., side = floor(turn) * 2.4, along = dot(seat, vec2(cos(side), sin(side))), front = fract(turn) * 52. - 26.;
        float slow = exp(-pow((along - front) / 1.7, 2.)), ring = pow(.5 + .5 * sin(far * 1.35 - uTime * 6.), 4.) * uLevel * exp(-far * .13);
        float swell = smoothstep(.45, 1.6, sin(seat.x * .9 + uTime * .11) * sin(seat.y * .8 - uTime * .09) + sin(dot(seat, vec2(.45, .62)) + uTime * .07));
        vOut = (slow * (.35 + .65 * vLuck) + ring * .9 + swell * .45 * vLuck) * .9;
        vNear = exp(-far * far / 26.); vN = normal; vAt = position; vEdge = position.xy / ${CELL} * 2.;
        vec3 p = vec3(seat, -9.6 + vOut) + position * vec3(vec2(position.z < -1. ? 1.01 : .965), 1.); // Wider at the back, so that no gap goes all the way through.
        p.xy -= uLean * vec2(.35, .2);
        // It turns with the view: in the memory field one flies around, and would come behind it.
        gl_Position = projectionMatrix * vec4(p.xy, p.z - 9., 1.);
      }`, fragmentShader: `uniform vec3 uA; uniform float uLevel; varying vec3 vN, vAt; varying vec2 vEdge; varying float vOut, vNear, vLuck;
      void main() {
        // On sides that are seen edge-on the depth can overshoot, which would give single bright pixels.
        vec3 c;
        if (vN.z > .5) {
          vec2 e = abs(vEdge); float rim = smoothstep(.86, .98, max(e.x, e.y)), bevel = smoothstep(.70, .98, vEdge.y) * .6 + smoothstep(.70, .98, -vEdge.x) * .3;
          c = mix(vec3(.018, .022, .030), uA * .10, .35) * (.38 + .30 * vLuck) * (.45 + 1.5 * vNear + 1.3 * vOut) + uA * (bevel * (.012 + .05 * vNear) + rim * vOut * .16);
        } else c = uA * exp(clamp(vAt.z, -1.6, 0.) * -1.1 - 1.9) * (.05 + 1.1 * vOut) * (.8 + .5 * vNear);
        gl_FragColor = vec4(c, 1.);
      }` }),
  }), [uniforms]);
  useEffect(() => () => { parts.block.dispose(); parts.material.dispose(); }, [parts]);
  // Drawn at half the size and at every second picture, or every fourth on a slow PC: it is dark and slow, and would otherwise be the most work of all.
  const picture = useMemo(() => {
    const target = new THREE.WebGLRenderTarget(2, 2, { samples: 4 }), sheet = new THREE.PlaneGeometry(2, 2);
    return { target, sheet, scene: new THREE.Scene(), show: new THREE.ShaderMaterial({ uniforms: { uMap: { value: target.texture } }, depthTest: false, depthWrite: false, vertexShader: `varying vec2 vAt; void main() { vAt = uv; ${FAR} }`, fragmentShader: "uniform sampler2D uMap; varying vec2 vAt; void main() { gl_FragColor = vec4(texture2D(uMap, vAt).rgb, 1.); }" }) };
  }, []);
  useEffect(() => () => { for (const part of [picture.target, picture.sheet, picture.show]) part.dispose(); }, [picture]);
  const now = useRef({ count: 0, slow: 0, look: -1 }).current;
  useFrame(({ gl, camera }, delta) => {
    const { target, scene } = picture, wide = Math.ceil(gl.domElement.width * 0.5), high = Math.ceil(gl.domElement.height * 0.5), resized = target.width !== wide || target.height !== high;
    now.slow += (Math.min(delta, 0.1) - now.slow) * 0.05;
    now.count += 1;
    // The light way it is a picture: made once, and again when its size or color changes.
    const look = uniforms.uA.value.getHex();
    if (light ? now.look === look && now.count > 3 && !resized : now.count % (now.slow > 0.025 ? 4 : 2) && !resized) return;
    now.look = look;
    if (resized) target.setSize(wide, high);
    gl.setRenderTarget(target);
    gl.render(scene, camera);
    gl.setRenderTarget(null);
  });
  const cubes = useMemo(() => { const all = new THREE.InstancedBufferGeometry(); all.setIndex(parts.block.index); for (const name of ["position", "normal"]) all.setAttribute(name, parts.block.attributes[name]); all.instanceCount = ACROSS * DOWN; return all; }, [parts]);
  useEffect(() => { const wall = new THREE.Mesh(cubes, parts.material); wall.frustumCulled = false; picture.scene.add(wall); return () => { picture.scene.remove(wall); }; }, [picture, cubes, parts]);
  return <mesh geometry={picture.sheet} material={picture.show} frustumCulled={false} renderOrder={-20} raycast={() => undefined} />;
}

const makeUniforms = () => ({ uAt: { value: origin.at }, uLevel: { value: 0 }, uTime: { value: 0 }, uPixels: { value: 1 }, uA: { value: new THREE.Color() }, uB: { value: new THREE.Color() }, uHot: { value: new THREE.Color() }, uLean: { value: new THREE.Vector2() } });

/** What is behind everything. */
export default function Backdrop({ kind, colors, calm, light = false }: { kind: Kind; colors: Omit<Body, "core">; calm: boolean; light?: boolean }) {
  const uniforms = useMemo(makeUniforms, []);
  useEffect(() => { uniforms.uA.value.set(colors.a); uniforms.uB.value.set(colors.b); uniforms.uHot.value.set(colors.hot); }, [uniforms, colors]);
  useFrame(({ pointer, gl }, delta) => {
    const dt = Math.min(delta, 0.05);
    uniforms.uTime.value += dt * (calm ? 0.25 : 1);
    uniforms.uPixels.value = gl.domElement.height / 2;
    uniforms.uLevel.value += ((voiceBus.mode === "speaking" ? voiceBus.level : 0) - uniforms.uLevel.value) * (1 - Math.exp(-dt * 7));
    uniforms.uLean.value.lerp(pointer, 1 - Math.exp(-dt * 2));
  });
  return <>
    {SOFT[kind] && <Soft key={kind} kind={kind} uniforms={uniforms} />}
    {kind === "wall" && <Wall uniforms={uniforms} light={light} />}
    {kind === "grid" && <Grid uniforms={uniforms} />}
    {kind !== "empty" && kind !== "wall" && <Points key={`${kind} points`} kind={POINTS[kind] ? kind : "dust"} uniforms={uniforms} />}
  </>;
}
