
import { useContext, useEffect, useRef, useState } from "react";
import type { CSSProperties, PointerEvent as ReactPointerEvent } from "react";
import { HudContext } from "./context";
import type { HudBlock } from "./types";
import { flow } from "../fx/flow";
import Icon from "../ui/Icon";
import Rim from "../ui/Rim";

function youTubeId(url: string) {
  const match = url.match(/(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([\w-]{11})/);
  return match ? match[1] : "";
}

function LiveVideo({ streamKey }: { streamKey: string }) {
  const { streams } = useContext(HudContext);
  const ref = useRef<HTMLVideoElement>(null);
  const stream = streams[streamKey] ?? null;
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    element.srcObject = stream;
    if (stream) void element.play().catch(() => undefined);
  }, [stream]);
  return <video ref={ref} className="hb-media" autoPlay muted playsInline />;
}

function TextBody({ block, expanded }: { block: HudBlock; expanded: boolean }) {
  const pages = block.pages?.length ? block.pages : [""];
  const [page, setPage] = useState(0);
  const [hold, setHold] = useState(false);
  useEffect(() => {
    if (pages.length < 2 || hold) return;
    const timer = window.setInterval(() => setPage((current) => (current + 1) % pages.length), 7000);
    return () => window.clearInterval(timer);
  }, [pages.length, hold]);
  return (
    <>
      <div className="hb-body hb-text" onPointerEnter={() => setHold(true)} onPointerLeave={() => setHold(false)}>
        {expanded ? pages.map((text, index) => <p key={index}>{text}</p>) : <p key={page}>{pages[page % pages.length]}</p>}
      </div>
      {pages.length > 1 && !expanded && (
        <div className="hb-dots" role="tablist" aria-label="Pages">
          {pages.map((_, index) => (
            <button key={index} role="tab" aria-selected={index === page} className={index === page ? "on" : ""} onClick={() => setPage(index)} aria-label={`Page ${index + 1}`} />
          ))}
        </div>
      )}
    </>
  );
}

function ChartBody({ block }: { block: HudBlock }) {
  const chart = block.chart;
  if (!chart) return null;
  const max = Math.max(...chart.values.map((value) => Math.abs(value)), 1);
  return (
    <>
      <div className="hb-plot" role="img" aria-label={`${block.title ?? "Chart"}: ${chart.labels.map((label, index) => `${label} ${chart.values[index]}`).join(", ")}`}>
        <div className="hb-bars">
          {chart.values.map((value, index) => (
            <div key={index} className="hb-bar-col">
              <span className="hb-bar-value">{Number.isInteger(value) ? value : value.toFixed(1)}</span>
              <i className="hb-bar" style={{ "--h": `${Math.max(4, (Math.abs(value) / max) * 100)}%`, animationDelay: `calc(var(--arrive, 0ms) + 600ms + ${index * 70}ms)` } as CSSProperties} />
            </div>
          ))}
        </div>
        <div className="hb-axis">
          {chart.labels.map((label, index) => <span key={index}>{label}</span>)}
        </div>
      </div>
      {chart.caption && <p className="hb-caption">{chart.caption}</p>}
    </>
  );
}

/** "$1,250.5B" -> prefix "$", number 1250.5, suffix "B". Anything that is not a plain number is shown as is. */
function splitFigure(value: string) {
  const match = value.match(/^([~≈<>]?\s*[$€£]?)(\d[\d,]*(?:\.\d+)?)(.*)$/);
  if (!match) return null;
  const number = Number(match[2].replace(/,/g, ""));
  if (!Number.isFinite(number)) return null;
  const decimals = (match[2].split(".")[1] ?? "").length;
  return { prefix: match[1], number, decimals, suffix: match[3], grouped: match[2].includes(",") };
}

/** Counts a figure up from zero once the tile has landed, like a gauge spinning up. */
function useCountUp(value: string, delayMs: number) {
  const [shown, setShown] = useState(value);
  useEffect(() => {
    const parts = splitFigure(value);
    if (!parts || flow.calm || parts.number === 0) { setShown(value); return; }
    let raf = 0;
    const duration = 1100;
    const format = (amount: number) => {
      const text = amount.toFixed(parts.decimals);
      const [whole, fraction] = text.split(".");
      const withGrouping = parts.grouped ? whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",") : whole;
      return `${parts.prefix}${fraction ? `${withGrouping}.${fraction}` : withGrouping}${parts.suffix}`;
    };
    setShown(format(0));
    const timer = window.setTimeout(() => {
      const started = performance.now();
      const step = (now: number) => {
        const progress = Math.min(1, (now - started) / duration);
        const eased = 1 - Math.pow(1 - progress, 3);
        setShown(progress >= 1 ? value : format(parts.number * eased));
        if (progress < 1) raf = requestAnimationFrame(step);
      };
      raf = requestAnimationFrame(step);
    }, delayMs);
    return () => { window.clearTimeout(timer); cancelAnimationFrame(raf); };
  }, [value, delayMs]);
  return shown;
}

function FigureBody({ block, arrive }: { block: HudBlock; arrive: number }) {
  const figure = block.figure;
  const text = figure?.value ?? "";
  const shown = useCountUp(text, arrive + 650);
  if (!figure) return null;
  return (
    <div className="hb-fig">
      <div className="hb-figure-label">{figure.label}</div>
      <div className="hb-figure-value" aria-label={text}>{shown}</div>
      {figure.caption && <p className="hb-caption">{figure.caption}</p>}
    </div>
  );
}

function ImageBody({ block }: { block: HudBlock }) {
  const image = block.image;
  const [failed, setFailed] = useState(false);
  if (!image) return null;
  return (
    <div className="hb-photo">
      {failed ? <div className="hb-photo-missing">Picture unavailable</div> : (
        <img src={image.url} alt={image.caption || block.title || "Research image"} loading="lazy" referrerPolicy="no-referrer" onError={() => setFailed(true)} />
      )}
      {(image.caption || image.credit) && <figcaption>{[image.caption, image.credit].filter(Boolean).join(" · ")}</figcaption>}
    </div>
  );
}

function VideoBody({ block }: { block: HudBlock }) {
  const url = block.video?.url ?? "";
  const id = youTubeId(url);
  if (id) return <iframe className="hb-media" src={`https://www.youtube-nocookie.com/embed/${id}`} title={block.title || "Video"} allow="accelerometer; encrypted-media; picture-in-picture" allowFullScreen />;
  return <video className="hb-media" src={url} controls playsInline />;
}

/** What kind of tile it is, as a small sign beside its name. */
const KINDS = { text: "text", chart: "chart", figure: "figure", image: "image", video: "video", camera: "camera", screen: "screen" } as const;

export default function BlockView({ block, style, expanded = false, leaving = false, arrive = 0, onHeaderPointerDown, onResizePointerDown, onRaise, onClose, onExpand }: {
  block: HudBlock;
  style: CSSProperties;
  expanded?: boolean;
  /** Closed, and on its way back into NOKTO. */
  leaving?: boolean;
  /** Milliseconds to wait before this tile launches, so a batch of tiles fires one after another. */
  arrive?: number;
  onHeaderPointerDown?: (event: ReactPointerEvent<HTMLElement>, block: HudBlock) => void;
  onResizePointerDown?: (event: ReactPointerEvent<HTMLElement>, block: HudBlock) => void;
  onRaise?: (id: string) => void;
  onClose?: (id: string) => void;
  onExpand?: (id: string) => void;
}) {
  const title = block.title || block.kicker || "Tile";

  return (
    <section
      className={`hb pop hb-${block.kind}${expanded ? " expanded" : ""}`} aria-label={title} data-leaving={leaving || undefined}
      style={{ ...style, zIndex: expanded ? 90 : block.z, "--arrive": `${arrive}ms` } as CSSProperties}
      onPointerDown={() => onRaise?.(block.id)}
    >
      <Rim dense={0.6} wait={arrive / 1000} />
      <header className="hb-head" onPointerDown={(event) => onHeaderPointerDown?.(event, block)} onDoubleClick={() => onExpand?.(block.id)}>
        <Icon name={KINDS[block.kind]} size={19} />
        <h3>{block.kind === "figure" ? block.kicker || "Figure" : title}</h3>
        {onClose && <button className="panel-close" onClick={() => onClose(block.id)} aria-label={`Close ${title}`} />}
      </header>
      {block.kind === "text" && <TextBody block={block} expanded={expanded} />}
      {block.kind === "chart" && <ChartBody block={block} />}
      {block.kind === "figure" && <FigureBody block={block} arrive={arrive} />}
      {block.kind === "image" && <ImageBody block={block} />}
      {block.kind === "video" && <VideoBody block={block} />}
      {(block.kind === "camera" || block.kind === "screen") && <LiveVideo streamKey={block.kind} />}
      {block.source && <a className="hb-source" href={block.source} target="_blank" rel="noreferrer">{safeHost(block.source)}</a>}
      {onResizePointerDown && <i className="grip both" onPointerDown={(event) => onResizePointerDown(event, block)} />}
    </section>
  );
}

function safeHost(url: string) {
  try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return "Source"; }
}
