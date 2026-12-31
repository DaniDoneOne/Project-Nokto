import { useState } from "react";
import { post } from "../api";
import { MINDS } from "../hologram";
import type { HoloSpec } from "../hologram";
import { LIBRARY, pageOf } from "../library";
import type { LibraryModel } from "../library";

type Found = { uid: string; name: string; author: string; license: string; url: string; thumbnail: string };
export const specOf = (model: LibraryModel): HoloSpec => ({ title: model.title, note: model.note, parts: [], model: { uid: model.uid, author: model.author, license: model.license, url: pageOf(model) } });

/** The models that are ready, and a search for more of them on the web. A click puts one on the projector. */
export default function Models({ onPick }: { onPick: (spec: HoloSpec) => void }) {
  const [query, setQuery] = useState(""), [state, setState] = useState<"" | "busy" | string>(""), [found, setFound] = useState<Found[]>([]);
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const ready = LIBRARY.filter(({ title, group, note }) => words.every((word) => `${title} ${group} ${note}`.toLowerCase().includes(word)));
  const search = () => {
    if (!query.trim() || state === "busy") return;
    setState("busy"); setFound([]);
    post<Found[]>("models/search", { subject: query.trim() }).then((list) => { setFound(list); setState(list.length ? "" : "Nothing was found on the web for that."); }, (error: Error) => setState(error.message));
  };
  return (
    <div className="library">
      <form className="own" onSubmit={(event) => { event.preventDefault(); search(); }}>
        <input type="search" value={query} onChange={(event) => { setQuery(event.target.value); setFound([]); setState(""); }} placeholder={`Find one of ${LIBRARY.length}, or anything else on the web`} aria-label="Find a model" />
        {query.trim() && <button className="solid" disabled={state === "busy"}>{state === "busy" ? "Searching" : "Search the web"}</button>}
      </form>
      <div className="library-list">
        {state && state !== "busy" && <p role="status">{state}</p>}
        {found.length > 0 && <section><h3>From the web</h3><div className="models-grid">{found.map(({ uid, name, author, license, url, thumbnail }) => (
          <button key={uid} onClick={() => onPick({ title: name, note: "", parts: [], model: { uid, author, license, url } })}><img src={thumbnail} alt="" loading="lazy" referrerPolicy="no-referrer" /><b>{name}</b><span>{author}</span></button>
        ))}</div></section>}
        {words.every((word) => "nokto vektra core inside ourselves".includes(word)) && <section><h3>From the inside</h3><div className="models-grid">{Object.values(MINDS).map((spec) => (
          <button key={spec.title} onClick={() => onPick(spec)} title={spec.note}><img src={`models/${spec.built}.webp`} alt="" loading="lazy" /><b>{spec.title}</b><span>Every part, down to the core</span></button>
        ))}</div></section>}
        {[...new Set(ready.map(({ group }) => group))].map((group) => (
          <section key={group}><h3>{group}</h3><div className="models-grid">{ready.filter((model) => model.group === group).map((model) => (
            <button key={model.uid} onClick={() => onPick(specOf(model))} title={model.note}><img src={`models/${model.uid}.webp`} alt="" loading="lazy" /><b>{model.title}</b><span>{(model.size / 1e6).toFixed(1)} MB, {model.author}</span></button>
          ))}</div></section>
        ))}
        {!ready.length && !found.length && state !== "busy" && <p className="empty">None of the ready-made models match. Press Enter to search the web.</p>}
      </div>
    </div>
  );
}
