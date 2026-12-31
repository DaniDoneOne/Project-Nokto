/** Works out the cubes of bodies and figures beside the window, so that nothing on screen waits for them. */
import { eyeGeometry } from "./eyes";
import { FIGURES, buildFigure } from "./figures";

self.onmessage = ({ data: { id, who, cell, figure } }: MessageEvent<{ id: number; who?: "eye" | "slit"; cell: number; figure?: number }>) => {
  if (figure !== undefined) { const made = buildFigure(FIGURES[figure]); self.postMessage({ id, made }, { transfer: [made.data.buffer] }); return; }
  const { position, aOut, aLook } = eyeGeometry(who!, cell).attributes, arrays = [position, aOut, aLook].map(({ array }) => array as Float32Array);
  self.postMessage({ id, made: arrays }, { transfer: arrays.map(({ buffer }) => buffer as ArrayBuffer) });
};
