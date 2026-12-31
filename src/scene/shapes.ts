/**
 * Endless shapes for clouds of particles. A shape is a family and seven random numbers, so there is always a new one. The
 * graphics chip works out where each particle belongs, which costs nothing while a shape stands still in memory.
 */
export type Shape = { a: [family: number, number, number, number]; b: [number, number, number, number]; /** Thin from the side, so it should sway instead of spin. */ flat: boolean };

const SUPER = 0, WAVY = 1, SOLID = 2, KNOT = 3, STRANDS = 4, SEA = 5, GALAXY = 6, LOOP = 7, BAND = 8, FLOWER = 9, LATTICE = 10;
/** Shapes with a skin around one middle. A closed surface can take these too, not only loose particles. */
const SKINS = [SUPER, WAVY, SOLID];
const ALL = [SUPER, WAVY, SOLID, KNOT, STRANDS, SEA, GALAXY, LOOP, BAND, FLOWER, LATTICE];
const FLAT = [SEA, GALAXY, FLOWER, BAND];
/** Family -1 is the body's own form. */
export const HOME: Shape = { a: [-1, 0, 0, 0], b: [0, 0, 0, 1], flat: false };

/** A new shape, never of the same family as the last one. */
export function randomShape(last: Shape = HOME, skins = false, random = Math.random): Shape {
  const from = (low: number, high: number) => low + random() * (high - low);
  const whole = (low: number, high: number) => Math.floor(from(low, high + 1));
  const choices = (skins ? SKINS : ALL).filter((family) => family !== last.a[0]);
  const family = choices[Math.floor(random() * choices.length)];
  const flat = FLAT.includes(family);
  const make = (a: [number, number, number], b: [number, number, number, number]): Shape => ({ a: [family, ...a], b, flat });
  switch (family) {
    case SUPER: {
      const round = from(1, 3.2), soft = from(0.9, 3.4), round2 = from(1, 3.2), soft2 = from(0.9, 3);
      // The furthest that it reaches is known, so every one of them comes out equally large.
      const far = (n1: number, n2: number) => Math.max(1, 2 ** ((n2 / 2 - 1) / n1));
      return make([whole(2, 12), round, soft], [whole(2, 9), round2, soft2, 1.6 / (far(round, soft) * far(round2, soft2))]);
    }
    case WAVY: return make([whole(2, 9), whole(2, 7), from(1, 6)], [from(0.12, 0.42), from(0.05, 0.22), from(0.4, 1.4), 1.15]);
    case SOLID: return make([whole(0, 4), from(-0.7, 0.7) * whole(0, 1), from(0.3, 0.75)], [0, 0, 0, 1.1]);
    case KNOT: { const [p, q] = [[2, 3], [3, 2], [2, 5], [3, 4], [5, 2], [3, 5], [4, 3], [5, 3], [1, 6], [2, 7]][whole(0, 9)]; return make([p, q, from(0.05, 0.17)], [from(0.28, 0.55), 0, 0, 1.08]); }
    case STRANDS: return make([whole(1, 6), from(1, 3.4), from(0.45, 0.95)], [whole(0, 1), from(-0.65, 0.65), from(0.03, 0.09), whole(1, 3)]);
    case SEA: return make([from(0.8, 2.8), from(0.8, 3), from(0.12, 0.34)], [from(0, 4), from(0, 0.3), from(0.8, 2), from(0.45, 0.8)]);
    case GALAXY: return make([whole(2, 6), from(1, 3), from(0.35, 1.1)], [from(0.15, 0.6), 0, 0, from(0.6, 1)]);
    case LOOP: return make([whole(1, 4), whole(1, 5), whole(1, 3)], [from(0.3, 2.8), from(0.05, 0.2), 0, 1.28]);
    case BAND: return make([whole(1, 5), from(0.25, 0.6), whole(0, 7)], [from(0.02, 0.14), 0, 0, from(0.6, 1.1)]);
    case FLOWER: return make([whole(3, 11), from(0.35, 1), from(0.2, 0.75)], [whole(1, 3), from(0.03, 0.12), 0, from(0.7, 1.05)]);
    default: return make([whole(2, 5), from(-0.6, 0.6) * whole(0, 1), from(0.01, 0.035)], [0, 0, 0, 0.92]);
  }
}

/** Small tools that every body uses. */
export const BASICS = /* glsl */ `
  // Three real random numbers out of one: a sine would repeat them, and particles would line up in rows.
  vec3 stir(uint seed) {
    uvec3 v = uvec3(seed, 11u, 7u) * 1664525u + 1013904223u;
    v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; v ^= v >> 16u; v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
    return vec3(v) / 4294967295.;
  }
  vec2 spun(vec2 v, float a) { float c = cos(a), s = sin(a); return vec2(c * v.x - s * v.y, s * v.x + c * v.y); }
  vec3 onBall(vec3 l) { float y = l.y * 2. - 1., r = sqrt(max(0., 1. - y * y)); return vec3(cos(l.x * 6.2832) * r, y, sin(l.x * 6.2832) * r); }
`;
/** `skin` puts a direction on a closed surface; `form` places a particle by three random numbers of its own. Both are about 1.5 in radius. */
export const FORM = /* glsl */ `${BASICS}
  float bent(float x, float n1, float n2) { return pow(pow(abs(cos(x)), n2) + pow(abs(sin(x)), n2), -1. / n1); }
  // The flat faces of the five regular solids.
  float faces(vec3 d, float which) {
    vec3 q = abs(d);
    if (which < .5) return max(max(d.x + d.y + d.z, d.x - d.y - d.z), max(-d.x + d.y - d.z, -d.x - d.y + d.z)) * .866;
    if (which < 1.5) return max(q.x, max(q.y, q.z));
    float octa = (q.x + q.y + q.z) * .57735;
    if (which < 2.5) return octa;
    if (which < 3.5) return max(dot(q, vec3(0., .52573, .85065)), max(dot(q, vec3(.52573, .85065, 0.)), dot(q, vec3(.85065, 0., .52573))));
    return max(octa, max(dot(q, vec3(0., .35682, .93417)), max(dot(q, vec3(.35682, .93417, 0.)), dot(q, vec3(.93417, 0., .35682)))));
  }
  vec3 skin(vec4 a, vec4 b, vec3 d, float t) {
    if (a.x < .5) return d * bent(a.y * atan(d.z, d.x) * .25, a.z, a.w) * bent(b.x * asin(clamp(d.y, -1., 1.)) * .25, b.y, b.z) * b.w;
    if (a.x < 1.5) return d * b.w * (1. + b.x * sin(a.y * atan(d.z, d.x) + t * b.z) * sin(a.z * d.y * 1.6 - t * .5) * (1. - d.y * d.y) + b.y * cos(a.w * d.y * 2. - t * 1.3));
    vec3 p = d * b.w / max(.2, faces(d, a.y));
    p.xz = spun(p.xz, a.z * p.y);
    return p;
  }
  vec3 form(vec4 a, vec4 b, vec3 l, float t) {
    float turn = l.x * 6.2832;
    vec3 fuzz = vec3(fract(l.x * 97.), fract(l.y * 71.), fract(l.z * 53.)) - .5;
    if (a.x < 2.5) {
      vec3 p = skin(a, b, onBall(l), t);
      // Some of them make a smaller one inside, which turns the other way.
      if (l.z < .22) { p *= a.x > 1.5 ? a.w : .48; p.xz = spun(p.xz, t * -.9); }
      return p;
    }
    if (a.x < 3.5) {
      float u = turn + t * .12, r = 1. + b.x * cos(a.z * u);
      return (vec3(r * cos(a.y * u), b.x * 1.25 * sin(a.z * u), r * sin(a.y * u)) + normalize(fuzz + 1e-4) * a.w * sqrt(l.z)) * b.w;
    }
    if (a.x < 4.5) {
      float h = l.y * 2. - 1., strand = floor(l.x * a.y) / a.y * 6.2832, r = a.w * (1. + b.y * cos(h * 3.1416 * b.w));
      float way = 1.;
      // Rungs between the strands.
      if (b.x > .5 && l.z < .24) { h = (floor(l.y * 24.) + .5) / 12. - 1.; r = a.w * (1. + b.y * cos(h * 3.1416 * b.w)); way = fract(l.x * a.y) * 2. - 1.; }
      float at = strand + h * a.z * 3.1416 + t * .8;
      return vec3(cos(at) * r * way, h * 1.65, sin(at) * r * way) + fuzz * b.z * 1.6;
    }
    if (a.x < 5.5) {
      vec2 g = (l.xy - .5) * vec2(4., 3.);
      vec3 p = vec3(g.x, a.w * sin(g.x * a.y + t * b.z) + a.w * .7 * sin(g.y * a.z - t * 1.1 + g.x) + b.y * sin(length(g) * b.x * 2. - t * 2.) + (l.z - .5) * .05, g.y);
      p.yz = spun(p.yz, b.w);
      return p;
    }
    if (a.x < 6.5) {
      float r = .12 + 1.8 * pow(l.y, .62), arm = floor(l.x * a.y) / a.y * 6.2832 + r * a.z + (l.z - .5) * a.w * (1.15 - r * .35) - t * .6 / (.4 + r * .6);
      vec3 p = vec3(cos(arm) * r, fuzz.x * b.x * exp(-r * .9), sin(arm) * r);
      p.yz = spun(p.yz, b.w);
      return p;
    }
    if (a.x < 7.5) {
      float u = turn + t * .1;
      return vec3(sin(a.y * u + b.x), sin(a.z * u), sin(a.w * u + 1.1) * .8) * b.w + normalize(fuzz + 1e-4) * b.y * sqrt(l.z);
    }
    if (a.x < 8.5) {
      float across = (l.y * 2. - 1.) * a.z, roll = turn * a.y * .5 + t * .5;
      float r = 1.18 + across * cos(roll);
      vec3 p = vec3(cos(turn) * r, across * sin(roll) + b.x * sin(turn * a.w + t * 1.6), sin(turn) * r) + fuzz * .03;
      p.yz = spun(p.yz, b.w);
      return p;
    }
    if (a.x < 9.5) {
      float layer = floor(l.z * b.x), petal = pow(abs(cos(turn * a.y * .5 + layer * .8)), a.z), r = sqrt(l.y) * (.3 + 1.25 * petal) * (1. - layer * .22);
      vec3 p = vec3(cos(turn) * r, r * r * a.w - .5 + layer * .3 + b.y * sin(r * 7. - t * 2.2), sin(turn) * r) + fuzz * .03;
      p.yz = spun(p.yz, b.w);
      return p;
    }
    vec3 free = l.yzx * 2. - 1.;
    vec3 fixed_ = floor((vec3(fract(l.x * 37.), fract(l.y * 59.), fract(l.z * 83.))) * (a.y + 1.)) / a.y * 2. - 1.;
    float axis = fract(l.x * 13.7) * 3.;
    vec3 p = axis < 1. ? vec3(free.x, fixed_.yz) : axis < 2. ? vec3(fixed_.x, free.y, fixed_.z) : vec3(fixed_.xy, free.z);
    p.xz = spun(p.xz, a.z * p.y);
    return p * b.w + fuzz * a.w * 2.;
  }`;
