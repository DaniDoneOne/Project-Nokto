import * as THREE from "three";
import type { HoloSpec } from "../hologram";
import { buildHologram, disposeHologram } from "./hologramGeometry";
import type { BuiltHologram } from "./hologramGeometry";

const SIZE = 512;
/** Side, front, above, three-quarter. The order is described to the AI in electron/hologram.ts. */
const VIEWS: Array<[position: [number, number, number], up: [number, number, number]]> = [
  [[0, 0, 10], [0, 1, 0]], [[10, 0, 0], [0, 1, 0]], [[0, 10, 0], [0, 0, -1]], [[6, 4, 7], [0, 1, 0]],
];

/** Four plain, solid pictures of a design, or of the model on show, on one sheet, as base64 JPEG, for the AI to judge its own work. */
export function hologramViews(spec: HoloSpec, onShow?: BuiltHologram): string {
  const built = onShow ?? buildHologram(spec);
  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  const paint = new Map(built.parts.flatMap((part) => part.surfaces).map((surface) => [surface, new THREE.MeshLambertMaterial({ color: surface.color, map: surface.map, vertexColors: surface.vertexColors, alphaTest: surface.cut, side: THREE.DoubleSide, flatShading: !onShow, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 })]));
  const ink = new THREE.LineBasicMaterial({ color: 0x1b2730, transparent: true, opacity: 0.45 });
  try {
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xdfe6ea);
    scene.add(new THREE.HemisphereLight(0xffffff, 0x55606a, 2.2));
    const sun = new THREE.DirectionalLight(0xffffff, 1.8);
    sun.position.set(3, 6, 5);
    scene.add(sun);
    const model = new THREE.Group();
    model.applyMatrix4(built.fit);
    for (const part of built.parts) {
      for (const surface of part.surfaces) model.add(new THREE.Mesh(surface.geometry, paint.get(surface)));
      if (part.lines) model.add(new THREE.LineSegments(part.lines, ink));
    }
    scene.add(model);
    const box = built.parts.reduce((sum, part) => sum.union(part.box), new THREE.Box3()).applyMatrix4(built.fit);
    const half = box.getSize(new THREE.Vector3()).multiplyScalar(0.53);
    renderer.setPixelRatio(1);
    renderer.setSize(SIZE * 2, SIZE * 2, false);
    renderer.setScissorTest(true);
    VIEWS.forEach(([position, up], index) => {
      // Straight on, the longest side has to fit; from the corner, the diagonal.
      const reach = index === 3 ? half.length() : Math.max(half.x, half.y, half.z);
      const camera = new THREE.OrthographicCamera(-reach, reach, reach, -reach, 0.1, 40);
      camera.up.set(...up);
      camera.position.set(...position);
      camera.lookAt(0, 0, 0);
      const area = [(index % 2) * SIZE, (index < 2 ? 1 : 0) * SIZE, SIZE, SIZE] as const;
      renderer.setViewport(...area);
      renderer.setScissor(...area);
      renderer.render(scene, camera);
    });
    return renderer.domElement.toDataURL("image/jpeg", 0.85).split(",")[1];
  } finally {
    if (!onShow) disposeHologram(built);
    for (const material of [...paint.values(), ink]) material.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
  }
}
