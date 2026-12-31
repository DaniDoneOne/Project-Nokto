import * as THREE from "three";
import type { MemoryGraph } from "../api";

const GOLDEN = Math.PI * (3 - Math.sqrt(5));
/** Every memory that starts at NOKTO gets the next color, and all that grew from it wears the same one. */
const COLORS = ["#6fd6ff", "#b48cff", "#ffc65c", "#5cf0a8", "#ff7d9c", "#ff9a5c", "#8fa8ff", "#d8f06a"];

/** Which seat each memory has at its parent. Kept while the view is open, so that forgetting one never moves the others. */
export type Seats = Map<string, string[]>;
export type Placed = { at: THREE.Vector3; parent: string; depth: number };

/** Direct memories spiral outward around the core; follow-ups and sources branch out from their parent. */
export function layout({ nodes, edges }: MemoryGraph, seats: Seats = new Map()) {
  const known = new Set(nodes.map((node) => node.id));
  const parentOf = new Map<string, string>();
  for (const { source, target } of edges) if (known.has(source) && known.has(target) && !parentOf.has(target)) parentOf.set(target, source);
  const children = new Map<string, string[]>();
  for (const { id } of nodes) if (id !== "nokto") { const parent = parentOf.get(id) ?? "nokto"; children.set(parent, [...(children.get(parent) ?? []), id]); }
  const places = new Map<string, Placed>([["nokto", { at: new THREE.Vector3(), parent: "", depth: 0 }]]);
  const seat = (parent: string, id: string) => {
    const taken = seats.get(parent) ?? [];
    seats.set(parent, taken);
    return taken.includes(id) ? taken.indexOf(id) : taken.push(id) - 1;
  };
  let ring = ["nokto"];
  while (ring.length) {
    ring = ring.flatMap((parent) => {
      const from = places.get(parent)!;
      const out = from.at.clone().normalize();
      const side = new THREE.Vector3(0, 1, 0).cross(out).normalize();
      const up = out.clone().cross(side);
      return (children.get(parent) ?? []).filter((id) => !places.has(id)).map((id) => {
        const index = seat(parent, id);
        const at = new THREE.Vector3();
        if (parent === "nokto") {
          // Two sequences that fill a sphere evenly however many there are, and never move the earlier ones.
          const y = 0.78 - ((index * 0.7548776662 + 0.3) % 1) * 1.5, around = index * 0.569840291 * Math.PI * 2 + 0.5;
          const flat = Math.sqrt(1 - y * y);
          at.set(Math.cos(around) * flat, y, Math.sin(around) * flat).multiplyScalar(2.3 + Math.sqrt(index) * 0.16);
        } else {
          const wide = 0.34 + index * 0.06, angle = GOLDEN * index + from.at.x;
          at.copy(from.at).addScaledVector(out, 0.8 + (index % 2) * 0.2).addScaledVector(side, Math.cos(angle) * wide).addScaledVector(up, Math.sin(angle) * wide);
        }
        places.set(id, { at, parent, depth: from.depth + 1 });
        return id;
      });
    });
  }
  return places;
}

/** The color of every memory. Sources are a paler shade of the memory that they support. */
export function memoryColors(graph: MemoryGraph): Map<string, string> {
  const places = layout(graph);
  const roots = new Map<string, number>();
  const pale = new THREE.Color("#ffffff");
  return new Map(graph.nodes.filter((node) => places.has(node.id)).map(({ id, kind }) => {
    let root = id;
    while (places.get(root)!.depth > 1) root = places.get(root)!.parent;
    if (!roots.has(root) && root !== "nokto") roots.set(root, roots.size);
    const color = COLORS[(roots.get(root) ?? 0) % COLORS.length];
    return [id, kind === "place" ? `#${new THREE.Color(color).lerp(pale, 0.4).getHexString()}` : color];
  }));
}

/** The memory, the way from it back to NOKTO, and what grew from it. */
export function related(places: Map<string, Placed>, id: string): Set<string> {
  const near = new Set<string>();
  for (let at = id; at && places.has(at); at = places.get(at)!.parent) near.add(at);
  for (const [child, { parent }] of places) if (parent === id) near.add(child);
  return near;
}
