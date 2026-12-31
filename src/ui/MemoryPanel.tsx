import { useEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties } from "react";
import { post } from "../api";
import type { MemoryGraph } from "../api";
import { memoryColors } from "../scene/memoryLayout";

/** Search, read and forget memories. */
export default function MemoryPanel({ graph, selected, onSelect }: { graph: MemoryGraph; selected: string; onSelect: (id: string) => void }) {
  const [query, setQuery] = useState("");
  const [sure, setSure] = useState(false);
  const [allSure, setAllSure] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => { input.current?.focus(); }, []);
  useEffect(() => setSure(false), [selected]);
  const colors = useMemo(() => memoryColors(graph), [graph]);
  const memories = graph.nodes.filter((node) => node.id !== "nokto");
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const found = memories.filter((node) => words.every((word) => `${node.label} ${node.detail}`.toLowerCase().includes(word))).reverse();
  const node = memories.find((item) => item.id === selected);
  const link = node?.detail.startsWith("https://") ? node.detail : "";
  return (
    <div className="memory">
      <input ref={input} type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder={`Search ${memories.length} memories`} aria-label="Search memories" />
      {node && (
        <article className="memory-card" style={{ "--c": colors.get(node.id) } as CSSProperties}>
          <h3>{node.label}</h3>
          {link ? <a href={link} target="_blank" rel="noreferrer">{link}</a> : <p>{node.detail}</p>}
          <footer>
            <span>Your next question continues from here.</span>
            <button className="quiet" onClick={() => { if (!sure) { setSure(true); return; } void post("memory/forget", { id: node.id }); }}>{sure ? "Forget it for good" : "Forget"}</button>
          </footer>
        </article>
      )}
      <div className="memory-list">
        {found.slice(0, 120).map((item) => (
          <button key={item.id} className={item.id === selected ? "on" : ""} onClick={() => onSelect(item.id === selected ? "nokto" : item.id)}>
            <i style={{ background: colors.get(item.id) }} /><b>{item.label}</b><span>{item.detail}</span>
          </button>
        ))}
        {!found.length && <p className="empty">{memories.length ? "No memory matches that." : "Nothing remembered yet. Ask NOKTO something and it will appear here."}</p>}
      </div>
      <footer className="actions">
        {allSure ? <><button className="danger" onClick={() => { setAllSure(false); onSelect("nokto"); void post("memory/forget", { id: "all" }); }}>Forget all {memories.length}</button><button className="quiet" onClick={() => setAllSure(false)}>Keep them</button></> : <>
          {memories.length > 0 && <button className="quiet" onClick={() => setAllSure(true)}>Forget all</button>}
          <button className="quiet" onClick={() => void post("memory/learn")}>Add starter knowledge</button></>}
      </footer>
    </div>
  );
}
