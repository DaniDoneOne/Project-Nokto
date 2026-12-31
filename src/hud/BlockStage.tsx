
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { PointerEvent as ReactPointerEvent } from "react";
import BlockView from "./BlockView";
import { GAP, ROWS, columnsFor, makeRoom, rectToStyle } from "./grid";
import type { HudBlock } from "./types";

type Metrics = { cols: number; cellW: number; cellH: number; height: number };

export default function BlockStage({
  blocks,
  onChange,
  onClose,
  onMetrics,
}: {
  blocks: HudBlock[];
  onChange: (blocks: HudBlock[]) => void;
  onClose: (id: string) => void;
  onMetrics: (cols: number) => void;
}) {
  const stageRef = useRef<HTMLDivElement>(null);
  const [metrics, setMetrics] = useState<Metrics>({ cols: 12, cellW: 80, cellH: 80, height: 600 });
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const drag = useRef<{ id: string; startX: number; startY: number; element: HTMLElement; moved: boolean } | null>(null);
  const blocksRef = useRef(blocks);
  blocksRef.current = blocks;
  const arrivals = useRef(new Map<string, number>());

  // Every tile gets a launch delay the first time it is seen, so a batch fires one after another.
  let fresh = 0;
  for (const block of blocks) {
    if (!arrivals.current.has(block.id)) { arrivals.current.set(block.id, Math.min(fresh, 10) * 120); fresh += 1; }
  }

  useLayoutEffect(() => {
    const element = stageRef.current;
    if (!element) return;
    const measure = () => {
      const { width, height } = element.getBoundingClientRect();
      const cols = columnsFor(width);
      const cellW = Math.max(40, (width - GAP * (cols - 1)) / cols);
      const cellH = Math.max(cols < 8 ? 92 : 56, (height - GAP * (ROWS - 1)) / ROWS);
      setMetrics({ cols, cellW, cellH, height });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => { onMetrics(metrics.cols); }, [metrics.cols, onMetrics]);

  useEffect(() => {
    if (!expandedId) return;
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") setExpandedId(null); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [expandedId]);

  // A tile that was closed stays until it has dissolved.
  const [gone, setGone] = useState<HudBlock[]>([]);
  const before = useRef(blocks);
  useLayoutEffect(() => {
    const now = new Set(blocks.map(({ id }) => id)), known = new Set(before.current.map(({ id }) => id));
    const left = before.current.filter(({ id }) => !now.has(id)), added = blocks.filter(({ id }) => !known.has(id));
    before.current = blocks;
    // One more tile below the edge of a filled wall: go to it.
    if (added.length === 1 && blocks.length > 1) { const { top, height } = rectToStyle(added[0], metrics); stageRef.current?.scrollTo({ top: top + (height - metrics.height) / 2, behavior: "smooth" }); }
    if (!left.length) return;
    setGone((list) => [...list, ...left]);
    window.setTimeout(() => setGone((list) => list.filter((block) => !left.includes(block))), 760);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [blocks]);
  const leaving = gone.filter(({ id }) => !blocks.some((block) => block.id === id));

  const raise = useCallback((id: string) => {
    const current = blocksRef.current;
    const top = current.reduce((max, block) => Math.max(max, block.z), 0);
    const target = current.find((block) => block.id === id);
    if (!target || target.z === top) return;
    onChange(current.map((block) => (block.id === id ? { ...block, z: top + 1 } : block)));
  }, [onChange]);

  const onHeaderPointerDown = useCallback((event: ReactPointerEvent<HTMLElement>, block: HudBlock) => {
    if ((event.target as HTMLElement).closest("button") || event.button !== 0) return;
    const element = event.currentTarget.closest(".hb") as HTMLElement | null;
    if (!element) return;
    drag.current = { id: block.id, startX: event.clientX, startY: event.clientY, element, moved: false };
    element.classList.add("dragging");
    const onMove = (moveEvent: PointerEvent) => {
      const state = drag.current;
      if (!state) return;
      state.moved = true;
      state.element.style.transform = `translate(${moveEvent.clientX - state.startX}px, ${moveEvent.clientY - state.startY}px)`;
    };
    const onUp = (upEvent: PointerEvent) => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      const state = drag.current;
      drag.current = null;
      if (!state) return;
      state.element.classList.remove("dragging");
      state.element.style.transform = "";
      if (!state.moved) return;
      const current = blocksRef.current;
      const moving = current.find((item) => item.id === state.id);
      if (!moving) return;
      const dx = (upEvent.clientX - state.startX) / (metrics.cellW + GAP);
      const dy = (upEvent.clientY - state.startY) / (metrics.cellH + GAP);
      const x = Math.min(Math.max(0, Math.round(moving.x + dx)), Math.max(0, metrics.cols - moving.w));
      const y = Math.max(0, Math.round(moving.y + dy));
      const top = current.reduce((max, item) => Math.max(max, item.z), 0);
      onChange(current.map((item) => (item.id === state.id ? { ...item, x, y, z: top + 1 } : item)));
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  }, [metrics, onChange]);

  /** Stretch a tile live, then snap it to whole cells and move the tiles it now covers. */
  const onResizePointerDown = useCallback((event: ReactPointerEvent<HTMLElement>, block: HudBlock) => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    const element = event.currentTarget.closest(".hb") as HTMLElement;
    const { clientX, clientY } = event;
    const { offsetWidth, offsetHeight } = element;
    element.classList.add("resizing");
    const onMove = (move: PointerEvent) => {
      element.style.width = `${Math.max(metrics.cellW * 2, offsetWidth + move.clientX - clientX)}px`;
      element.style.height = `${Math.max(metrics.cellH * 2, offsetHeight + move.clientY - clientY)}px`;
    };
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      element.classList.remove("resizing");
      const w = Math.min(metrics.cols - block.x, Math.max(2, Math.round((element.offsetWidth + GAP) / (metrics.cellW + GAP))));
      const h = Math.max(2, Math.round((element.offsetHeight + GAP) / (metrics.cellH + GAP)));
      const snapped = rectToStyle({ ...block, w, h }, metrics);
      element.style.width = `${snapped.width}px`;
      element.style.height = `${snapped.height}px`;
      onChange(makeRoom(blocksRef.current.map((item) => (item.id === block.id ? { ...item, w, h } : item)), block.id, metrics.cols));
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp, { once: true });
  }, [metrics, onChange]);

  const bottom = blocks.reduce((max, block) => Math.max(max, block.y + block.h), 0);
  const contentHeight = Math.max(metrics.height, bottom * (metrics.cellH + GAP));
  const expanded = blocks.find((block) => block.id === expandedId) ?? null;

  return (
    <>
    <div className="wall" ref={stageRef}>
      <div className="wall-inner" style={{ height: contentHeight }}>
        {leaving.map((block) => <BlockView key={`gone-${block.id}`} block={block} style={rectToStyle(block, metrics)} leaving />)}
        {blocks.map((block) => (
          <BlockView
            key={block.id}
            block={block}
            arrive={arrivals.current.get(block.id) ?? 0}
            style={rectToStyle(block, metrics)}
            onHeaderPointerDown={onHeaderPointerDown}
            onResizePointerDown={onResizePointerDown}
            onRaise={raise}
            onClose={onClose}
            onExpand={setExpandedId}
          />
        ))}
      </div>
    </div>
      {expanded && (
        <div className="scrim" onPointerDown={(event) => { if (event.target === event.currentTarget) setExpandedId(null); }}>
          <BlockView block={expanded} expanded style={{}} onClose={() => setExpandedId(null)} onExpand={() => setExpandedId(null)} />
        </div>
      )}
    </>
  );
}
