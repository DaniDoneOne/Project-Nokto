import * as THREE from "three";
import type { VoiceBus, VoiceMode } from "../hud/voiceBus";
import type { Body, CoreKind } from "../themes";
import { CUBE, ISO, STUDIO, TUMBLE } from "./cubes";
import { LIDS, SLIT, SIZE } from "./eyes";
import { BASICS, FORM, HOME } from "./shapes";

export const NOISE = /* glsl */ `
  float hash(vec3 p) { p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float noise(vec3 x) {
    vec3 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f);
    return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
               mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);
  }
  float fbm(vec3 p) { return noise(p) * .6 + noise(p * 2.1 + 7.) * .28 + noise(p * 4.3 + 3.) * .12; }`;

const UNIFORMS = /* glsl */ `
  uniform float uTime, uLevel, uListen, uThink, uSpeak, uPixels;
  uniform vec3 uA, uB, uHot, uMood;
  uniform vec4 uFromA, uFromB, uToA, uToB;
  uniform float uMorph, uTint, uGlitch, uTick, uScatter, uCode;
  // After he has swallowed every memory: how far everything is thrown out, how much it trembles, how much it is squeezed.
  uniform vec3 uNova;
  // On the way: where the old place is, seen from the new one, how far the journey has come (1 is there), and the size he had.
  uniform vec3 uWay; uniform float uTrip, uShrink;`;

/**
 * Surfaces cannot fly, so they come apart into grains. Each small cell of a surface is drawn only while it is at home; as
 * soon as it lets go, a grain of the same color flies in its place (holeGrains, liquidGrains). Both ask here.
 */
const GRAINS = /* glsl */ `
  // Everyone leaves and comes home at a moment of its own.
  float loose(float seed) { float s = clamp(uScatter * 1.6 - seed * .6, 0., 1.); return s * s * (3. - 2. * s); }
  // 0 in the old place, 1 in the new one. What faces the goal lets go first, and no two neighbours at the same moment.
  float grainTurn(vec3 at, float seed) {
    if (uTrip >= 1.) return 1.;
    float order = clamp(.5 + dot(at, normalize(uWay + vec3(1e-4, 0., 0.))) / 3.4, 0., 1.);
    float t = clamp((uTrip - order * .42 - seed * .26) / .32, 0., 1.); return t * t * (3. - 2. * t);
  }
  float cellSeed(vec3 at, float size) { return hash(floor(at / size) + 40.); }`;

/**
 * How every core moves. It breathes when idle, draws in when listening, twists when thinking and sends waves from the pole
 * when speaking. It never slides from place to place: it dissolves where it stands, the side that faces the goal first, and
 * every part of it goes straight to its own place in the new body. uScatter is something else: the loose cloud between two
 * bodies, when his looks change.
 */
const MOVE = /* glsl */ `
  vec3 luckOf(float seed) { return stir(floatBitsToUint(seed)); }
  // A bad signal: slices of the body jump sideways for a moment.
  float slice(vec3 p) { return fract(sin(floor(p.y * 5.) * 12.9 + uTick * 78.2) * 43758.5); }
  vec3 torn(vec3 p) {
    float dice = slice(p);
    p.x += step(.62, dice) * (dice - .81) * 3.4 * uGlitch * step(.2, uGlitch);
    return p;
  }
  // Two directions across the way that he travels.
  void across(out vec3 u, out vec3 v) {
    vec3 way = normalize(uWay + vec3(1e-4, 0., 0.));
    u = normalize(cross(way, abs(way.y) > .9 ? vec3(1., 0., 0.) : vec3(0., 1., 0.))); v = cross(way, u);
  }
  // How far the journey of one place in the body has come. What faces the goal lets go first, the far side last.
  float turnOf(vec3 p, float seed) {
    if (uTrip >= 1.) return 1.;
    float order = clamp(.5 + dot(p, normalize(uWay + vec3(1e-4, 0., 0.))) / 3.2, 0., 1.);
    float t = clamp((uTrip - order * .56 - seed * .10) / .34, 0., 1.); return t * t * (3. - 2. * t);
  }
  // Every body has a movement of its own on the way. e is how far a particle is, b how free it is right now.
  vec3 travel(vec3 p, vec3 l, float e) {
    float b = sin(e * 3.1416), far = min(length(uWay), 5.); vec3 u, v; across(u, v);
    vec3 d = onBall(l.zxy), fuzz = vec3(fract(l.x * 97.), fract(l.y * 71.), fract(l.z * 53.)) - .5;
    if (uCode > .5) {
      // The second mind is copied over in jumps, on a grid, and whole lines of him slip sideways.
      vec3 q = mix(p * uShrink + uWay, p, mix(e, clamp(floor(e * 7. + l.x) / 7., 0., 1.), b * .9));
      q = mix(q, floor(q / .17 + .5) * .17, b * .85) + fuzz * b * .1;
      q.x += b * .9 * (fract(sin(floor(q.y * 8.) * 12.9 + uTick * 7.3) * 43758.5) - .5) * step(.45, fract(sin(floor(q.y * 8.) * 78.2 + uTick) * 9631.7));
      return q;
    }
    return mix(p * uShrink + uWay, p, e) + fuzz * b * .22 + b * (.35 + .22 * far) * (FLIGHT);
  }
  // Surfaces cannot fly. Each corner stands in the old place until its turn has come and in the new one after that, and
  // what stretches between the two is not drawn: seam() is 0 there.
  vec3 hop(vec3 p, out float turn) { turn = turnOf(p, 0.); return turn < .5 ? p * uShrink + uWay : p; }
  // Between two looks he is a slow cloud.
  vec3 cloud(vec3 p, vec3 l) {
    if (uCode > .5) {
      // Columns of cubes run down, and what has arrived takes its place.
      float column = floor(l.x * 30.), speed = .22 + .5 * fract(column * .618);
      return vec3((column / 29. - .5) * 4.2, 2.1 - fract(floor(l.y * 26.) / 26. + uTime * speed) * 4.2, (floor(l.z * 3.) - 1.) * .6);
    }
    vec3 d = onBall(l.zxy); float turn = uTime * .35 + l.y * 2.;
    vec3 q = d * (.9 + 1.5 * l.y); q.xz = spun(q.xz, turn);
    return q + (vec3(noise(d * 2. + uTime * .4), noise(d * 2. + 9. - uTime * .4), noise(d * 2. + 21.)) - .5) * .9;
  }
  vec3 thrown(vec3 p, vec3 l) { vec3 d = onBall(l); THROWN }
  vec3 disperse(vec3 p, float seed) {
    float s = loose(fract(seed * 7.31));
    if (s > 0.) p = mix(p, cloud(p, luckOf(seed)), s);
    if (uTrip < 1.) { float e = turnOf(p, fract(seed * 7.31)); p = travel(p, luckOf(seed), e); }
    if (uNova.x + uNova.y + uNova.z > 0.) {
      vec3 l = luckOf(seed);
      p = mix(p * (1. - uNova.z * .97), thrown(p, l), uNova.x);
      p += (stir(uint(seed * 9999.) + uint(uTime * 40.)) - .5) * uNova.y * .5;
    }
    return uGlitch > 0. ? torn(p) : p;
  }
  vec3 pulse(vec3 p, float n) {
    vec3 d = normalize(p);
    float swell = (n - .5) * (.10 + .22 * uThink + .50 * uLevel);
    float wave = sin(acos(clamp(d.y, -1., 1.)) * 11. - uTime * 9.) * uSpeak * uLevel * .10;
    p *= 1. + swell + wave - uListen * .05 + sin(uTime * 1.1) * .012;
    float angle = uThink * .9 * sin(uTime * 1.3 + d.y * 4.);
    float c = cos(angle), s = sin(angle);
    return vec3(c * p.x + s * p.z, p.y, c * p.z - s * p.x);
  }
  float atHome() { float from = step(uFromA.x, -.5), to = step(uToA.x, -.5); return mix(from, to, smoothstep(.1, .9, uMorph)); }
  // A closed surface on its way from one shape to the next.
  vec3 skinned(vec3 p) {
    if (uFromA.x < -.5 && uToA.x < -.5) return p;
    vec3 d = normalize(p); float r = length(p) / 1.36;
    vec3 from = uFromA.x < -.5 ? p : skin(uFromA, uFromB, d, uTime) * r * .92, to = uToA.x < -.5 ? p : skin(uToA, uToB, d, uTime) * r * .92;
    return mix(from, to, smoothstep(0., 1., uMorph));
  }`;

/**
 * What a particle of each body does on its way to the new place, besides getting there, and how the body is thrown apart.
 * u and v point across the way, d is a direction of its own, l three random numbers.
 */
const FLIGHTS: Record<CoreKind, [flight: string, thrown: string]> = {
  // A flock of birds: ribbons that wind around each other.
  neural: ["(u * cos(floor(l.x * 7.) * 2.4 + e * 7.) + v * sin(floor(l.x * 7.) * 2.4 + e * 7.)) * (.25 + .5 * fract(floor(l.x * 7.) * .618))",
    // Along branches, like a nerve cell.
    `float limb = floor(l.x * 14.); vec3 way = onBall(vec3(fract(limb * .618), fract(limb * .381), 0.)); return way * (1. + 11. * l.y) + d * (.2 + l.y * l.y * 1.6);`],
  // It pours: what is heavy sags.
  liquid: ["d * .35 * l.y - vec3(0., .2 + .55 * l.z, 0.)",
    `float up = l.y; return vec3(d.x * (2. + 8. * l.x), (up * 7. - up * up * 9.) + 1.5, d.z * (2. + 8. * l.x));`],
  // Sheet after sheet lifts off and settles.
  contour: ["vec3(0., .5 * sin(p.y * 3. + e * 4.), 0.) + d * .08",
    `float ring = floor(l.y * 9.) - 4.; return vec3(cos(l.x * 6.2832) * (3. + 7. * l.z), ring * 1.15, sin(l.x * 6.2832) * (3. + 7. * l.z));`],
  // The plates swing out and lock in again.
  shards: ["normalize(p + d * .3) * (.35 + .4 * l.y) + u * sin(e * 6.2832 + l.x * 6.2832) * .2",
    `return d * (4. + 7. * l.y);`],
  // Everything changes its orbit.
  atom: ["(u * cos(l.x * 6.2832 + e * 9.) + v * sin(l.x * 6.2832 + e * 9.)) * (.3 + .35 * floor(l.y * 3.))",
    `float orbit = floor(l.y * 5.); vec3 q = vec3(cos(l.x * 6.2832), 0., sin(l.x * 6.2832)) * (4. + orbit * 1.7); q.yz = spun(q.yz, 1.05 + orbit * 1.26); q.xz = spun(q.xz, orbit * 1.3); return q + (l - .5) * .5;`],
  // Drawn out into threads that turn around the way like water in a drain.
  vortex: ["(u * cos(l.x * 6.2832 + e * 11.) + v * sin(l.x * 6.2832 + e * 11.)) * .75 * l.y * l.y",
    // A flat wave out of the disk, and two jets.
    `if (l.z < .16) return vec3(d.x * .5, (l.x < .5 ? -1. : 1.) * (1.5 + 10. * l.y), d.z * .5); return vec3(cos(l.x * 6.2832), 0., sin(l.x * 6.2832)) * (3. + 9. * sqrt(l.y)) + vec3(0., d.y * (.2 + l.y * .9), 0.);`],
  // It moves in steps, block by block.
  tesseract: ["(floor(l * 4.) / 3. - .5) * .95",
    `vec3 q = floor(l * 5.) / 2. - 1.; return q * 6. + (vec3(fract(l.x * 91.), fract(l.y * 57.), fract(l.z * 73.)) - .5) * .5;`],
  // Thin sheets, one above the other, like closing eyelids.
  iris: ["v * (floor(l.y * 7.) / 3. - 1.) * .5 + u * (l.x - .5) * .25",
    `float ray = floor(l.x * 60.) / 60. * 6.2832; return vec3(cos(ray), sin(ray), 0.) * (1.2 + 10. * l.y) + (l - .5) * .15;`],
  // Blocks lift off along the seams of the armor and dock again.
  eye: ["normalize(p + 1e-4) * .55 * (.3 + .7 * l.y) + (floor(l * 5.) / 4. - .5) * .7",
    `vec3 q = floor(l * 4.) / 3. - .5; return normalize(q + d * .25) * (3. + 15. * floor(l.y * 6.) / 5.) + (vec3(fract(l.x * 91.), fract(l.y * 57.), fract(l.z * 73.)) - .5) * .6;`],
  // Blades that are thrown and called back.
  slit: ["u * (floor(l.x * 9.) / 4. - 1.) * .7 + v * sin(e * 6.2832) * .25 * (l.y - .5)",
    `float ray = floor(l.x * 22.) / 22. * 6.2832; return vec3(cos(ray), sin(ray), (l.z - .5) * .4) * (3. + 15. * l.y);`],
  // Flames that are blown over.
  star: ["d * (.2 + .5 * noise(d * 3. + uTime)) + (vec3(noise(p * 2. + uTime), noise(p * 2. + 8.), noise(p * 2. - uTime)) - .5) * 1.1",
    `return d * (6. + 4. * noise(d * 3.) + 1.2 * l.y);`],
};

/** What each body looks like when it is itself. `light` tells how bright a particle is there. The two eyes have a shader of their own. */
const HOMES: Partial<Record<CoreKind, string>> = {
  neural: "return pulse(p, fbm(p * 1.7 + vec3(0., uTime * .22, 0.)));",
  liquid: "return p * (1. + .1 * sin(uTime + l.x * 30.));",
  contour: "return p;",
  shards: "return p * (1. + .08 * sin(uTime * .8 + l.x * 30.));",
  atom: /* glsl */ `
    if (l.x < .16) { light = 1.2; return p * .42 * l.y * l.y; }
    if (l.x < .58) { float wave = .5 + .5 * sin(dot(p, vec3(3.1, 4.7, 2.3)) + uTime * 1.6); light = .3 + wave * .6; return pulse(p * .68, wave); }
    // Each orbit has a head and a tail that fades behind it.
    float orbit = floor(l.y * 5.), angle = l.z * 6.2832, head = pow(l.z, 5.);
    vec3 q = vec3(cos(angle + uTime * (.7 + orbit * .17)), 0., sin(angle + uTime * (.7 + orbit * .17))) * (1.32 + orbit * .12 + uLevel * .3) + (vec3(fract(l.y * 37.), fract(l.y * 71.), fract(l.y * 113.)) - .5) * .05;
    q.yz = spun(q.yz, 1.05 + orbit * 1.26); q.xz = spun(q.xz, orbit * 1.3 + uTime * .1);
    light = .25 + 1.9 * head; grain = .8 + head;
    return q;`,
  vortex: /* glsl */ `
    // Dust that winds its way into the hole. The hole and its disk are drawn by holeMaterial.
    float life = fract(l.y + uTime * (.035 + .05 * uThink + .03 * l.z)), r = l.z < .6 ? mix(2.7, .95, pow(life, .7)) : 1.75 + 1.1 * l.y;
    float a = l.x * 6.2832 - 4.5 * log(r) - uTime * 1.3 / pow(r, 1.5) - (l.z < .6 ? life * 3. : 0.);
    light = (l.z < .6 ? 1.1 * sin(life * 3.1416) : .35) * (1. + .5 * cos(a + .8)) * (1. + uLevel); grain = .8;
    vec3 q = vec3(cos(a) * r, (fract(l.z * 37.) - .5) * .05 * r * r, sin(a) * r);
    q.yz = spun(q.yz, TILT); return q;`,
  tesseract: /* glsl */ `
    float edge = floor(l.x * 32.), axis = floor(edge / 8.), bits = mod(edge, 8.);
    vec3 ends = vec3(mod(bits, 2.), mod(floor(bits / 2.), 2.), floor(bits / 4.)) * 2. - 1.;
    float along = l.y * 2. - 1.;
    vec4 q = axis < 1. ? vec4(along, ends) : axis < 2. ? vec4(ends.x, along, ends.yz) : axis < 3. ? vec4(ends.xy, along, ends.z) : vec4(ends, along);
    // It turns through a direction that we do not have.
    q.xw = spun(q.xw, uTime * .45); q.yz = spun(q.yz, uTime * .31); q.zw = spun(q.zw, uTime * .19 + uThink);
    float run = pow(.5 + .5 * sin(l.y * 6.2832 - uTime * 2.4 + edge), 8.);
    light = .4 + run * 1.3 + uLevel * .5; grain = .85 + run * .6;
    return q.xyz * (2.05 + uLevel * .4) / (2.9 - q.w) + (vec3(l.z, fract(l.z * 37.), fract(l.z * 91.)) - .5) * .045;`,
  iris: /* glsl */ `
    float pupil = .40 + .16 * uListen - .10 * uThink + .22 * uLevel + .02 * sin(uTime * 1.3), a = l.x * 6.2832;
    if (l.z < .12) { a += uTime * .25; float mark = step(.35, fract(l.x * 24.)); light = .25 + mark; return vec3(cos(a), sin(a), -.35) * (1.52 + .06 * l.y); }
    if (l.z < .24) { light = 1.2; return vec3(cos(a) * (pupil + .03 * l.y), sin(a) * (pupil + .03 * l.y), .12); }
    // Fibres that run from the pupil to the edge, and breathe with it.
    float fibre = floor(l.x * 150.), wild = fract(fibre * .6180), reach = mix(1.05, 1.42, wild), r = mix(pupil + .04, reach, l.y);
    a = (fibre + .5) / 150. * 6.2832 + .10 * sin(r * 6. + fibre * 2.4 - uTime * .9) * r + (l.z - .6) * .012;
    light = .3 + .9 * pow(.5 + .5 * sin(l.y * 5. - uTime * 2. + wild * 6.28), 4.) + .3 * (1. - l.y);
    return vec3(cos(a) * r, sin(a) * r, .22 - .34 * r * r * .6 + .05 * sin(uTime + wild * 20.));`,
  star: /* glsl */ `
    vec3 d = normalize(p);
    float boil = fbm(d * 2.6 + vec3(0., uTime * .35, uTime * .2));
    if (l.z < .30) {
      // Arcs of fire that leave the surface and fall back.
      float arch = floor(l.x * 14.), t = fract(l.y + uTime * .10);
      vec3 foot = onBall(vec3(fract(arch * .618), fract(arch * .381 + .13), 0.)), side = normalize(cross(foot, vec3(.3, .9, .2)));
      float high = (.25 + .5 * fract(arch * .77)) * (.6 + .4 * sin(uTime * .5 + arch * 2.) + uLevel);
      light = .5 + sin(t * 3.1416); 
      return normalize(foot + side * (t - .5) * .8) * (1.05 + sin(t * 3.1416) * high) + (vec3(fract(l.z * 97.), fract(l.z * 53.), fract(l.z * 31.)) - .5) * .07;
    }
    if (l.z < .42) { float rise = fract(l.y + uTime * .16); light = 1. - rise; return d * (1.05 + rise * .85) + (vec3(noise(d * 3. + uTime), noise(d * 3. + 9.), noise(d * 3. - uTime)) - .5) * rise * .6; }
    light = .15 + 1.5 * smoothstep(.35, .75, boil);
    return pulse(d * (.98 + .22 * boil), boil);`,
};

/** How far the disk of the black hole leans towards you. */
const TILT = ".22";
const PLACE = /* glsl */ `
  vec3 home(vec3 p, vec3 l, out float light, out float grain) { light = 1.; grain = 1.; HOME }
  // Where a particle is: in its body, in a shape that nobody has seen before, or on the way.
  vec3 place(vec3 p, float seed, out float light, out float grain) {
    vec3 l = luckOf(seed);
    vec3 own = home(p, l, light, grain);
    if (uFromA.x > -.5 || uToA.x > -.5) {
      float m = smoothstep(l.z * .5, l.z * .5 + .5, uMorph), beat = 1. + uLevel * .25;
      vec3 from = uFromA.x < -.5 ? own : form(uFromA, uFromB, l, uTime) * beat, to = uToA.x < -.5 ? own : form(uToA, uToB, l, uTime) * beat;
      // Between two shapes they swirl instead of crossing in straight lines.
      vec3 mid = vec3(noise(own + 5. + uTime * .3), noise(own + 25. - uTime * .3), noise(own + 45.)) - .5;
      own = mix(from, to, m) + mid * sin(m * 3.1416) * 1.5;
      float ownLight = mix(step(uFromA.x, -.5), step(uToA.x, -.5), m);
      light = mix(.95, light, ownLight); grain = mix(1., grain, ownLight);
    }
    return disperse(own, seed);
  }`;

export type CoreUniforms = Record<"uTime" | "uLevel" | "uListen" | "uThink" | "uSpeak" | "uPixels" | "uMorph" | "uTint" | "uGlitch" | "uTick" | "uScatter" | "uCode", { value: number }> & Record<"uA" | "uB" | "uHot" | "uMood", { value: THREE.Color }> & Record<"uFromA" | "uFromB" | "uToA" | "uToB", { value: THREE.Vector4 }> & Record<"uTrip" | "uShrink", { value: number }> & Record<"uWay" | "uNova", { value: THREE.Vector3 }> & Record<"uSeatsA" | "uSeatsB", { value: THREE.Texture | null }>;

export const makeUniforms = (look: Body): CoreUniforms => ({
  uTime: { value: 0 }, uLevel: { value: 0 }, uListen: { value: 0 }, uThink: { value: 0 }, uSpeak: { value: 0 }, uPixels: { value: 800 },
  uA: { value: new THREE.Color(look.a) }, uB: { value: new THREE.Color(look.b) }, uHot: { value: new THREE.Color(look.hot) },
  uMood: { value: new THREE.Color(look.a) }, uMorph: { value: 1 }, uTint: { value: 0 }, uGlitch: { value: 0 }, uTick: { value: 0 }, uScatter: { value: 1 }, uCode: { value: 0 }, uNova: { value: new THREE.Vector3() },
  uFromA: { value: new THREE.Vector4(...HOME.a) }, uFromB: { value: new THREE.Vector4(...HOME.b) }, uToA: { value: new THREE.Vector4(...HOME.a) }, uToB: { value: new THREE.Vector4(...HOME.b) },
  uSeatsA: { value: null }, uSeatsB: { value: null },
  uWay: { value: new THREE.Vector3() }, uTrip: { value: 1 }, uShrink: { value: 1 },
});

/** A hint of color for what the mind is doing: calm teal, attentive green, violet while thinking, warm amber while speaking. */
const MOODS: Record<VoiceMode, string> = { idle: "#36d6c3", listening: "#4dff9e", thinking: "#a45cff", speaking: "#ffa531" };
const RIVAL_MOODS: Record<VoiceMode, string> = { idle: "#ff3b2f", listening: "#ff7a3d", thinking: "#ff2f9e", speaking: "#ffcf7a" };

/** Reads the voice signal once per frame and eases every state, so changes never snap. */
export function drive(uniforms: CoreUniforms, theme: Body, dt: number, calm: boolean, bus: VoiceBus, rival: boolean) {
  const ease = 1 - Math.exp(-dt * 5);
  uniforms.uCode.value = Number(rival);
  const toward = (uniform: { value: number }, target: number, speed = ease) => { uniform.value += (target - uniform.value) * speed; };
  toward(uniforms.uListen, bus.mode === "listening" ? 1 : 0);
  toward(uniforms.uThink, bus.mode === "thinking" ? 1 : 0);
  toward(uniforms.uSpeak, bus.mode === "speaking" ? 1 : 0);
  toward(uniforms.uLevel, bus.level, 1 - Math.exp(-dt * 16));
  uniforms.uTime.value += dt * (calm ? 0.35 : 1) * (1 + uniforms.uThink.value * 1.6);
  uniforms.uMood.value.lerp(scratch.set((rival ? RIVAL_MOODS : MOODS)[bus.mode]), 1 - Math.exp(-dt * 3.5));
  // Idle is only a breath of it; a busy mind shows its color clearly.
  toward(uniforms.uTint, bus.mode === "idle" ? 0.16 + 0.12 * Math.sin(uniforms.uTime.value * 0.5) : 0.72, 1 - Math.exp(-dt * 3));
  for (const [uniform, color] of [[uniforms.uA, theme.a], [uniforms.uB, theme.b], [uniforms.uHot, theme.hot]] as const) uniform.value.lerp(scratch.set(color), 1 - Math.exp(-dt * 3));
}
const scratch = new THREE.Color();

const material = (uniforms: CoreUniforms, vertexShader: string, fragmentShader: string, options: THREE.ShaderMaterialParameters = {}, kind: CoreKind = "neural", forms = FORM) => new THREE.ShaderMaterial({
  uniforms, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  vertexShader: UNIFORMS + NOISE + forms + GRAINS + MOVE.replace("FLIGHT", () => FLIGHTS[kind][0]).replace("THROWN", () => FLIGHTS[kind][1]) + vertexShader, fragmentShader: UNIFORMS + NOISE + GRAINS + fragmentShader, ...options,
});

/** The body as light points, brighter on the side that faces you. `dust` only shows while a body without points falls apart. */
export const pointsMaterial = (uniforms: CoreUniforms, kind: CoreKind, size: number, dust = false) => material(uniforms, /* glsl */ `
  ${PLACE.replace("HOME", () => HOMES[kind]!.replace("TILT", TILT))}
  attribute float aSeed; varying float vGlow; varying vec3 vColor2;
  void main() {
    float n = fbm(position * 1.7 + vec3(0., uTime * .22, 0.)), light, grain;
    vec3 p = place(position, aSeed, light, grain);
    vec4 view = modelViewMatrix * vec4(p, 1.);
    float facing = uTrip < 1. ? .5 : normalize(normalMatrix * p).z, wild = loose(fract(aSeed * 7.31));
    if (uTrip < 1.) wild = max(wild, pow(sin(turnOf(p, fract(aSeed * 7.31)) * 3.1416), .6));
    // Colour starts in the heart and thins out towards the skin.
    // Each particle takes the color or keeps its own: blue and amber light mixed would only be white.
    float share = uTint * mix(1.5, .75, smoothstep(.5, 1.6, length(p)));
    vGlow = mix(mix(.32, .10, atHome() * ${kind === "neural" ? "1." : "0."}), 1., smoothstep(-.7, 1., facing)) * ${kind === "neural" ? "(.35 + .65 * smoothstep(.3, .75, n))" : ".85"} * light * (.7 + uLevel * .8);
    vGlow = mix(vGlow, .75, wild) ${dust ? "* (.25 + .75 * wild)" : ""};
    vColor2 = mix(mix(uA, uB, smoothstep(.62, .82, ${kind === "neural" ? "n + uListen * .12" : "fract(aSeed * 53.7) * .75 + uListen * .1"})), uMood, smoothstep(0., .18, share - fract(aSeed * 29.7)));
    if (light > 1.1) vColor2 = mix(vColor2, uHot, .5);
    // Where the signal is torn, the colors slip apart.
    if (uGlitch > .2 && slice(p) > .5) vColor2 = mix(vColor2, fract(aSeed * 17.) < .5 ? vec3(0., .85, 1.) : vec3(1., .12, .29), .75);
    // In flight they are brighter, and those that come later are finer.
    vGlow *= 1. + .5 * wild; grain *= 1. + .35 * wild * fract(aSeed * 83.1);
    // The blast is made of everything he has swallowed: it shows the colors of the memories.
    vColor2 = mix(vColor2, .55 + .45 * cos(6.2832 * (fract(aSeed * 41.3) + vec3(0., .33, .67))), uNova.x * step(.35, fract(aSeed * 61.7)));
    vGlow = mix(vGlow, 1.25, uNova.x); grain *= 1. + uNova.x * (.7 + 1.1 * pow(fract(aSeed * 13.9), 4.));
    ${kind === "vortex" ? `// What is behind the hole cannot be seen.
    vec4 middle = modelViewMatrix * vec4(0., 0., 0., 1.);
    if (view.z < middle.z && uScatter < .5 && uTrip >= 1. && length(view.xy - middle.xy) < .66 * length(modelViewMatrix[0].xyz)) vGlow = 0.;` : ""}
    gl_PointSize = ${size.toFixed(2)} * (.45 + aSeed) * grain * uPixels / 1000. * (7.5 / -view.z) * length(modelViewMatrix[0].xyz);
       gl_Position = projectionMatrix * view;
  }`, /* glsl */ `
  varying float vGlow; varying vec3 vColor2; ${ISO}
  void main() { gl_FragColor = vec4(vColor2, iso() * vGlow); }`, {}, kind);

/** The size of one cell of the hole, and how far its picture reaches, in the units of the body. */
export const HOLE_CELL = 0.018, HOLE_REACH = 2.05;
/**
 * A black hole as it would look: light rays are followed from the eye through space that is bent by its mass. So the disk
 * behind it shows above and below the shadow, a thin ring of light runs around it, and the side that comes towards you is
 * brighter. Lengths inside the loop are in Schwarzschild radii.
 */
const HOLE = /* glsl */ `
  const float INNER = 2.55, OUTER = 8.4;
  vec4 disk(vec3 hit, vec3 way, vec3 n) {
    float r = length(hit);
    if (r < INNER || r > OUTER) return vec4(0.);
    vec3 x = vec3(1., 0., 0.), z = cross(x, n);
    float angle = atan(dot(hit, z), dot(hit, x)), spin = (1.7 + 1.5 * uThink + uLevel) / pow(r, 1.5) * 9.;
    // The inside turns faster than the outside. Two pictures that take turns keep it from winding up without end.
    float streaks = 0., sparks = 0.;
    for (int i = 0; i < 2; i++) {
      float phase = fract(uTime * .07 + float(i) * .5), turned = angle + spin * (phase - .5) * 2.2, share = 1. - abs(phase * 2. - 1.);
      vec2 around = vec2(cos(turned), sin(turned));
      float n1 = noise(vec3(r * 3.1, around * 1.7 + float(i) * 9.)), n2 = noise(vec3(r * 9., around * 3.4 + 20.)), n3 = noise(vec3(r * 24., around * 7. + 40.));
      streaks += share * (n1 * .5 + n2 * .32 + n3 * .22);
      // Matter comes in grains, like the rest of him.
      vec2 cell = vec2(r * 13., turned * r * 5.), id = floor(cell);
      float dice = fract(sin(dot(id, vec2(127.1, 311.7))) * 43758.5);
      sparks += share * step(.86, dice) * smoothstep(.5, .1, length(fract(cell) - .5)) * (.5 + dice);
    }
    float wave = 1. + uSpeak * uLevel * 1.2 * sin(r * 4.2 - uTime * 13.);
    float density = smoothstep(INNER, INNER + .5, r) * smoothstep(OUTER, OUTER * .45, r) * (.10 + 1.5 * streaks * streaks) * wave;
    // Light from what comes towards you is stronger, and light that climbs out of the hole gets weaker.
    float speed = min(.55, sqrt(.5 / (r - 1.)));
    float toward = dot(normalize(cross(n, hit)), -way), beam = sqrt(1. - speed * speed) / (1. - speed * toward);
    float power = pow(beam, 3.2) * sqrt(1. - 1. / r) * pow(INNER / r, 1.15);
    vec3 main_ = mix(uA, uMood, uTint * .75);
    float heat = clamp(power * 1.15, 0., 1.);
    vec3 tone = mix(main_ * vec3(.62, .42, .36), main_, smoothstep(.05, .38, heat)); tone = mix(tone, uHot, smoothstep(.42, 1., heat));
    vec3 light = tone * (density * power * 3.1 + sparks * density * power * 3.4) * (1. + uLevel * .9);
    return vec4(light, clamp(density * 1.25, 0., .96));
  }
  // The light that comes from one direction, and how much of what is behind it can be seen (0: all).
  vec4 hole(vec3 eye, vec3 way, int steps) {
    float unit = .228 * (1. - uListen * .10 + uLevel * .05);
    vec3 p = eye / unit, v = normalize(way);
    float near = -dot(p, v), side = dot(p, p) - near * near, far = 5.2 / .228;
    if (side > far * far * .3) return vec4(0.);
    // Space far away is as good as straight.
    p += v * max(0., near - sqrt(max(0., 144. - side)));
    vec3 h = cross(p, v); float bend = -1.5 * dot(h, h);
    vec3 n = normalize(vec3(0., cos(TILT), sin(TILT)));
    vec3 light = vec3(0.); float left = 1.; bool swallowed = false;
    for (int i = 0; i < steps; i++) {
      float r = length(p);
      if (r < 1.02) { swallowed = true; break; }
      if (left < .03 || (r > 12.2 && dot(p, v) > 0.)) break;
      float dt = clamp(r * .13, .05, 1.1) * 60. / float(steps);
      v += p * (bend / pow(r, 5.)) * dt;
      vec3 next = p + v * dt;
      float a = dot(p, n), b = dot(next, n);
      if (a * b < 0.) { vec4 seen = disk(mix(p, next, a / (a - b)), normalize(v), n); light += seen.rgb * left; left *= 1. - seen.a; }
      // Light that circles the hole before it gets away.
      light += mix(uA, uHot, .6) * exp(-abs(r - 1.55) * 7.) * dt * .16 * left;
      p = next;
    }
    return vec4(1. - exp(-light * 1.15), clamp(1. - left * (swallowed ? 0. : 1.), 0., 1.));
  }`.replaceAll("TILT", TILT);
/** How far a grain has gone into one of the other shapes: 0 is the hole itself. */
const SHAPED = "float shaped(float turn) { return mix(step(-.5, uFromA.x), step(-.5, uToA.x), smoothstep(turn * .5, turn * .5 + .5, uMorph)); }";
export const holeMaterial = (uniforms: CoreUniforms, steps: number) => material({ ...uniforms, uSteps: { value: steps } } as CoreUniforms, /* glsl */ `
  varying vec3 vEye, vWay, vAt; varying float vOld; varying vec2 vPlane;
  void main() {
    mat4 back = inverse(modelViewMatrix);
    // Drawn twice while he travels: what is left in the old place, and what has arrived in the new one.
    bool old = gl_InstanceID == 1; vec3 off = old ? uWay : vec3(0.); float size = old ? uShrink : 1.;
    vEye = ((back * vec4(0., 0., 0., 1.)).xyz - off) / size;
    vec3 right = normalize((back * vec4(1., 0., 0., 0.)).xyz), up = normalize((back * vec4(0., 1., 0., 0.)).xyz);
    vPlane = position.xy * ${(HOLE_REACH * 2).toFixed(2)};
    vec3 at = right * vPlane.x + up * vPlane.y;
    vWay = at - vEye; vAt = at; vOld = float(old);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(at * size + off, 1.);
    if ((old && uTrip >= 1.) || uScatter >= 1. || (uFromA.x > -.5 && uToA.x > -.5) || (uMorph >= 1. && uToA.x > -.5)) gl_Position = vec4(2., 2., 2., 1.);
  }`, /* glsl */ `
  varying vec3 vEye, vWay, vAt; varying float vOld; varying vec2 vPlane; uniform int uSteps;
  ${HOLE} ${SHAPED}
  void main() {
    float seed = cellSeed(vec3(vPlane, 0.), ${HOLE_CELL}), turn = grainTurn(vAt, seed);
    if (loose(seed) > 0. || (vOld > .5 ? turn > 0. : turn < 1.) || shaped(seed) > 0.) discard;
    gl_FragColor = hole(vEye, vWay, uSteps);
  }`, { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor, depthTest: true });

/** Where a grain is that has let go, and how free it is. The own place of the grain is `own`. */
const FLOWN = /* glsl */ `
  vec3 flown(vec3 own, vec3 at, vec3 l, float seed, out float free) {
    float s = loose(seed), e = grainTurn(at, seed);
    vec3 p = mix(own, cloud(own, l), s);
    free = max(s, sin(e * 3.1416) * step(e, .9999));
    if (uTrip < 1.) p = travel(p, l, e);
    if (uNova.x + uNova.y + uNova.z > 0.) { p = mix(p * (1. - uNova.z * .97), thrown(p, l), uNova.x) + (stir(uint(seed * 9999.) + uint(uTime * 40.)) - .5) * uNova.y * .5; }
    return uGlitch > 0. ? torn(p) : p;
  }`;
const GRAIN = /* glsl */ `varying vec3 vTone; ${ISO} void main() { gl_FragColor = vec4(vTone, iso()); }`;
/** The hole as grains, one for each cell of its picture. The color of each is worked out like the picture itself. */
export const holeGrains = (uniforms: CoreUniforms, cell: number) => material(uniforms, /* glsl */ `
  varying vec3 vTone;
  ${HOLE} ${SHAPED} ${FLOWN}
  void main() {
    mat4 back = inverse(modelViewMatrix);
    vec3 right = normalize((back * vec4(1., 0., 0., 0.)).xyz), up = normalize((back * vec4(0., 1., 0., 0.)).xyz), at = right * position.x + up * position.y;
    float seed = cellSeed(position, ${HOLE_CELL}), m = shaped(seed), free;
    vec3 l = luckOf(seed + position.x * .013), own = at;
    if (m > 0.) {
      float turn = smoothstep(seed * .5, seed * .5 + .5, uMorph);
      own = mix(uFromA.x < -.5 ? at : form(uFromA, uFromB, l, uTime), uToA.x < -.5 ? at : form(uToA, uToB, l, uTime), turn)
        + (vec3(noise(at * 2. + 5.), noise(at * 2. + 25.), noise(at * 2. + 45.)) - .5) * sin(turn * 3.1416) * 1.6;
    }
    vec3 p = flown(own, at, l, seed, free);
    free = max(free, m);
    gl_Position = vec4(2., 2., 2., 1.); gl_PointSize = 1.; vTone = vec3(0.);
    // In a new shape there would be far too many of them.
    if (free <= 0. || (m > .6 && l.x > .3)) return;
    vec3 eye = (back * vec4(0., 0., 0., 1.)).xyz, tone = m < 1. ? hole(eye, at - eye, 30).rgb : vec3(0.);
    float bright = max(tone.r, max(tone.g, tone.b));
    if (m < .99 && bright < .035) return;
    tone = mix(tone * (.9 + .5 / (.35 + bright)), mix(mix(uA, uB, step(.8, l.y)), uMood, uTint * .8) * .8, m);
    vec4 view = modelViewMatrix * vec4(p, 1.);
    // Where he is small they lie on top of each other, and all of them at full strength would only be a bright patch.
    float wide = ${cell.toFixed(3)} * uPixels * .5 * projectionMatrix[1][1] / -view.z * length(modelViewMatrix[0].xyz);
    vTone = tone * mix(1., clamp(wide / 3., .16, 1.), free);
    gl_PointSize = max(1.5, wide * (.8 + 1.1 * free * l.z));
    gl_Position = projectionMatrix * view;
  }`, GRAIN, {}, "vortex");

/** Links between points, with pulses running along them. */
export const linksMaterial = (uniforms: CoreUniforms) => material(uniforms, /* glsl */ `
  attribute float aAlong; attribute float aSeed; varying float vAlong; varying float vSeed; varying float vFade, vTurn;
  void main() {
    vAlong = aAlong; vSeed = aSeed;
    vec3 p = pulse(position, fbm(position * 1.7 + vec3(0., uTime * .22, 0.)));
    // They let go before anything moves, so nothing is ever drawn out into lines.
    float ball = atHome() * max(0., 1. - uScatter * 5.);
    if (uGlitch > 0.) p = torn(p);
    vFade = mix(.35, 1., smoothstep(-1., 1., normalize(normalMatrix * position).z)) * ball * ball;
    p = hop(p, vTurn);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.);
  }`, /* glsl */ `
  varying float vAlong; varying float vSeed; varying float vFade, vTurn;
  void main() {
    float head = fract(uTime * (.18 + vSeed * .35) + vSeed * 7.);
    float pulse = smoothstep(.16, 0., abs(vAlong - head)) * step(.45 - uThink * .4 - uSpeak * .25, fract(vSeed * 13.7));
    gl_FragColor = vec4(mix(mix(uA, uMood, step(vSeed, uTint * 1.3)), mix(uHot, uMood, uTint * .7), pulse), (.17 + pulse * (.55 + uThink * .4 + uLevel * .6)) * vFade * (smoothstep(.12, 0., vTurn) + smoothstep(.88, 1., vTurn)));
  }`);

/** Flat ring segments. */
export const ringMaterial = (uniforms: CoreUniforms, second: boolean, strength: number) => material(uniforms, /* glsl */ `
  varying float vFade;
  void main() {
    vec4 view = modelViewMatrix * vec4(position * (1. + uLevel * .05), 1.);
    vFade = mix(.3, 1., smoothstep(-8.6, -5., view.z));
    gl_Position = projectionMatrix * view;
  }`, /* glsl */ `
  varying float vFade;
  void main() { gl_FragColor = vec4(${second ? "uB" : "uA"}, ${strength.toFixed(2)} * vFade * (.75 + uLevel * .6)); }`, { side: THREE.DoubleSide });

const LIQUID_CELL = 0.02;
/** A surface that is clear in the middle and lit at the rim, like a soap film. */
export const glassMaterial = (uniforms: CoreUniforms, strength: number, detail: number) => material(uniforms, /* glsl */ `
  varying vec3 vView; varying float vN, vOld; varying vec3 vPos, vAt;
  void main() {
    float n = fbm(position * ${detail.toFixed(2)} + vec3(uTime * .16, uTime * .24, 0.));
    vec3 p = skinned(pulse(position, n)) + normalize(position) * (n - .5) * .34;
    if (uGlitch > 0.) p = torn(p);
    // Drawn twice while he travels, like the hole.
    vPos = p; vAt = position; vOld = float(gl_InstanceID);
    if (vOld > .5) p = p * uShrink + uWay;
    vec4 view = modelViewMatrix * vec4(p, 1.);
    vView = view.xyz; vN = n;
    gl_Position = (vOld > .5 && uTrip >= 1.) || uScatter >= 1. ? vec4(2., 2., 2., 1.) : projectionMatrix * view;
  }`, /* glsl */ `
  varying vec3 vView; varying float vN, vOld; varying vec3 vPos, vAt;
  void main() {
    vec3 normal = normalize(cross(dFdx(vView), dFdy(vView)));
    float seed = cellSeed(vAt, ${LIQUID_CELL}), turn = grainTurn(vAt, seed);
    if (loose(seed) > 0. || (vOld > .5 ? turn > 0. : turn < 1.)) discard;
    float facing = abs(dot(normal, normalize(-vView)));
    float rim = pow(1. - facing, 2.2);
    float band = .5 + .5 * sin(vN * 22. + uTime * .8 + vPos.y * 2.);
    vec3 color = mix(uA, uB, smoothstep(.25, .8, band * .6 + (1. - facing) * .5));
    color = mix(mix(color, uMood, uTint * .55 * facing), uHot, pow(facing, 26.) * .8);
    gl_FragColor = vec4(color, (rim * 1.05 + band * .10 + pow(facing, 26.) * .45) * ${strength.toFixed(2)} * (.8 + uLevel * .6));
  }`);

/** The liquid as grains: they lie on both of its skins and wear the colors that the skin has there. */
export const liquidGrains = (uniforms: CoreUniforms, size: number) => material(uniforms, /* glsl */ `
  attribute float aSeed; varying vec3 vTone;
  ${FLOWN}
  void main() {
    bool within = length(position) < 1.;
    float n = fbm(position * (within ? 2.1 : 1.15) + vec3(uTime * .16, uTime * .24, 0.)), seed = cellSeed(position, ${LIQUID_CELL}), free;
    vec3 l = luckOf(aSeed), p = flown(skinned(pulse(position, n)) + normalize(position) * (n - .5) * .34, position, l, seed, free);
    vec4 view = modelViewMatrix * vec4(p, 1.);
    float facing = abs(dot(normalize(normalMatrix * position), normalize(-view.xyz))), band = .5 + .5 * sin(n * 22. + uTime * .8 + position.y * 2.);
    vec3 color = mix(uA, uB, smoothstep(.25, .8, band * .6 + (1. - facing) * .5));
    color = mix(mix(color, uMood, uTint * .55 * facing), uHot, step(.9, l.x) * .8);
    vTone = color * (.35 + .75 * pow(1. - facing, 1.6) + .35 * band * free);
    gl_PointSize = ${size.toFixed(2)} * (.5 + l.y) * uPixels / 1000. * (7.5 / -view.z) * length(modelViewMatrix[0].xyz);
    gl_Position = free <= 0. ? vec4(2., 2., 2., 1.) : projectionMatrix * view;
  }`, GRAIN, {}, "liquid");

/** Stacked outlines, like the contour lines of a planet that is not there. */
export const contourMaterial = (uniforms: CoreUniforms) => material(uniforms, /* glsl */ `
  varying float vFade, vTurn; varying float vScan;
  void main() {
    float n = fbm(vec3(position.xz * 1.5, position.y * 2.2 + uTime * .2));
    vec3 p = skinned(pulse(position, n));
    if (uGlitch > 0.) p = torn(p);
    p.xz *= 1. + (n - .5) * (.28 + uLevel * .5);
    p = hop(p, vTurn);
    vec4 view = modelViewMatrix * vec4(p, 1.);
    vFade = mix(.07, 1., smoothstep(-.35, .9, normalize(normalMatrix * position).z)) * max(0., 1. - uScatter * 2.5);
    vScan = smoothstep(.16, 0., abs(position.y - sin(uTime * .55) * 1.5));
    gl_Position = projectionMatrix * view;
  }`, /* glsl */ `
  varying float vFade, vTurn; varying float vScan;
  void main() { gl_FragColor = vec4(mix(mix(uA, uMood, uTint * .6), uHot, vScan), vFade * (.42 + vScan * .58 + uLevel * .3) * (smoothstep(.12, 0., vTurn) + smoothstep(.88, 1., vTurn))); }`);

const PLATE = /* glsl */ `
  attribute vec3 aDir; attribute float aSeed, aSize; uniform float uSlip;
  varying vec3 vNormal2; varying vec3 vView; varying vec3 vOut; varying vec2 vEdge;
  void main() {
    float flutter = sin(uTime * (.8 + aSeed) + aSeed * 40.), wave = max(0., sin(acos(clamp(aDir.y, -1., 1.)) * 5. - uTime * 7.));
    float open = uThink * (.16 + .22 * aSeed) + uLevel * .34 * (.4 + .6 * wave * uSpeak + .4 * aSeed) - uListen * .04 + flutter * .015;
    vec3 own = aDir * (1.42 + open), middle = own;
    if (uFromA.x > -.5 || uToA.x > -.5) {
      vec3 l = luckOf(aSeed);
      middle = mix(uFromA.x < -.5 ? own : form(uFromA, uFromB, l, uTime), uToA.x < -.5 ? own : form(uToA, uToB, l, uTime), smoothstep(aSeed * .5, aSeed * .5 + .5, uMorph));
    }
    middle = disperse(middle, aSeed);
    vec3 n = normalize(middle + 1e-4 + (vec3(fract(aSeed * 17.), fract(aSeed * 43.), fract(aSeed * 71.)) - .5) * (uThink * flutter * .9 + uScatter * 2.5));
    vec3 side = normalize(cross(abs(n.y) > .95 ? vec3(1., 0., 0.) : vec3(0., 1., 0.), n)), up = cross(n, side);
    // Some plates drop out for a moment, a few swell.
    float dice = fract(sin(aSeed * 370.7 + uTick * 11.3) * 43758.5), size = aSize;
    if (uGlitch > .2) size *= dice > .92 ? 0. : dice < .05 ? 1. + uGlitch : 1.;
    vec3 p = middle + (side * position.x + up * position.y + n * position.z) * size * (1. - uScatter * .45);
    p.xy += vec2(uSlip * (.03 + .17 * uGlitch), abs(uSlip) * uGlitch * .03);
    vOut = normalize(normalMatrix * n);
    vNormal2 = normalize(normalMatrix * (side * normal.x + up * normal.y + n * normal.z));
    vec4 view = modelViewMatrix * vec4(p, 1.);
    vView = view.xyz; vEdge = position.xy;
    gl_Position = projectionMatrix * view;
  }`;
/** The same plates in cyan or red, a little beside him, like a picture whose colors have slipped. */
export const ghostMaterial = (uniforms: CoreUniforms, side: number) => material({ ...uniforms, uSlip: { value: side } } as CoreUniforms, PLATE, `void main() { gl_FragColor = vec4(${side < 0 ? "0., .85, 1." : "1., .12, .29"}, .05 + uGlitch * .34); }`, {}, "shards");
/** Armour plates: dark metal, lit from inside through the gaps. */
export const plateMaterial = (uniforms: CoreUniforms) => material({ ...uniforms, uSlip: { value: 0 } } as CoreUniforms, PLATE, /* glsl */ `
  varying vec3 vNormal2; varying vec3 vView; varying vec3 vOut; varying vec2 vEdge;
  void main() {
    vec3 toEye = normalize(-vView);
    float key = max(dot(vNormal2, normalize(vec3(-.5, .8, .6))), 0.);
    float shine = pow(max(dot(reflect(-normalize(vec3(-.5, .8, .6)), vNormal2), toEye), 0.), 18.);
    float rim = pow(1. - abs(dot(vNormal2, toEye)), 2.5);
    float edge = smoothstep(.62, .98, length(vEdge) / .15);
    vec3 steel = vec3(.045, .04, .045) + vec3(.30, .27, .27) * key + uB * shine * .7;
    vec3 color = steel + mix(uA, uMood, uTint * .7) * (rim * .55 + edge * (.22 + uLevel * .9 + uThink * .5));
    // The inside of a plate glows; the outside is metal.
    if (dot(vOut, toEye) < 0.) color = mix(uA, uMood, uTint) * (.16 + .5 * uLevel + edge * .3);
    gl_FragColor = vec4(color, 1.);
  }`, { transparent: false, depthWrite: true, blending: THREE.NormalBlending, side: THREE.DoubleSide }, "shards");

/** Where a cube belongs in a figure (figures.ts), which way it faces there, and how large it is. It takes the place of FORM, so that the shader stays small and is ready soon. */
const SEAT = `${BASICS}
  vec3 skin(vec4 a, vec4 b, vec3 d, float t) { return d; }
  uniform highp sampler2D uSeatsA, uSeatsB;
  vec3 seat(highp sampler2D seats, vec2 info, out vec3 n, out vec2 look) {
    int count = int(info.x + .5), at = gl_VertexID; bool spare = at >= count; at = (at * 7919) % count;
    vec4 s = texelFetch(seats, ivec2(at % 128, at / 128), 0);
    float code = floor(s.w * .5), c = mod(code, 128.), b = mod(floor(code / 128.), 128.), a = floor(code / 16384.);
    n = normalize(vec3(a, b, c) - 63.99); look = vec2(spare ? 0. : info.y * 1.02, mod(s.w, 2.));
    return s.xyz;
  }`;
/**
 * An eye of cubes. At rest they lie flush and look like solid metal. Now and then a wave runs from the lens to the back,
 * lifts them and shows the light between them; while he speaks there is one wave after the other. The lens opens when he
 * listens and narrows when he thinks, and the plates lift off the light inside.
 */
export const eyeMaterial = (uniforms: CoreUniforms, kind: "eye" | "slit", cell: number) => material(uniforms, /* glsl */ `
  ${TUMBLE} ${STUDIO}
  attribute vec3 aOut, aLook;
  varying mat3 vTurn; varying vec3 vMetal, vLight, vShine;
  void main() {
    float seed = aLook.x, kind = aLook.y; vec3 l = luckOf(seed), own = position, n = normalize(position + 1e-4); // The cube in the exact middle has no direction.
    float flat_ = length(own.xy), down = acos(clamp(n.z, -1., 1.)), shut = 0., line = 0., deep = 0., dial = 0.;
    vec3 glow = mix(uA, uMood, smoothstep(.28, .62, uTint) * .9);
    if (kind > 6.5 || kind == 3.) n = vec3(0., 0., 1.);
    // He blinks, quickly and never quite regularly.
    float beat = uTime / 4.7, blink = step(.45, fract(sin(floor(beat) * 91.7) * 4375.3)) * smoothstep(0., .02, fract(beat)) * (1. - smoothstep(.03, .07, fract(beat)));
    ${kind === "eye" ? /* glsl */ `
    const float LIDS = ${(LIDS * SIZE).toFixed(4)};
    float open = clamp(.40 + .30 * uListen - .17 * uThink + .30 * uLevel + .015 * sin(uTime * 1.1), .12, .86) * (1. - .85 * blink);
    if (kind == 7.) {
      // Twelve lids, turned into each other like those of a camera.
      float a = atan(own.y, own.x) + open * 1.5, part = 6.2832 / 12., near = mod(a, part) - part * .5, edge = LIDS * open * cos(part * .5) / cos(near);
      deep = flat_ - edge; if (deep < 0.) shut = 1.;
      float fold = fract((a - (flat_ / LIDS - open) * 1.35) / part);
      line = smoothstep(.09, .02, fold) * .8; n = normalize(vec3((fold - .5) * .9 * own.y / LIDS, -(fold - .5) * .9 * own.x / LIDS, 1.));
    }
    if (kind > 7.5) { dial = uTime * .10; own.xy = spun(own.xy, dial); }
    if (kind == 9.) line = .55 + .45 * step(.5, fract(atan(position.y, position.x) / 6.2832 * 3. - uTime * .25));` : /* glsl */ `
    float open = clamp(.34 + .34 * uListen - .14 * uThink + .42 * uLevel + .02 * sin(uTime * 1.7), .08, .92) * (1. - .9 * blink);
    if (kind == 7.) {
      float high = 1. - pow(own.y / ${(SLIT.high * SIZE).toFixed(4)}, 2.), edge = ${(SLIT.wide * SIZE).toFixed(4)} * open * max(0., high);
      deep = abs(own.x) - edge; if (deep < 0. && high > 0.) shut = 1.;
      line = smoothstep(.75, 1., fract((abs(own.x) * 1.6 + abs(own.y) * .35) * 6.)) * .35; n = normalize(vec3(sign(own.x) * .5, 0., 1.));
    }`}
    // The plates stand off the light while he thinks, and with his voice.
    own += aOut * (uThink * (.05 + .13 * fract(dot(aOut, vec3(7.3, 3.1, 5.7)))) + uLevel * .12 * uSpeak);
    // One slow wave every seven seconds, and quick ones out of his voice.
    float run = fract(uTime / 7.) * 7. * .95 - .25, calm_ = exp(-pow((down - run) / .13, 2.)), voice = pow(.5 + .5 * sin(down * 7. - uTime * 8.), 3.) * uSpeak * min(1., uLevel * 1.8);
    float crest = clamp(calm_ + voice, 0., 1.) * (kind == 6. ? 0. : 1.);
    own += n * crest * (.05 + .13 * l.x * l.x) * (kind == 7. ? .3 : 1.);
    // As something else: each cube has a seat in the figure, and those without one wait inside.
    float shape = 0., size = ${cell.toFixed(4)} * aLook.z, shine = 0.;
    if (uFromA.x > -.5 || uToA.x > -.5) {
      float m = smoothstep(l.z * .5, l.z * .5 + .5, uMorph), a = 0., b = 0.; vec3 na = n, nb = n;
      vec3 from = own, to = own; vec2 sa = vec2(size * (1. - shut), 0.), sb = sa;
      if (uFromA.x > -.5) { from = seat(uSeatsA, uFromA.yz, na, sa); a = 1.; }
      if (uToA.x > -.5) { to = seat(uSeatsB, uToA.yz, nb, sb); b = 1.; }
      float fly = sin(m * 3.1416);
      own = mix(from, to, m) + sin(vec3(3.1, 2.3, 2.7) * from.yzx + l * 6.2832 + uTime) * fly * .55;
      shape = mix(a, b, m); shut = 0.; n = normalize(mix(na, nb, m) + 1e-4); size = mix(sa.x, sb.x, m); shine = mix(sa.y, sb.y, m);
      crest = max(crest * (1. - shape), fly);
    }
    float free = max(loose(fract(seed * 7.31)), max(uNova.x, uNova.y * 1.5));
    if (uTrip < 1.) free = max(free, sin(turnOf(own, fract(seed * 7.31)) * 3.1416));
    vec3 p = disperse(own, seed);
    // He comes together out of nothing: the first ones are specks. After the burst all of them hang in the air.
    float gone = uNova.x + uNova.z > 0. ? 0. : uScatter;
    size *= (1. - shut) * (1. - .25 * free * l.y) * (1. + uNova.x * 1.6 * l.z) * (1. - smoothstep(.72 + .2 * l.x, .8 + .2 * l.x, gone));
    if (uTrip < 1.) size *= mix(uShrink, 1., turnOf(own, fract(seed * 7.31)));
    vec4 view = modelViewMatrix * vec4(p, 1.); float scale = length(modelViewMatrix[0].xyz);
    gl_Position = projectionMatrix * view; gl_PointSize = size * scale * 1.7320508 * uPixels * .5 * projectionMatrix[1][1] / -view.z;
    vec3 vN = normalize(normalMatrix * n);
    // The far side of a whole body is never seen.
    if (size < .001 || (free <= 0. && shape <= 0. && dot(normalize(normalMatrix * (position + 1e-4)), normalize(view.xyz)) > .45)) { gl_Position = vec4(2., 2., 2., 1.); return; }
    vTurn = upright(modelViewMatrix) * (dial > 0. ? tumble(vec3(0., 0., 1.), dial) : mat3(1.)) * tumble(l - .5, crest * (l.y - .5) * 1.6 + free * (2. + 6. * l.x + uTime * (l.y - .5) * 3.));
    vec3 steel = kind < .5 ? vec3(.10, .115, .145) : kind < 1.5 ? vec3(.27, .295, .345) : kind < 2.5 ? vec3(.62, .66, .73) : kind < 3.5 ? vec3(.80, .86, .95) : vec3(.035, .04, .055);
    ${kind === "slit" ? "steel *= vec3(.92, .72, .70); if (kind < .5) steel *= .8;" : ""}
    // As a figure all of them are of one bright metal, so that its form can be read.
    vMetal = mix(steel, vec3(.42, .47, .56), shape) * (.94 + .12 * l.z);
    // The lamps of the studio are worked out once for each cube, not for each pixel.
    vShine = vMetal * studio(normalize(vN + (l - .5) * .12), vec3(0., 0., 1.)) + mix(uA, uMood, uTint * .7) * pow(1. - max(vN.z, 0.), 2.5) * (.10 + .30 * max(-vN.y, vN.x));
    // Light runs along the seams, and what stands near the lens catches some of it.
    float pulse_ = pow(.5 + .5 * sin(position.x * 5. + position.y * 7. - position.z * 6. - uTime * 2.2), 6.);
    // Behind the lens there is nothing but light.
    bool within = kind == 6. && position.z > -.1 && flat_ < ${((LIDS + 0.24) * SIZE).toFixed(3)};
    float light = within ? 1.1 + uLevel : kind == 6. ? .34 + .9 * pulse_ + uThink * .5 + uLevel * 1.4 : kind == 5. ? 1.5 : kind == 3. ? .22 + uLevel * .5 : kind == 7. ? line * (.35 + uLevel) + exp(-max(0., deep) * 16.) * (.9 + uLevel) + .02 : kind > 8.5 ? line : 0.;
    light += crest * (.22 + .85 * l.x * l.x) * (1. - .7 * shape) + free * (.15 + .7 * step(.72, l.y)) + shape * (.03 + 1.25 * shine + .55 * pow(max(0., 1. - abs(own.y - (mod(uTime * .9, 5.) - 2.5)) * 3.5), 2.));
    vLight = mix(glow, uHot, clamp(light - .75, 0., ${kind === "slit" ? ".22" : ".7"})) * light;
    if (uGlitch > .2 && slice(p) > .62) vLight += uA * (.25 + .6 * step(.7, l.x));
    vLight = mix(vLight, .55 + .45 * cos(6.2832 * (fract(seed * 41.3) + vec3(0., .33, .67))), uNova.x * step(.35, fract(seed * 61.7)));
  }`, /* glsl */ `
  varying mat3 vTurn; varying vec3 vMetal, vLight, vShine; ${CUBE}
  void main() {
    float edge; vec3 side = cube(vTurn, edge); float lit = .22 + .78 * max(dot(side, vec3(-.342, .733, .587)), 0.);
    vec3 c = vMetal * lit * .55 + vShine * (.62 + .55 * lit);
    // The joints between the cubes are a little darker, until light comes through them.
    c *= 1. - .34 * smoothstep(.70, 1., edge);
    c += vLight * (.55 + .45 * lit + .5 * smoothstep(.72, 1., edge));
    gl_FragColor = vec4(c, 1.);
  }`, { transparent: false, depthWrite: true, blending: THREE.NormalBlending }, kind, SEAT);
/** How large one cube of an eye is. */
export const eyeCell = (compact: boolean) => (compact ? 0.062 : 0.034);

/** Everything that has to be compiled for a body, so that it can be made ready before it is shown. */
export const bodyMaterials = (kind: CoreKind, uniforms: CoreUniforms, compact: boolean) => {
  const size = (full: number, small: number) => (compact ? small : full), dust = (full: number) => ({ dustMaterial: pointsMaterial(uniforms, kind, compact ? full * 1.5 : full, true) });
  switch (kind) {
    case "neural": return { material: pointsMaterial(uniforms, kind, size(8.5, 13)), web: linksMaterial(uniforms) };
    case "liquid": return { outer: glassMaterial(uniforms, 0.95, 1.15), inner: glassMaterial(uniforms, 0.7, 2.1), grains: liquidGrains(uniforms, size(5.4, 9)) };
    case "contour": return { material: contourMaterial(uniforms), ...dust(6) };
    case "shards": return { material: plateMaterial(uniforms), cyan: ghostMaterial(uniforms, -1), red: ghostMaterial(uniforms, 1), ...dust(9) };
    case "vortex": return { hole: holeMaterial(uniforms, compact ? 44 : 60), grains: holeGrains(uniforms, HOLE_CELL * size(1.25, 2)), material: pointsMaterial(uniforms, kind, size(5.2, 9)) };
    case "eye": case "slit": return { material: eyeMaterial(uniforms, kind, eyeCell(compact)) };
    default: return { material: pointsMaterial(uniforms, kind, size(6.2, 10)) };
  }
};

/** A thin ring, for the wave that runs out when he explodes or arrives. */
export function ringTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 256;
  const context = canvas.getContext("2d")!, gradient = context.createRadialGradient(128, 128, 0, 128, 128, 128);
  for (const [stop, alpha] of [[0, 0], [0.62, 0.03], [0.86, 0.22], [0.945, 1], [0.965, 0.35], [1, 0]]) gradient.addColorStop(stop, `rgba(255,255,255,${alpha})`);
  context.fillStyle = gradient;
  context.fillRect(0, 0, 256, 256);
  return new THREE.CanvasTexture(canvas);
}

/** Soft round light. Drawn as a sprite so it always faces the camera. */
export function glowTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const context = canvas.getContext("2d")!;
  const gradient = context.createRadialGradient(64, 64, 0, 64, 64, 64);
  for (const [stop, alpha] of [[0, 1], [0.12, 0.62], [0.32, 0.2], [0.62, 0.05], [1, 0]]) gradient.addColorStop(stop, `rgba(255,255,255,${alpha})`);
  context.fillStyle = gradient;
  context.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(canvas);
}
