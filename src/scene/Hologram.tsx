import { useFrame, useThree } from "@react-three/fiber";
import type { ThreeEvent } from "@react-three/fiber";
import { useEffect, useMemo, useRef, useState } from "react";
import type { RefObject } from "react";
import * as THREE from "three";
import type { HoloLook, HoloSpec } from "../hologram";
import type { Body } from "../themes";
import { disposeHologram } from "./hologramGeometry";
import type { BuiltHologram, Cloud, Surface } from "./hologramGeometry";
import { loadHologram } from "./hologramLoad";
import { origin } from "./places";
import { CUBE, ISO, STUDIO, TUMBLE } from "./cubes";
import { NOISE } from "./shaders";
import { light as lightly, pace } from "../pace";
import { FORM, HOME, randomShape } from "./shapes";
import type { Shape } from "./shapes";

export type Spin = { x: number; y: number; zoom: number; idle: number };

/** Dots that fly about while nothing is ready. */
const FREE_DOTS = 60_000;
/** How many of the dots this PC draws smoothly. Found out while the first hologram is shown, and kept for the next ones. */
let share = lightly.get() ? 0.35 : 1;

/** The object on the projector, for the pictures that the AI gets of it. */
export const onShow: { built: BuiltHologram | null } = { built: null };

/** All dots together: how far out of NOKTO, and how far from their places. Kept from one object to the next. */
type Flow = { build: number; loose: number; /** How much of their own color free dots keep. */ hue: number; shape: Shape; next: number; figure: ReturnType<typeof makeFigure> };
/** The shapes that free dots are flying through. */
const makeFigure = () => ({ uFromA: { value: new THREE.Vector4() }, uFromB: { value: new THREE.Vector4() }, uToA: { value: new THREE.Vector4() }, uToB: { value: new THREE.Vector4() }, uMorph: { value: 1 } });
function newFlow(): Flow {
  const shape = randomShape(), figure = makeFigure();
  for (const [slot, values] of [["uFromA", shape.a], ["uToA", shape.a], ["uFromB", shape.b], ["uToB", shape.b]] as const) figure[slot].value.fromArray(values);
  return { build: 0, loose: 1, hue: 0, shape, next: 2.6, figure };
}

const CUTS = { half: 1, quarter: 2, split: 3 };
const color = (value = "#000000") => new THREE.Color(value);
/** Shared by everything that one object is drawn with. */
const makeShared = ({ fit, bottom, top, size, parts }: BuiltHologram, gap: number, spec: HoloSpec | null) => ({
  uTime: { value: 0 }, uLive: { value: 1 }, uBuild: { value: 0 }, uLoose: { value: 0 }, uHue: { value: 0 }, uFrom: { value: new THREE.Vector4(0, 0, 0, 1) }, uHome: { value: new THREE.Vector4(0, 0, 0, 1) },
  uSpan: { value: new THREE.Vector2(bottom, Math.max(0.01, top - bottom)) }, uSolid: { value: 0 }, uLight: { value: 0 }, uHot: { value: new THREE.Color() }, uGlow: { value: new THREE.Color() },
  uTone: { value: [new THREE.Color(), new THREE.Color(), new THREE.Color()] },
  uFit: { value: fit }, uGap: { value: gap }, uFine: { value: gap }, uCoarse: { value: 0 }, uPixels: { value: 1 },
  /** For each part: where it is and how much it is lit, and how it was dragged and how much it is dimmed, then how it is turned: axis and angle, and around which point. */
  uParts: { value: new THREE.DataTexture(new Float32Array(parts.length * 16), parts.length, 4, THREE.RGBAFormat, THREE.FloatType) },
  /** Which opening, and how far two halves stand apart. */
  uOpen: { value: new THREE.Vector2(spec?.cut ? CUTS[spec.cut] : 0, size.x * 0.24) },
  /** The two minds are made of polished metal. */
  uMetal: { value: spec?.built ? 1 : 0 },
  uOld: { value: color(spec?.recolor?.from) }, uNew: { value: color(spec?.recolor?.to) }, uSwap: { value: spec?.recolor ? 1 : 0 },
});

/** What both the dots and the surfaces need to know about a spot on the object. */
const HEAD = /* glsl */ `${STUDIO}
  uniform float uMetal, uTime, uLive, uBuild, uLoose, uHue, uSolid, uLight, uSwap, uGap, uFine, uPixels, uCoarse;
  uniform vec3 uHot, uGlow, uOld, uNew, uTone[3]; uniform vec2 uSpan, uOpen; uniform vec4 uHome, uFrom;
  float height(float y) { return clamp((y - uSpan.x) / uSpan.y, 0., 1.); }
  // The lowest dots leave NOKTO first. The last ones arrive when uBuild is 1.
  float wait(float y) { return .45 * height(y); }
  // 1 while a dot flies free, 0 in its place. The object loosens from the top and grows from the ground.
  float freed(float y, float luck) { float l = clamp(uLoose * 1.8 - .8 * (1. - mix(luck, height(y), .65)), 0., 1.); return l * l * (3. - 2. * l); }
  // Where the object is cut open. Below 0 there is nothing.
  float kept(vec3 at, float whole) {
    if (whole > .5 || uOpen.x < .5 || uOpen.x > 2.5) return 1.;
    return uOpen.x < 1.5 ? -at.z : max(-at.z, -at.x);
  }
  vec3 swapped(vec3 c, float whole) {
    if (uSwap < .5 || whole > .5) return c;
    // Colors that point the same way as the old one take on the new one, and stay as light or dark as they were.
    vec3 grey = vec3(dot(c, vec3(.333))), old = uOld - dot(uOld, vec3(.333)), lean = c - grey;
    float strong = length(lean) / (max(max(c.r, c.g), c.b) + .02);
    float same = length(old) > .04 ? smoothstep(.78, .92, dot(normalize(lean + 1e-5), normalize(old))) * smoothstep(.10, .25, strong) : (1. - smoothstep(.06, .16, distance(c, uOld)));
    float light = max(max(c.r, c.g), c.b) / max(.06, max(max(uOld.r, uOld.g), uOld.b));
    return mix(c, uNew * clamp(light, 0., 1.6), same);
  }
  // The object in daylight, as screen values, with the light of NOKTO on the side that faces him.
  vec3 daylight(vec3 base, vec3 n, vec3 eye, vec3 glow, vec3 at) {
    vec3 sun = normalize(vec3(.45, .8, .55)), him = normalize(uFrom.xyz - at);
    float shine = pow(max(dot(reflect(-sun, n), eye), 0.), 28.);
    vec3 light = mix(vec3(.26, .28, .32), vec3(.52, .55, .60), .5 + .5 * n.y) + vec3(.80, .77, .72) * max(dot(n, sun), 0.) + uGlow * .75 * max(dot(n, him), 0.);
    if (uMetal > .5) light = light * .62 + studio(n, eye) * .9;
    return pow(clamp(base * light + shine * .14 + glow + uGlow * .035 * max(dot(n, him), 0.), 0., 1.), vec3(1. / 2.2));
  }`;

/** The surface itself. Under the dots it is invisible and only hides the far side; as a solid object it is all there is. */
const BODY_VERTEX = /* glsl */ `${HEAD}
  uniform mat4 uFit; uniform float uWhole; uniform mat3 uMapTurn;
  #ifdef PAINTED
  attribute vec3 color;
  #endif
  varying vec3 vAt, vPaint, vNormal2, vView; varying vec2 vSpot; varying float vSide;
  void main() {
    vAt = (uFit * vec4(position, 1.)).xyz; vSpot = vec2(0.); vPaint = vec3(1.); vSide = sign(vAt.x);
    #ifdef MAPPED
    vSpot = (uMapTurn * vec3(uv, 1.)).xy;
    #endif
    #ifdef PAINTED
    vPaint = color;
    #endif
    vNormal2 = normalMatrix * normal;
    vec3 p = position;
    // Two halves stand apart. The step is in the units of the model.
    if (uWhole < .5 && uOpen.x > 2.5) p.x += vSide * uOpen.y / uFit[0][0];
    vec4 view = modelViewMatrix * vec4(p, 1.);
    vView = view.xyz;
    gl_Position = projectionMatrix * view;
  }`;
const BODY_HEAD = /* glsl */ `${HEAD}
  uniform float uWhole, uLift, uDim, uOpacity, uCut, uWears, uVeil; uniform vec3 uColor, uEmissive; uniform sampler2D uMap, uEmissiveMap;
  varying vec3 vAt, vPaint, vNormal2, vView; varying vec2 vSpot; varying float vSide;
  vec4 paint() {
    vec4 c = vec4((uWears > .5 ? uTone[int(uWears - .5)] : uColor) * vPaint, 1.);
    #ifdef TEXTURED
    c *= texture2D(uMap, vSpot);
    #endif
    return vec4(swapped(c.rgb, uWhole), c.a);
  }
  // How much of this spot has arrived. Less than nothing where the object ends.
  float arrived(float alpha) {
    if (alpha < uCut || kept(vAt, uWhole) < 0.) return -1.;
    // A triangle across the gap between two halves would be a thread.
    if (uWhole < .5 && uOpen.x > 2.5 && abs(vSide) < .99) return -1.;
    return min(smoothstep(.38, .55, uBuild - wait(vAt.y)), 1. - smoothstep(0., .12, freed(vAt.y, 1.)));
  }`;
const BODY = /* glsl */ `${BODY_HEAD}
  void main() {
    vec4 base = paint();
    float there = arrived(base.a);
    if (there <= 0.) discard;
    vec3 eye = normalize(-vView), n = normalize(vNormal2);
    if (dot(n, eye) < 0.) n = -n;
    float rim = pow(1. - dot(n, eye), 2.4);
    vec3 glow = uEmissive;
    #ifdef GLOWING
    glow *= texture2D(uEmissiveMap, vSpot).rgb;
    #endif
    vec3 solid = daylight(base.rgb, n, eye, glow, vView) + mix(uHot, uGlow, .4) * uLift * (.10 + rim * .5);
    // It comes out of the light: the edge that is just appearing glows.
    vec3 shown = mix(uGlow, solid, smoothstep(0., .9, there)) * uSolid * (1. - uDim * .75);
    gl_FragColor = vec4(shown, mix(1., (uOpacity + rim * .4) * uSolid * there, step(uOpacity, .9)));
  }`;
/** The object as a net of light. Nothing is hidden behind it, so you see everything that is inside. */
const GRID = /* glsl */ `${BODY_HEAD}
  // Lines where the surface passes through evenly spaced planes. They are one pixel wide at any size.
  float net(vec3 flat_, float every, float wide) {
    vec3 q = vAt / every, w = fwidth(q);
    vec3 line = (1. - smoothstep(0., 1., abs(fract(q - .5) - .5) / (w * wide + 1e-6))) * flat_ * (1. - smoothstep(.25, .6, w));
    return max(line.x, max(line.y, line.z));
  }
  void main() {
    vec4 base = paint();
    float there = arrived(base.a);
    if (there <= 0.) discard;
    vec3 face = normalize(cross(dFdx(vAt), dFdy(vAt)));
    vec3 flat_ = smoothstep(.02, .35, sqrt(max(vec3(0.), 1. - face * face)));
    float rim = pow(1. - abs(dot(normalize(vNormal2), normalize(-vView))), 3.);
    float lines = max(net(flat_, .24, 1.5), net(flat_, .08, 1.) * .28);
    // A front of light runs up through it.
    float sweep = pow(max(0., 1. - abs(vAt.y - (mod(uTime * .7, 6.) - 3.)) * 2.2), 2.) * uLive;
    vec3 bright = base.rgb / max(.12, max(max(base.r, base.g), base.b));
    vec3 tone = mix(uGlow, bright, .55);
    // A shell is only hinted at, so that what is inside can be seen.
    lines *= 1. - .72 * uVeil; rim *= 1. - .35 * uVeil;
    float light = length(uEmissive) * .55 * uMetal + lines * (.36 + sweep * .7 + uLift * .5) + rim * (.20 + uLift * .3) + .012 + sweep * .03;
    gl_FragColor = vec4(mix(tone, uHot, sweep * .5 + (1. - there) * .6), light * uLight * there * (1. - uDim * .8));
  }`;

/**
 * Each cube has a cell in the object. At rest they lie flush, and the object looks like one solid thing. Every few seconds a
 * wave runs through: it lifts them off, turns them, and lets the light through.
 */
const DOT_VERTEX = /* glsl */ `${HEAD}${NOISE}${FORM}${TUMBLE}
  attribute vec3 color, aGlow, aInfo; uniform sampler2D uParts; uniform vec4 uFromA, uFromB, uToA, uToB; uniform float uMorph;
  varying vec3 vBase, vGlow2, vN, vEye; varying mat3 vTurn;
  void main() {
    vec3 luck = stir(uint(gl_VertexID));
    float free_ = freed(position.y, luck.z), whole = step(abs(aInfo.z - 1.), .5), veil = step(1.5, aInfo.z);
    float gone = clamp((uBuild - mix(wait(position.y), luck.y * .45, free_) - luck.z * .2) / .35, 0., 1.);
    // In the other two looks the cubes only do the building.
    float solo = max(free_, 1. - smoothstep(.75, 1., gone));
    vec4 now = texelFetch(uParts, ivec2(int(aInfo.x + .5), 0), 0), was = texelFetch(uParts, ivec2(int(aInfo.x + .5), 1), 0);
    solo = max(solo, min(1., length(was.xyz) * 2.));
    float seen = mix(1., solo, max(uSolid, uLight)) * step(0., gone - .0001);
    if (seen < .03 || (kept(position, whole) < 0. && free_ < .02)) { gl_Position = vec4(2., 2., 2., 1.); return; }

    vec3 p = uCoarse > .5 && veil < .5 ? floor(position / uGap + .5) * uGap : position;
    if (whole < .5 && uOpen.x > 2.5) p.x += sign(p.x) * uOpen.y;
    // What turns in the machine.
    vec4 axis = texelFetch(uParts, ivec2(int(aInfo.x + .5), 2), 0); mat3 spin = mat3(1.); vec3 face = normal;
    if (axis.w != 0.) { spin = tumble(axis.xyz, axis.w); vec3 pivot = texelFetch(uParts, ivec2(int(aInfo.x + .5), 3), 0).xyz; p = pivot + spin * (p - pivot); face = spin * normal; }
    float turn = floor(uTime / 6.) * 2.4, along = dot(position, vec3(cos(turn), .5, sin(turn)));
    float wave = pow(max(0., 1. - abs(along - (fract(uTime / 6.) * 8. - 4.)) * 1.5), 2.) * uLive * mix(1., .16, max(whole, veil)); // Insides keep still, or they would come through the shell.
    p += face * wave * (.03 + .16 * luck.z * luck.z);
    // While the part moves, some cubes keep up and others trail behind like a wake.
    p += now.xyz - was.xyz * luck.z * luck.z;
    vec3 view = (modelViewMatrix * vec4(p, 1.)).xyz;
    vec3 n = normalize(normalMatrix * face), eye = normalize(-view);
    if (dot(n, eye) < 0.) n = -n;

    // Free cubes stack up to shapes of their own. They leave and come home in an arc.
    if (free_ > 0.) {
      float m = smoothstep(luck.x * .45, luck.x * .45 + .55, uMorph);
      vec3 l = luck.yzx, f = mix(form(uFromA, uFromB, l, uTime), form(uToA, uToB, l, uTime), m);
      f += sin(f.yzx * 2.3 + uTime * vec3(.9, -.7, .8) + luck * 4.) * .55 * sin(m * 3.1416) * (.3 + luck.y);
      f.xz = spun(f.xz, uTime * .22);
      f = mix(f, floor(f / .055 + .5) * .055, 1. - sin(m * 3.1416));
      vec3 way = uHome.xyz + f * uHome.w * .92 - view;
      view += way * free_ + cross(way, vec3(.2, .9, .3)) * sin(free_ * 3.1416) * (.25 + luck.x * .35);
    }

    // Cubes pour out of NOKTO and spiral over to their place. When it closes they go back into him the same way.
    float there = gone * gone * (3. - 2. * gone), away = 1. - there;
    if (gone < 1.) {
      vec3 start = uFrom.xyz + onBall(luck) * uFrom.w * .8, way = view - start;
      vec3 side = normalize(cross(way, vec3(.1, 1., .2)) + 1e-5), up = normalize(cross(way, side) + 1e-5);
      float angle = luck.y * 6.2832 + there * 6.;
      view = start + way * there + (side * cos(angle) + up * sin(angle)) * sin(there * 3.1416) * (.08 + .42 * luck.x);
    }

    vec3 base = swapped(aInfo.y > .5 ? uTone[int(aInfo.y - .5)] : color, whole), light = mix(uGlow, uHot, luck.x * luck.x);
    float loose_ = max(free_, smoothstep(.05, .5, away)), spark = step(.75, luck.y);
    // Free cubes carry a trace of their color through a light that they all share, so one object can turn into the next.
    vBase = mix(base * (.94 + .12 * luck.x) * (1. - was.w * .75), mix(light * (.10 + .30 * luck.y), base, .72 * uHue), loose_);
    vGlow2 = aGlow * (1. - loose_) + light * (wave * (.10 + .55 * luck.x * luck.x) + loose_ * (.12 + .75 * spark) * mix(1., .35, uHue * (1. - away))) + mix(uHot, uGlow, .4) * now.w * .16;
    // The cubes of a shell are small lights.
    if (veil > .5) { vBase = mix(vBase * .5, vBase, loose_); vGlow2 += uGlow * .10 * (1. - loose_) * pow(1. - abs(dot(n, eye)), 1.5); }
    vN = n; vEye = view;
    // Each is a little larger than its cell, so that nothing shows between them. A step towards the eye keeps it in front of the surface under it.
    float size = mix((veil > .5 ? uFine * .6 : uGap * 1.03) * length(modelViewMatrix[0].xyz), .030 * (.45 + .75 * luck.y) * uHome.w, loose_) * seen;
    if (uMetal > .5) {
      // Whatever stands before the core shrinks, so that one always looks right into it.
      vec3 core = modelViewMatrix[3].xyz, ahead = -normalize(core), off = (view - core) / length(modelViewMatrix[0].xyz); float before = dot(off, ahead);
      size *= 1. - smoothstep(.86, .52, length(off - ahead * before)) * smoothstep(.45, .75, before) * (1. - loose_) * (1. - min(1., length(now.xyz) * 2.));
    }
    if (size < .0005) { gl_Position = vec4(2., 2., 2., 1.); return; }
    vTurn = loose_ < .5 ? upright(modelViewMatrix) * spin * tumble(luck - .5, wave * (luck.y - .5) * 2.2) : tumble(vec3(.6, .7, .1) + (luck - .5) * away * 3., .75 + away * (uTime * 2. + luck.x * 6.));
    view += eye * size * 1.2;
    gl_Position = projectionMatrix * vec4(view, 1.);
    gl_PointSize = max(1.5, size * 1.7320508 * uPixels * projectionMatrix[1][1] / -view.z);
  }`;
const DOT = /* glsl */ `${HEAD}${CUBE} varying vec3 vBase, vGlow2, vN, vEye; varying mat3 vTurn;
  void main() {
    float edge; vec3 side = cube(vTurn, edge);
    // The light falls on the object as a whole and, less, on each side of each cube, so that neighbours stay apart.
    vec3 c = daylight(vBase, normalize(mix(vN, side, .34)), normalize(-vEye), vec3(0.), vEye);
    c *= 1. - .22 * smoothstep(.62, 1., edge);
    gl_FragColor = vec4(c + vGlow2 * (.7 + .5 * smoothstep(.6, 1., edge)), 1.);
  }`;

/** What is behind the window: a space that folds into itself without end. The deeper layers move slower than the front ones, so it looks far deeper than the core is large. */
const PORTAL = /* glsl */ `${BODY_HEAD}${NOISE} uniform float uPortal;
  vec2 turned(vec2 p, float a) { return mat2(cos(a), sin(a), -sin(a), cos(a)) * p; }
  void main() {
    float there = arrived(1.);
    if (there <= 0.) discard;
    // In the look of cubes, the window is made of cubes too.
    float blocky = 1. - max(uSolid, uLight), wide = max(uGap * 1.5, .012);
    vec3 grid = vAt / wide, at = mix(vAt, floor(grid + .5) * wide, step(.5, blocky)), eye = normalize(-vView), n = normalize(vNormal2);
    vec3 way = refract(-eye, n, .82), up = normalize(vec3(.2, 1., .1));
    bool dying = uPortal > 1.5;
    vec3 p = at * (dying ? 3.4 : 2.6), sum = vec3(0.); float fade = 1.;
    p.xz = turned(p.xz, uTime * .06); way.xz = turned(way.xz, uTime * .06);
    for (int deep = 0; deep < 7; deep++) {
      vec3 q = abs(p * .55 + vec3(.31, .17, .43) * (dying ? 1.7 : 1.)), was = vec3(0.); float held = 0., last = 0.;
      for (int fold = 0; fold < 7; fold++) {
        q = abs(q) / dot(q, q) - (dying ? .72 + .03 * sin(uTime * .4) : .62 + .02 * sin(uTime * .23));
        if (dying) q.xy = turned(q.xy, .5);
        float size = length(q); held += abs(size - last); last = size;
      }
      held = held * held * held * (dying ? .0009 : .00042);
      vec3 tone = dying ? mix(vec3(1.5, .16, .05), vec3(1.6, .85, .25), clamp(held, 0., 1.)) : .55 + .45 * cos(vec3(3.7, 2.6, 1.3) + float(deep) * .55 + p.y * 1.4);
      sum += tone * held * fade; fade *= .74; p += way * .34;
    }
    // In the middle something turns: the arms of a galaxy, or a sun that is breaking apart.
    vec3 axis = normalize(dying ? vec3(.2, .3, 1.) : vec3(.45, 1., .35)), o = at * 4.4; o.xz = turned(o.xz, uTime * .06);
    float t = -dot(o, axis) / dot(way, axis); vec3 spot = o + way * t, side = normalize(cross(axis, up)), high = cross(side, axis); vec2 disk = vec2(dot(spot, side), dot(spot, high)); float r = length(disk), a = atan(disk.y, disk.x);
    float arms = pow(.5 + .5 * cos((dying ? 3. : 2.) * a - 7. * log(r + .05) + uTime * (dying ? -2.6 : 1.7)), 3.) * exp(-r * 2.4) * step(0., t + 2.);
    float middle = exp(-dot(disk, disk) * (dying ? 40. : 90.));
    vec3 light = dying ? vec3(1.6, .42, .12) : vec3(.75, .95, 1.5);
    sum = sum / (1. + sum * .55) + light * arms * (dying ? 1.2 : .8) + (dying ? vec3(1.8, 1.25, .8) : vec3(1.6, 1.7, 1.9)) * middle * (1. + .3 * sin(uTime * 3.1));
    // Its edge bends the light, in colors that change with the angle.
    float rim = pow(1. - max(dot(n, eye), 0.), 2.6);
    vec3 film = dying ? mix(vec3(1.5, .2, .1), vec3(1.4, .8, .3), .5 + .5 * sin(rim * 9. + uTime)) : .5 + .5 * cos(6.2832 * (rim * 1.2 + uTime * .08 + vec3(0., .33, .67)));
    sum = pow(sum * .82, vec3(1.25)) + film * rim * 1.1;
    vec3 edge = abs(fract(grid - .5) - .5) * 2.; edge *= 1. - abs(normalize(cross(dFdx(vAt), dFdy(vAt))));
    sum *= 1. - blocky * .35 * smoothstep(.72, .98, max(edge.x, max(edge.y, edge.z)));
    gl_FragColor = vec4(pow(max(sum, 0.), vec3(.85)) * there * (1. - uDim * .6) + uHot * uLift * .25, 1.);
  }`;
/** The light that leaks out: a soft glow with threads that jump about in it. */
const AURA = /* glsl */ `${BODY_HEAD}${NOISE} uniform float uPortal;
  void main() {
    float there = arrived(1.), deep = max(dot(normalize(vNormal2), normalize(-vView)), 0.);
    if (there <= 0. || deep < .02) discard;
    bool dying = uPortal > 3.5; vec3 d = normalize(vAt);
    float drift = noise(d * 2.2 + uTime * .35), thread = 1. - abs(noise(d * 3.1 + vec3(uTime * .7, drift * 2.4, -uTime * .5)) * 2. - 1.), fine = 1. - abs(noise(d * 6.3 + vec3(-uTime * 1.1, uTime * .9, drift * 3.)) * 2. - 1.);
    float spark = pow(thread, 34.) * .8 + pow(fine, 46.) * .35, glow = pow(deep, 3.4) * (dying ? .30 + .16 * drift : .12 + .10 * drift);
    vec3 tone = dying ? mix(vec3(1., .13, .05), vec3(1., .62, .28), deep * deep) : mix(vec3(.16, .42, 1.), vec3(.72, .86, 1.), deep * deep);
    gl_FragColor = vec4(tone * (glow + spark * smoothstep(0., .5, deep)) * (.9 + .1 * sin(uTime * 17.)), there * (1. - uDim * .6));
  }`;

const NOTHING = () => undefined;
/** Finding the part under the pointer means testing triangles, so heavy models only do it for clicks. */
const LIGHT = 40_000;
type Dressed = { mesh: THREE.Mesh; grid: THREE.Mesh; body: THREE.ShaderMaterial; glass: boolean; portal: boolean };

/** One object with everything that it is drawn with: a single cloud of dots, and few surfaces. */
class Swarm {
  root = new THREE.Group();
  shared: ReturnType<typeof makeShared>;
  points: THREE.Points;
  dots: THREE.ShaderMaterial;
  parts: Array<{ group: THREE.Group; uLift: { value: number }; uDim: { value: number }; surfaces: Dressed[] }>;
  /** Small enough to look for the part under the pointer all the time. */
  hover: boolean;
  built: BuiltHologram; gap: number; spec: HoloSpec | null;
  constructor({ built, gap, cloud }: { built: BuiltHologram } & Cloud, spec: HoloSpec | null, flow: Flow) {
    this.built = built; this.gap = gap; this.spec = spec;
    const shared = this.shared = makeShared(built, gap, spec);
    // Dots cover each other by depth, so they never show through from behind when the object turns.
    this.dots = new THREE.ShaderMaterial({ uniforms: { ...shared, ...flow.figure }, vertexShader: DOT_VERTEX, fragmentShader: DOT });
    this.points = new THREE.Points(cloud, this.dots);
    Object.assign(this.points, { frustumCulled: false, raycast: NOTHING, renderOrder: 2 });
    const model = new THREE.Group();
    model.matrixAutoUpdate = false;
    model.matrix.copy(built.fit);
    let faces = 0;
    this.parts = built.parts.map((part, index) => {
      const group = new THREE.Group(), uLift = { value: 0 }, uDim = { value: 0 };
      const surfaces = part.surfaces.map((surface) => {
        const dressed = this.#dress(surface, { uLift, uDim, uWhole: { value: part.inside ? 1 : 0 } });
        faces += (surface.geometry.index ?? surface.geometry.attributes.position).count / 3;
        dressed.mesh.userData.part = index;
        group.add(dressed.mesh, dressed.grid);
        return dressed;
      });
      model.add(group);
      return { group, uLift, uDim, surfaces };
    });
    this.hover = faces < LIGHT || Boolean(spec?.built);
    this.root.add(model, this.points);
  }
  #dress(surface: Surface, own: Record<string, { value: number }>): Dressed {
    const { map, emissiveMap, geometry } = surface;
    // With both, the glowing texture shares the coordinates of the color texture.
    const lead = map ?? emissiveMap, glass = surface.opacity < 0.9;
    const base = {
      uniforms: {
        ...this.shared, ...own, uColor: { value: surface.color }, uEmissive: { value: surface.emissive }, uOpacity: { value: surface.opacity }, uCut: { value: surface.cut }, uWears: { value: surface.tone === undefined ? 0 : surface.tone + 1 }, uVeil: { value: surface.veil ? 1 : 0 }, uPortal: { value: surface.portal ?? 0 },
        uMap: { value: map }, uEmissiveMap: { value: emissiveMap }, uMapTurn: { value: lead?.matrix ?? new THREE.Matrix3() },
      },
      defines: { ...(lead ? { MAPPED: "" } : {}), ...(map ? { TEXTURED: "" } : {}), ...(surface.vertexColors ? { PAINTED: "" } : {}), ...(emissiveMap ? { GLOWING: "" } : {}) },
      vertexShader: BODY_VERTEX, side: THREE.DoubleSide,
    };
    const portal = surface.portal ?? 0;
    const body = portal ? new THREE.ShaderMaterial({ ...base, fragmentShader: portal > 2 ? AURA : PORTAL, side: THREE.FrontSide, ...(portal > 2 ? { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending } : {}) })
      : new THREE.ShaderMaterial({ ...base, fragmentShader: BODY, transparent: glass, depthWrite: !glass, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 2 });
    const mesh = new THREE.Mesh(geometry, body), grid = new THREE.Mesh(geometry, new THREE.ShaderMaterial({ ...base, fragmentShader: GRID, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    mesh.renderOrder = portal > 2 ? 3 : glass ? 1 : 0;
    if (portal > 2) mesh.raycast = NOTHING;
    grid.visible = false;
    grid.raycast = NOTHING;
    return { mesh, grid, body, glass, portal: portal > 0 };
  }
  dispose() {
    disposeHologram(this.built);
    this.points.geometry.dispose();
    this.dots.dispose();
    this.shared.uParts.value.dispose();
    for (const { surfaces } of this.parts) for (const { body, grid } of surfaces) { body.dispose(); (grid.material as THREE.Material).dispose(); }
  }
}

/** Dots without an object. They fly about while the first one is made. */
function emptySwarm(flow: Flow) {
  const cloud = new THREE.BufferGeometry();
  for (const [name, value] of [["position", 0], ["normal", 0.577], ["color", 0.6], ["aGlow", 0], ["aInfo", 0]] as const) cloud.setAttribute(name, new THREE.BufferAttribute(new Float32Array(FREE_DOTS * 3).fill(value), 3));
  const surface: Surface = { geometry: new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(new Float32Array(9), 3)), color: new THREE.Color(0.5, 0.7, 0.8), map: null, vertexColors: false, emissive: new THREE.Color(0), emissiveMap: null, opacity: 1, cut: 0 };
  const part = { name: "", surfaces: [surface], lines: null, box: new THREE.Box3(), away: new THREE.Vector3() };
  return new Swarm({ built: { parts: [part], fit: new THREE.Matrix4(), bottom: -1, top: 1, size: new THREE.Vector3(1, 1, 1) }, gap: 0.02, cloud }, null, flow);
}

/** Gets the graphics card ready in the background, so that nothing stops when the thing first appears. */
export async function prepare(gl: THREE.WebGLRenderer, camera: THREE.Camera, scene: THREE.Scene, swarm = emptySwarm(newFlow())) {
  for (const { surfaces } of swarm.built.parts) for (const { map, emissiveMap } of surfaces) for (const texture of [map, emissiveMap]) if (texture) { gl.initTexture(texture); await new Promise((resolve) => setTimeout(resolve)); }
  await gl.compileAsync(swarm.root, camera, scene);
}

type ModelProps = {
  swarm: Swarm; look: HoloLook; body: Body; apart: boolean; calm: boolean; home: RefObject<THREE.Object3D | null>;
  flow: Flow;
  /** Set once it has to go: the dots flow back into NOKTO, and this is called when they are in. */
  onGone: (() => void) | null;
  onPart: (name: string) => void; onPick: (name: string, picture: string) => void;
};

function Model({ swarm, look, body, apart, calm, home, flow, onGone, onPart, onPick }: ModelProps) {
  const { gl, scene, camera } = useThree();
  const { built, shared, parts, spec } = swarm;
  const state = useRef({ apart: 0, lag: 0, over: -1, picked: -1, spent: 0, frames: 0, fresh: true });
  useEffect(() => () => { if (onShow.built === built) onShow.built = null; swarm.dispose(); }, [built, swarm]);
  useEffect(() => {
    // Vektra burns in its own colors, whoever projects it.
    shared.uHot.value.set(spec?.built === "vektra" ? "#ffd2a8" : body.hot);
    shared.uGlow.value.set(spec?.built === "vektra" ? "#ff4a30" : body.a);
    [body.a, body.b, body.hot].forEach((tone, index) => shared.uTone.value[index].set(tone));
  }, [shared, body]);
  const spot = useMemo(() => new THREE.Vector3(), []);
  useFrame((frame, delta) => {
    const dt = Math.min(delta, 0.05);
    const now = state.current;
    // Longer pauses come from loading, not from drawing.
    if (delta < 0.25 && !pace.resting) { now.spent += delta; now.frames += 1; }
    if (now.frames === 40) {
      if (now.spent > (lightly.get() ? 1.8 : 1) && share > 0.2) share = Math.max(0.2, share * 0.75);
      now.spent = now.frames = 0;
    }
    // Fewer cubes are bigger and lie on a coarser lattice, so that they still close the shape.
    shared.uGap.value = share < 1 ? swarm.gap * Math.sqrt(2.2 / share) : swarm.gap; shared.uCoarse.value = Number(share < 1);
    swarm.points.geometry.setDrawRange(0, Math.ceil(swarm.points.geometry.attributes.position.count * share));
    if (onGone) { flow.build = Math.max(0, flow.build - dt / 1.2); if (flow.build === 0) onGone(); }
    now.apart += ((apart ? 1 : 0) - now.apart) * (1 - Math.exp(-dt * 3.2));
    now.lag += (now.apart - now.lag) * (1 - Math.exp(-dt * 2.2));
    shared.uTime.value = frame.clock.elapsedTime;
    shared.uPixels.value = gl.domElement.height / 2;
    shared.uLive.value = calm ? 0.25 : 1;
    shared.uBuild.value = flow.build;
    shared.uLoose.value = flow.loose;
    shared.uHue.value = flow.hue;
    spot.copy(origin.at).applyMatrix4(frame.camera.matrixWorldInverse);
    shared.uFrom.value.set(spot.x, spot.y, spot.z, origin.r);
    if (home.current) {
      const scale = home.current.getWorldScale(spot).x;
      home.current.getWorldPosition(spot).applyMatrix4(frame.camera.matrixWorldInverse);
      shared.uHome.value.set(spot.x, spot.y, spot.z, scale);
    }
    // A new object starts in the look that is chosen; after that one look fades into the other.
    const slow = now.fresh ? 1 : 1 - Math.exp(-dt * 4);
    now.fresh = false;
    for (const [weight, name] of [[shared.uSolid, "solid"], [shared.uLight, "light"]] as const) {
      const target = look === name ? 1 : 0;
      weight.value += (target - weight.value) * slow;
      if (Math.abs(target - weight.value) < 0.004) weight.value = target;
    }
    const ease = 1 - Math.exp(-dt * 12), scale = built.fit.elements[0], table = shared.uParts.value.image.data as Float32Array, count = parts.length;
    const solid = shared.uSolid.value > 0.01, light = shared.uLight.value > 0.01;
    parts.forEach(({ group, uLift, uDim, surfaces }, index) => {
      const { away, spin } = built.parts[index];
      group.position.copy(away).multiplyScalar(now.apart);
      if (spin) {
        const angle = (shared.uTime.value * spin.speed * (calm ? 0.3 : 1)) % (Math.PI * 2);
        group.quaternion.setFromAxisAngle(spin.axis, angle);
        group.position.add(spin.pivot).sub(spot.copy(spin.pivot).applyQuaternion(group.quaternion));
        spin.axis.toArray(table, (count * 2 + index) * 4);
        table[(count * 2 + index) * 4 + 3] = angle;
        spot.copy(spin.pivot).applyMatrix4(built.fit).toArray(table, (count * 3 + index) * 4);
      }
      uLift.value += ((now.over === index || now.picked === index ? 1 : 0) - uLift.value) * ease;
      uDim.value += ((now.picked >= 0 && now.picked !== index ? 1 : 0) - uDim.value) * ease;
      spot.copy(away).multiplyScalar(now.apart * scale).toArray(table, index * 4);
      table[index * 4 + 3] = uLift.value;
      spot.copy(away).multiplyScalar((now.apart - now.lag) * scale).toArray(table, (count + index) * 4);
      table[(count + index) * 4 + 3] = uDim.value;
      for (const { mesh, grid, body: material, glass, portal } of surfaces) {
        if (portal) continue;
        // Under dots the surface leaves no color. As light it hides nothing. Glass never does.
        mesh.visible = solid || (!glass && !shared.uMetal.value && shared.uLight.value < 0.5);
        material.colorWrite = solid;
        grid.visible = light;
      }
    });
    shared.uParts.value.needsUpdate = true;
  });

  const partOf = (event: ThreeEvent<MouseEvent>): number => {
    const index = event.object.userData.part ?? -1;
    if (index < 0 || built.parts[index].inside || (spec?.cut !== "half" && spec?.cut !== "quarter")) return index;
    // The pointer also hits what has been cut away.
    const at = event.object.worldToLocal(event.point.clone()).applyMatrix4(built.fit);
    return at.z < 0 || (spec.cut === "quarter" && at.x < 0) ? index : -1;
  };
  /** Lights one part up, dims the others, and takes the picture that NOKTO will look at. */
  const pick = (index: number) => {
    const now = state.current;
    if (now.picked === index) { now.picked = -1; onPart(""); return; }
    now.picked = index;
    const table = shared.uParts.value.image.data as Float32Array;
    parts.forEach(({ uLift, uDim }, at) => {
      table[at * 4 + 3] = uLift.value = at === index ? 1 : 0;
      table[(parts.length + at) * 4 + 3] = uDim.value = at === index ? 0 : 1;
    });
    shared.uParts.value.needsUpdate = true;
    gl.render(scene, camera);
    const { width, height } = gl.domElement;
    const picture = document.createElement("canvas");
    // The object stands right of the middle; the rest of the window is not part of the question.
    const from = width * 0.32;
    picture.width = 900;
    picture.height = Math.round((900 * height) / (width * 0.56));
    const pen = picture.getContext("2d")!;
    pen.fillStyle = "#05090d";
    pen.fillRect(0, 0, picture.width, picture.height);
    pen.drawImage(gl.domElement, from, 0, width * 0.56, height, 0, 0, picture.width, picture.height);
    const { name } = built.parts[index];
    onPart(name || "This part");
    onPick(name, picture.toDataURL("image/jpeg", 0.85).split(",")[1]);
  };
  const enter = (index: number) => { const now = state.current; if (now.over === index) return; now.over = index; if (now.picked < 0) onPart(index < 0 ? "" : built.parts[index].name); };

  return (
    <primitive object={swarm.root} dispose={null}
      onClick={(event: ThreeEvent<MouseEvent>) => { const index = partOf(event); if (index < 0) return; event.stopPropagation(); if (event.delta < 6 && !onGone && flow.loose < 0.1 && spec) pick(index); }}
      {...(swarm.hover && spec ? {
        onPointerMove: (event: ThreeEvent<PointerEvent>) => { const index = partOf(event); if (index < 0) return; event.stopPropagation(); enter(index); },
        onPointerLeave: () => enter(-1),
      } : {})} />
  );
}

/**
 * The light that carries the picture. It starts as particles that float off NOKTO, which dissolve on the way into a beam as
 * wide as the object. What stands in the beam hides what is behind it.
 */
function Beam({ body, busy, on, home }: { body: Body; busy: boolean; on: boolean; home: RefObject<THREE.Object3D | null> }) {
  const parts = useMemo(() => {
    const uniforms = { uTime: { value: 0 }, uBusy: { value: 0 }, uOn: { value: 0 }, uPixels: { value: 1 }, uColor: { value: new THREE.Color() }, uHot: { value: new THREE.Color() }, uStart: { value: new THREE.Vector4() }, uEnd: { value: new THREE.Vector4() } };
    const head = `${NOISE} uniform float uTime, uBusy, uOn, uPixels; uniform vec3 uColor, uHot; uniform vec4 uStart, uEnd;`;
    const options = { uniforms, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false } as const;
    const motes = new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute(Array.from({ length: 900 * 3 }, () => Math.random()), 3));
    return {
      uniforms, motes, sheet: new THREE.PlaneGeometry(1, 1, 1, 1),
      // A flat sheet through both ends that always faces the eye. Across it the light falls off as in a real beam seen from the side.
      light: new THREE.ShaderMaterial({ ...options, side: THREE.DoubleSide, vertexShader: `${head} varying vec3 vP, vSide;
        void main() {
          vec3 way = uEnd.xyz - uStart.xyz, middle = uStart.xyz + way * (position.x + .5) * 1.16;
          vSide = normalize(cross(way, middle));
          vP = middle + vSide * position.y * 5. * uEnd.w;
          gl_Position = projectionMatrix * vec4(vP, 1.);
        }`, fragmentShader: `${head} varying vec3 vP, vSide;
        void main() {
          vec3 way = uEnd.xyz - uStart.xyz;
          float along = dot(vP - uStart.xyz, way) / dot(way, way), narrow = uStart.w * .45;
          float wide = mix(narrow, uEnd.w * 1.05, clamp(along, 0., 1.16)), across = dot(vP - uStart.xyz - way * along, normalize(vSide)) / wide;
          float body_ = exp(-across * across * 1.9);
          if (body_ < .004 || along < 0.) discard;
          float thin = pow(narrow / wide, .55);
          // Dust drifts through the light, and rays fan out of the source.
          float dust = noise(vec3(along * 6. - uTime * .3, across * 2., uTime * .12)) * .6 + noise(vec3(along * 17. - uTime * .5, across * 5., 4. + uTime * .2)) * .4;
          float rays = .55 + .55 * noise(vec3(across * 6., uTime * .3, 1.)) + .25 * noise(vec3(across * 19., uTime * .4, 7.));
          float ends = smoothstep(.0, .30, along) * (1. - smoothstep(.78, 1.12, along));
          float shine = body_ * thin * (.4 + .9 * dust) * rays * ends * uOn * (.52 + .22 * uBusy);
          gl_FragColor = vec4(mix(uColor, uHot, body_ * thin * .5), shine);
        }` }),
      dots: new THREE.ShaderMaterial({ ...options, vertexShader: `${head} varying float vFade;
        void main() {
          // Each one circles him, is caught by the beam, and fades into it.
          float life = fract(position.y + uTime * (.05 + position.z * .07) * (1. + uBusy * 1.6)), out_ = pow(life, 1.7) * .62;
          vec3 way = uEnd.xyz - uStart.xyz, side = normalize(cross(way, vec3(0., 0., 1.))), up = normalize(cross(way, side));
          float angle = position.x * 6.2832 + life * 3. + uTime * .15, wide = mix(uStart.w * (1.05 + position.z * .5), mix(uStart.w * .32, uEnd.w * 1.1, out_) * sqrt(position.z), smoothstep(0., .45, life));
          vec3 ring = side * cos(angle) + up * sin(angle);
          vec3 p = uStart.xyz + way * out_ + ring * wide + (vec3(noise(vec3(position.x * 50., uTime * .3, 0.)), noise(vec3(position.x * 50., 9., uTime * .3)), 0.) - .5) * .14;
          vFade = smoothstep(0., .12, life) * pow(1. - life, 1.4) * uOn * (.55 + .45 * uBusy);
          gl_PointSize = max(1.5, (.016 + .026 * position.z * position.z) * (1. + life * 1.8) * uPixels * projectionMatrix[1][1] / -p.z);
          gl_Position = projectionMatrix * vec4(p, 1.);
        }`, fragmentShader: `${head} ${ISO} varying float vFade; void main() { gl_FragColor = vec4(mix(uColor, uHot, .45), iso() * vFade); }` }),
    };
  }, []);
  useEffect(() => () => { for (const part of [parts.motes, parts.sheet, parts.light, parts.dots]) part.dispose(); }, [parts]);
  const spot = useMemo(() => new THREE.Vector3(), []);
  useFrame(({ gl, clock, camera }, delta) => {
    const dt = Math.min(delta, 0.05), { uniforms } = parts;
    uniforms.uTime.value = clock.elapsedTime;
    uniforms.uPixels.value = gl.domElement.height / 2;
    uniforms.uBusy.value += ((busy ? 1 : 0) - uniforms.uBusy.value) * (1 - Math.exp(-dt * 2.6));
    uniforms.uOn.value += ((on && origin.scatter < 0.2 ? 1 : 0) - uniforms.uOn.value) * (1 - Math.exp(-dt * (on ? 2.4 : 4)));
    uniforms.uColor.value.set(body.a);
    uniforms.uHot.value.set(body.hot);
    spot.copy(origin.at).applyMatrix4(camera.matrixWorldInverse);
    uniforms.uStart.value.set(spot.x, spot.y, spot.z, origin.r);
    if (home.current) {
      const scale = home.current.getWorldScale(spot).x;
      home.current.getWorldPosition(spot).applyMatrix4(camera.matrixWorldInverse);
      uniforms.uEnd.value.set(spot.x, spot.y, spot.z, scale * 1.35);
    }
  });
  return <><mesh geometry={parts.sheet} material={parts.light} frustumCulled={false} raycast={NOTHING} renderOrder={3} /><points geometry={parts.motes} material={parts.dots} frustumCulled={false} raycast={NOTHING} renderOrder={3} /></>;
}

/** How far its parts reach to the side when they are apart, whichever way it is turned. The text beside it needs its room. */
const reachOf = ({ parts, fit }: BuiltHologram) => Math.max(1, ...parts.map(({ box, away }) => { const { min, max } = box.clone().translate(away).applyMatrix4(fit); return Math.hypot(Math.max(-min.x, max.x), Math.max(-min.z, max.z)); }));

export type HologramProps = Pick<ModelProps, "apart" | "look" | "body" | "calm" | "onPart" | "onPick"> & {
  spec: HoloSpec | null; busy: boolean; spin: RefObject<Spin>;
  /** How many parts there are, once the object is ready; 0 when it could not be shown. */
  onReady: (parts: number) => void;
};

/**
 * One swarm of dots does everything. It pours out of NOKTO, flies through shapes while something is being made, settles
 * into the object, comes loose again when the object changes, and goes back into him at the end.
 */
export default function Hologram({ spec, body, busy, apart, look, spin, calm, onPart, onPick, onReady }: HologramProps) {
  const { gl, camera, scene } = useThree();
  const stand = useRef<THREE.Group>(null);
  const turn = useRef<THREE.Group>(null);
  /** The current swarm last. The one before it stays until its dots have flowed away. */
  const [swarms, setSwarms] = useState<Array<{ id: number; swarm: Swarm; flow: Flow; leaving: boolean }>>([]);
  const count = useRef(0);
  const flowRef = useRef<Flow>(null);
  /** Ready to take over as soon as all dots fly free. */
  const next = useRef<Swarm | null>(null);
  const [loading, setLoading] = useState(false);
  const wanted = Boolean(spec) || busy;
  useEffect(() => {
    if (wanted) setSwarms((now) => {
      if (now.some(({ leaving }) => !leaving)) return now;
      const flow = flowRef.current = newFlow();
      return [...now, { id: count.current += 1, swarm: emptySwarm(flow), flow, leaving: false }];
    });
    else setSwarms((now) => now.map((item) => ({ ...item, leaving: true })));
  }, [wanted]);
  useEffect(() => {
    if (!spec) return;
    let current = true;
    setLoading(true);
    loadHologram(spec).then(async (parts) => {
      if (!current || !flowRef.current) { disposeHologram(parts.built); parts.cloud.dispose(); return; }
      const swarm = new Swarm(parts, spec, flowRef.current);
      await prepare(gl, camera, scene, swarm);
      if (current) next.current = swarm; else swarm.dispose();
    }).catch((error) => {
      console.warn("The hologram could not be shown:", error);
      if (current) { setLoading(false); onReady(0); }
    });
    return () => { current = false; next.current?.dispose(); next.current = null; };
  }, [spec, onReady, gl, camera, scene]);
  const free = busy || loading;
  const spread = useRef(1);
  const open = Boolean(spec?.cut || spec?.parts.some(({ sweep }) => sweep < 360));
  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    const now = spin.current;
    if (!stand.current || !now) return;
    const active = swarms.find(({ leaving }) => !leaving);
    if (active) {
      const { flow } = active, { figure } = flow;
      // He has to be in one piece before anything can come out of him.
      if (flow.build > 0 || origin.scatter < 0.25) flow.build = Math.min(1, flow.build + dt / 1.9);
      flow.loose = THREE.MathUtils.clamp(flow.loose + (free ? dt / 1.3 : -dt / 2.6), 0, 1);
      flow.hue = THREE.MathUtils.clamp(flow.hue + (next.current && flow.loose === 1 ? -dt / 0.5 : dt / 1.2), 0, 1);
      if (flow.loose > 0) {
        figure.uMorph.value = Math.min(1, figure.uMorph.value + dt / 1.7);
        flow.next -= dt;
        if (flow.next < 0 && figure.uMorph.value === 1) {
          flow.next = 3.4;
          flow.shape = randomShape(flow.shape);
          figure.uFromA.value.copy(figure.uToA.value); figure.uFromB.value.copy(figure.uToB.value);
          figure.uToA.value.set(...flow.shape.a); figure.uToB.value.set(...flow.shape.b);
          figure.uMorph.value = 0;
        }
      }
      if (next.current && flow.loose === 1 && flow.build === 1 && flow.hue === 0) {
        // Free dots without a color of their own look the same whatever they belong to, so nobody sees the change.
        const swarm = next.current;
        next.current = null;
        onShow.built = swarm.built;
        spread.current = reachOf(swarm.built);
        setSwarms((all) => [...all.filter(({ leaving }) => leaving), { id: count.current += 1, swarm, flow, leaving: false }]);
        setLoading(false);
        onReady(swarm.built.parts.length);
      }
    }
    now.idle += dt;
    if (now.idle > 1.2 && !calm) {
      const slow = THREE.MathUtils.clamp(now.idle - (open ? 7 : 1.2), 0, 1);
      // Something that is cut open sways, so that you always see into it. Your own turn of it stays for a few seconds.
      if (open) now.y += (Math.round(now.y / (Math.PI * 2)) * Math.PI * 2 - (spec?.cut === "quarter" ? 0.65 : 0.15) + Math.sin(state.clock.elapsedTime * 0.35) * 0.45 - now.y) * Math.min(1, dt * 1.2 * slow);
      else now.y += dt * 0.28 * slow;
    }
    const ease = 1 - Math.exp(-dt * 9);
    if (turn.current) {
      turn.current.rotation.x += (now.x - turn.current.rotation.x) * ease;
      turn.current.rotation.y += (now.y - turn.current.rotation.y) * ease;
      turn.current.scale.setScalar(turn.current.scale.x + (now.zoom * (apart ? Math.min(0.6, 1.75 / spread.current) : spec?.cut === "split" ? 0.8 : 1) - turn.current.scale.x) * ease);
    }
    const width = state.viewport.width;
    stand.current.position.set(width * 0.1, 0.2, 0);
    stand.current.scale.setScalar(Math.min(1.12, width / 8));
  });
  return <>
    <Beam body={body} busy={free} on={wanted} home={stand} />
    <group ref={stand}>
      <group ref={turn} rotation={[0.2, -0.6, 0]}>{swarms.map(({ id, swarm, flow, leaving }) => (
        <Model key={id} swarm={swarm} flow={flow} body={body} apart={apart && !leaving} look={look} calm={calm} home={stand} onPart={onPart} onPick={onPick}
          onGone={leaving ? () => setSwarms((now) => now.filter((item) => item.id !== id)) : null} />
      ))}</group>
    </group>
  </>;
}
