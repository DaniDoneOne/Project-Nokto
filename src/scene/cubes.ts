/** Everything here is made of small cubes. A point is enough for each: which side of the cube a pixel shows is worked out in the pixel. */

/**
 * The cube that a point stands for, seen along the view axis. `turn` is how it lies in view space. Gives the side that is
 * seen (in view space) and how close to an edge the pixel is, or discards the pixel.
 */
export const CUBE = /* glsl */ `
  vec3 cube(mat3 turn, out float edge) {
    vec3 from = vec3(gl_PointCoord.x * 2. - 1., 1. - gl_PointCoord.y * 2., 0.) * 1.7320508 * turn, way = -transpose(turn)[2];
    way += step(abs(way), vec3(1e-3)) * 1e-3;
    vec3 inv = 1. / way, mid = -inv * from, half_ = abs(inv), near = mid - half_, far = mid + half_;
    float in_ = max(max(near.x, near.y), near.z);
    if (in_ > min(min(far.x, far.y), far.z)) discard;
    vec3 side = -sign(way) * step(near.yzx, near.xyz) * step(near.zxy, near.xyz), hit = abs(from + way * in_) * (1. - abs(side));
    edge = max(hit.x, max(hit.y, hit.z));
    return turn * side;
  }`;

/** A glowing cube from the corner, always the same way round: a hexagon with three sides of different brightness. For cubes of light, which cannot hide each other. */
export const ISO = /* glsl */ `
  float iso() {
    vec2 q = gl_PointCoord * 2. - 1.; float a = abs(q.x), rim = max(a * 1.1547, a * .57735 + abs(q.y));
    return smoothstep(1., .84, rim) * (-q.y > a * .57735 ? 1. : q.x < 0. ? .62 : .34);
  }`;

/** How a cube is turned that tumbles by an angle around an axis of its own. */
export const TUMBLE = /* glsl */ `
  mat3 tumble(vec3 axis, float angle) {
    axis = normalize(axis + 1e-4); float s = sin(angle), c = cos(angle), k = 1. - c;
    return mat3(k * axis.x * axis.x + c, k * axis.x * axis.y + axis.z * s, k * axis.z * axis.x - axis.y * s,
      k * axis.x * axis.y - axis.z * s, k * axis.y * axis.y + c, k * axis.y * axis.z + axis.x * s,
      k * axis.z * axis.x + axis.y * s, k * axis.y * axis.z - axis.x * s, k * axis.z * axis.z + c);
  }
  mat3 upright(mat4 m) { return mat3(normalize(m[0].xyz), normalize(m[1].xyz), normalize(m[2].xyz)); }`;

/** Metal in a dark studio with a few tall lamps, as in the trailer. `n` and `eye` are in view space. */
export const STUDIO = /* glsl */ `
  float lamp(float at, float where, float wide) { at = (at - where) / wide; return exp(-at * at); }
  float studio(vec3 n, vec3 eye) {
    vec3 r = reflect(-eye, n);
    return .05 + .16 * max(r.y, 0.) + 1.5 * lamp(r.x, -.66, .10) * smoothstep(-.7, .2, r.y) + .9 * lamp(r.x, .80, .07) * smoothstep(-.9, 0., r.y) + 1.2 * lamp(r.y, .80, .10) + .35 * lamp(r.y, -.72, .10);
  }`;
