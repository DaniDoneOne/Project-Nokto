import { useEffect, useState } from "react";
import type { CSSProperties, FormEvent, ReactNode } from "react";
import { count, get, post } from "../api";
import { pace } from "../pace";
import type { AiUsage, LocalStatus, NaturalStatus, Settings, Skill, UpdateStatus } from "../api";
import type { Who } from "../hud/duo";
import { NATURAL_VOICES, useSpeech } from "../hud/useSpeech";
import { BACKDROPS, BODIES, THEMES, backdropOf, bodyOf, themeById } from "../themes";
import type { CoreKind } from "../themes";

const SECTIONS = ["Look", "AI", "Skills", "Voice", "Companion", "Guard", "Updates", "App"] as const;
export type Section = (typeof SECTIONS)[number];
type Save = (changes: object) => Promise<void>;

function Switch({ label, note, on, onChange }: { label: string; note?: string; on: boolean; onChange: (on: boolean) => void }) {
  return (
    <label className="row"><span>{label}{note && <small>{note}</small>}</span>
      <input type="checkbox" role="switch" checked={on} onChange={(event) => onChange(event.target.checked)} /></label>
  );
}

/** The body and the colors of one mind. The first choice of each follows the theme. */
function Mind({ settings, save, who, title }: { settings: Settings; save: Save; who: Who; title: string }) {
  const [bodyKey, colorKey] = who === "rival" ? ["rivalBody", "rivalColors"] as const : ["body", "colors"] as const;
  const now = bodyOf(settings, who);
  const style = { "--ta": now.a, "--tb": now.b, "--th": now.hot } as CSSProperties;
  const kinds: Array<{ id: CoreKind | ""; name: string }> = [{ id: "", name: "Automatic" }, ...BODIES];
  return (
    <section className="mind" aria-label={title} style={style}>
      <h3>{title}</h3>
      <div className="bodies" role="radiogroup" aria-label={`Body of ${title}`}>{kinds.map(({ id, name }) => (
        <button key={id} role="radio" aria-checked={settings[bodyKey] === id} className={`core-${id || bodyOf({ ...settings, [bodyKey]: "" }, who).core}`} onClick={() => void save({ [bodyKey]: id })}><i className="theme-orb" />{name}</button>
      ))}</div>
      <div className="swatches" role="radiogroup" aria-label={`Colors of ${title}`}>
        {[{ id: "", name: "Automatic", ...bodyOf({ ...settings, [colorKey]: "" }, who) }, ...THEMES].map(({ id, name, a, b }) => (
          <button key={id} role="radio" aria-checked={settings[colorKey] === id} aria-label={name} title={name} onClick={() => void save({ [colorKey]: id })} style={{ "--ta": a, "--tb": b } as CSSProperties}>{!id && "Auto"}</button>
        ))}
      </div>
    </section>
  );
}

function Look({ settings, save }: { settings: Settings; save: Save }) {
  return (
    <>
      <div className="themes" role="radiogroup" aria-label="Theme">
        {THEMES.map((theme) => (
          <button key={theme.id} role="radio" aria-checked={settings.theme === theme.id} className={`theme core-${theme.core}`} onClick={() => void save({ theme: theme.id })}
            style={{ "--ta": theme.a, "--tb": theme.b, "--th": theme.hot, "--tback": theme.back } as CSSProperties}>
            <i className="theme-orb" /><b>{theme.name}</b><span>{theme.about}</span>
          </button>
        ))}
      </div>
      <Mind settings={settings} save={save} who="nokto" title="NOKTO" />
      <Mind settings={settings} save={save} who="rival" title="Vektra" />
      <section className="mind" aria-label="Background">
        <h3>Background</h3>
        <div className="looks" role="radiogroup" aria-label="Background">{[{ id: "", name: `Automatic (${BACKDROPS.find(({ id }) => id === themeById(settings.theme).backdrop)!.name.toLowerCase()})` }, ...BACKDROPS].map(({ id, name }) => (
          <button key={id} role="radio" aria-checked={(settings.backdrop && backdropOf(settings)) === id} onClick={() => void save({ backdrop: id })}>{name}</button>
        ))}</div>
      </section>
      <section className="mind" aria-label="How much is drawn">
        <h3>How much is drawn</h3>
        <div className="looks" role="radiogroup" aria-label="How much is drawn">{([["auto", `Automatic (${settings.slow ? "light" : "full"})`], ["full", "Full"], ["light", "Light"]] as const).map(([id, name]) => (
          <button key={id} role="radio" aria-checked={(settings.power || "auto") === id} onClick={() => void save({ power: id })}>{name}</button>
        ))}</div>
        <p>Light is for old and small PCs: 30 pictures a second, fewer and bigger cubes, a wall that stands still, and less memory. Automatic changes to it when this PC cannot keep up.</p>
      </section>
      <Switch label="No animations" note="Turns off new shapes, the cubes of windows and words, and what happens when NOKTO forgets" on={settings.still} onChange={(still) => void save({ still })} />
      <Switch label="Full screen" note="F11. Move to the top edge for the window buttons" on={settings.fullscreen} onChange={() => void post("window", { action: "fullscreen" })} />
    </>
  );
}

/** Programs by the name that people know them by. */
const KNOWN: Record<string, string> = { code: "VS Code", windowsterminal: "Terminal", powershell: "PowerShell", cmd: "Command Prompt", msedge: "Edge", chrome: "Chrome", explorer: "File Explorer", winword: "Word", excel: "Excel", powerpnt: "PowerPoint", outlook: "Outlook", olk: "Outlook", ms_teams: "Teams", applicationframehost: "Store apps" };
/** Warns before mistakes, in the programs that are ticked here and nowhere else. */
function GuardSection({ settings, save }: { settings: Settings; save: Save }) {
  const [open, setOpen] = useState<string[]>([]), [problem, setProblem] = useState("");
  useEffect(() => { get<string[]>("guard/apps").then(setOpen, (error: Error) => setProblem(error.message)); }, []);
  const chosen = settings.guardApps.split(",").map((name) => name.trim()).filter(Boolean), all = [...new Set([...chosen, ...open.map((name) => name.toLowerCase())])];
  const tick = (name: string, on: boolean) => void save({ guardApps: (on ? [...chosen, name] : chosen.filter((one) => one !== name)).join(",") });
  return (
    <>
      <Switch label="Warn me before mistakes" note="A command that deletes too much, a mail without its attachment, a key that others would see" on={settings.guard} onChange={(guard) => void save({ guard })} />
      <p>NOKTO looks only while one of the programs below is in front, and only at that window. In a console he reads the line that you type, on this PC. In other programs a picture of the window goes to your AI, at most every 25 seconds and only when something has changed. That uses your free requests. Nothing is saved.</p>
      <section className="mind" aria-label="Where he may look"><h3>Where he may look</h3>
        {all.map((name) => <Switch key={name} label={KNOWN[name] ?? name} on={chosen.includes(name)} onChange={(on) => tick(name, on)} />)}
        {!all.length && <p>{problem || "Open the program that you want to add, then come back here."}</p>}
      </section>
      {settings.guard && !chosen.length && <p role="status">Choose at least one program. Until then he looks nowhere.</p>}
      {settings.guardMuted && <div className="actions"><button className="quiet" onClick={() => void save({ guardMuted: "" })}>Bring back the warnings that I turned off</button></div>}
    </>
  );
}

const LOCAL_MODELS = [
  { id: "qwen3.5-4b", name: "Smart", size: "2.8 GB", note: "For a PC with its own graphics card, 4 GB or more" },
  { id: "qwen3.5-2b", name: "Light", size: "1.3 GB", note: "For any PC, simpler answers" },
];

/** The AI that runs on this PC: get it, choose when it answers, remove it. */
function OnThisPc({ settings, save }: { settings: Settings; save: Save }) {
  const [status, setStatus] = useState<LocalStatus | null>(null);
  const [error, setError] = useState("");
  const busy = status?.state === "downloading" || status?.state === "starting";
  useEffect(() => { void get<LocalStatus>("local").then(setStatus); }, [settings.brain]);
  useEffect(() => {
    if (!busy) return;
    const timer = window.setInterval(() => { void get<LocalStatus>("local").then(setStatus); }, 700);
    return () => window.clearInterval(timer);
  }, [busy]);
  const call = (path: string, body = {}) => { setError(""); post<LocalStatus>(`local/${path}`, body).then(setStatus, (cause: Error) => setError(cause.message)); };
  const install = async (model: string) => { if (settings.brain === "gemini") await save({ brain: "auto" }); call("install", { model }); };
  if (!status) return null;
  const model = LOCAL_MODELS.find((item) => item.id === status.model);
  const installed = status.state === "ready" || status.state === "starting" || status.state === "stopped";
  return (
    <section className="local" aria-label="AI on this PC">
      <h3>AI on this PC</h3>
      <p>Answers without Google, so it is never overloaded. It takes over chat when the others are slow. Voice, pictures, reports, holograms and work on this PC still need an online AI.</p>
      {!status.supported ? <p>This needs 64-bit Windows.</p> : <>
        {status.state === "downloading" && <><progress value={status.progress} /><div className="actions"><span>Downloading, {Math.round(status.progress * 100)}%</span><button type="button" className="quiet" onClick={() => call("cancel")}>Stop</button></div></>}
        {(status.state === "none" || status.state === "failed") && <div className="models">{LOCAL_MODELS.map((item) => (
          <button type="button" key={item.id} onClick={() => void install(item.id)}><b>Install {item.name}</b><span>{item.size}. {item.note}</span></button>
        ))}</div>}
        {installed && <>
          <p role="status">{model?.name} is {status.state === "ready" ? "loaded" : status.state === "starting" ? "loading" : "installed"}. It takes up to {model?.id.endsWith("2b") ? "1.5" : "3"} GB of memory while it works, so it loads only when it is needed and leaves after 2 quiet minutes.</p>
          <label className="field">Who answers<select value={settings.brain} onChange={(event) => void save({ brain: event.target.value })}>
            <option value="auto">Gemini first, this PC when Gemini is slow</option>
            <option value="local">This PC only, chat stays private</option>
            <option value="gemini">Online AIs only</option>
            {settings.baseUrl && <option value="other">{nameOf(settings.baseUrl)} first, Gemini after it</option>}
          </select></label>
          <div className="actions"><button type="button" className="quiet" onClick={() => call("remove")}>Remove from this PC</button></div>
        </>}
      </>}
      {(status.error || error) && <p className="status" role="alert">{status.error || error}</p>}
    </section>
  );
}

const SERVICES = [
  { name: "ChatGPT", url: "https://api.openai.com/v1", keys: "https://platform.openai.com/api-keys", prefix: "sk-", model: "" },
  { name: "Claude", url: "https://api.anthropic.com/v1", keys: "https://platform.claude.com/settings/keys", prefix: "sk-ant-", model: "claude-sonnet-5-6" },
];
const nameOf = (url: string) => SERVICES.find((service) => service.url === url)?.name ?? "The other AI";

/** Another AI beside Gemini: ChatGPT, Claude, or any server that speaks their language. */
function OtherAi({ settings, save }: { settings: Settings; save: Save }) {
  const [url, setUrl] = useState(settings.baseUrl), [model, setModel] = useState(settings.model), [key, setKey] = useState(""), [models, setModels] = useState<string[]>([]), [state, setState] = useState<{ busy: boolean; text: string; ok?: boolean }>({ busy: false, text: "" });
  const service = SERVICES.find((item) => item.url === url), other = Boolean(url) && !service, saved = settings.hasApiKey && settings.baseUrl === url;
  const pick = (next: string, choice = "") => { setUrl(next); setModel(next === settings.baseUrl ? settings.model : choice); setKey(""); setModels([]); setState({ busy: false, text: "" }); };
  const fail = (error: Error) => setState({ busy: false, text: error.message, ok: false });
  const list = () => { setState({ busy: true, text: "Asking for its models" }); post<{ models: string[]; detail?: string }>("ai/models", { baseUrl: url, apiKey: key }).then(({ models: names, detail }) => { setModels(names); if (names.length && !names.includes(model)) setModel(names[0]); setState({ busy: false, text: names.length ? `${names.length} models. Choose one, then press Test and save.` : detail || "It named no models. Type the name yourself.", ok: names.length > 0 }); }, fail); };
  const test = async () => {
    setState({ busy: true, text: "Asking it a question" });
    try {
      const { ok, tools, detail } = await post<{ ok: boolean; tools: boolean; detail: string }>("ai/test", { baseUrl: url, apiKey: key, model });
      if (!ok) { setState({ busy: false, text: detail, ok: false }); return; }
      await save({ baseUrl: url, model, ...(key ? { apiKey: key } : {}) });
      setKey("");
      setState({ busy: false, ok: true, text: tools ? `${nameOf(url)} answers and can use tools. It is saved.` : `${nameOf(url)} answers, but this model cannot use tools: it can talk, but not open programs or make files. It is saved.` });
    } catch (error) { fail(error as Error); }
  };
  return (
    <section className="local" aria-label="ChatGPT, Claude and others">
      <h3>ChatGPT, Claude and others</h3>
      <p>Add another AI for chat, lessons and work on this PC. Hearing you still needs Gemini or Groq.</p>
      <div className="looks" role="radiogroup" aria-label="Service">
        <button type="button" role="radio" aria-checked={!url} onClick={() => pick("")}>None</button>
        {SERVICES.map((item) => <button type="button" key={item.name} role="radio" aria-checked={url === item.url} onClick={() => pick(item.url, item.model)}>{item.name}</button>)}
        <button type="button" role="radio" aria-checked={other} onClick={() => { if (!other) pick("https://"); }}>Other</button>
      </div>
      {url && <>
        {service && <ol className="steps">
          <li><a href={service.keys} target="_blank" rel="noreferrer">Open the key page of {service.name}</a> and sign in.</li>
          <li>Add credit under Billing. A {service.name} subscription does not include this: keys are paid by use.</li>
          <li>Create a key, copy it, and paste it here.</li>
        </ol>}
        {other && <label className="field">Address<input value={url} onChange={(event) => setUrl(event.target.value.trim())} placeholder="http://localhost:11434/v1" /></label>}
        <label className="field">Key<input type="password" autoComplete="off" value={key} onChange={(event) => setKey(event.target.value.trim())} placeholder={saved ? "Saved. Paste a new key to replace it" : service ? `Starts with ${service.prefix}` : "Optional"} /></label>
        <div className="voice-row"><label className="field">Model{models.length ? <select value={model} onChange={(event) => setModel(event.target.value)}>{models.map((name) => <option key={name}>{name}</option>)}</select> : <input value={model} onChange={(event) => setModel(event.target.value.trim())} placeholder="Press Show models" />}</label>
          <button type="button" className="quiet" disabled={state.busy || !(key || saved || other)} onClick={list}>Show models</button></div>
        <div className="actions"><button type="button" className="solid" disabled={state.busy || !model || !(key || saved || other)} onClick={() => void test()}>Test and save</button></div>
      </>}
      {!url && settings.baseUrl && <div className="actions"><button type="button" className="quiet" onClick={() => { void save({ baseUrl: "", model: "", apiKey: "" }); setState({ busy: false, text: "" }); }}>Remove {nameOf(settings.baseUrl)} and its key</button></div>}
      {state.text && <p role="status" className={state.ok === false ? "status" : ""}>{state.text}</p>}
      {settings.baseUrl && url && <Switch label={`Ask ${nameOf(settings.baseUrl)} first`} note="Otherwise NOKTO asks the free AIs, and this one only when they cannot answer" on={settings.brain === "other"} onChange={(first) => void save({ brain: first ? "other" : "auto" })} />}
    </section>
  );
}

function Ai({ settings, save }: { settings: Settings; save: Save }) {
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const changes: Record<string, unknown> = Object.fromEntries(new FormData(event.currentTarget));
    // A key field left empty means "keep the saved key".
    for (const key of ["geminiKey", "sketchfabToken"]) if (!changes[key]) delete changes[key];
    void save(changes);
  };
  return (
    // Remount after a save, so the key fields empty and show the saved state.
    <form onSubmit={submit} key={JSON.stringify([settings.hasGeminiKey, settings.hasSketchfabToken, settings.geminiModel, settings.learner])}>
      <p>NOKTO thinks, sees and hears best through Google Gemini. <a href="https://aistudio.google.com/apikey" target="_blank" rel="noreferrer">Create a free key</a>, then paste it here.</p>
      <label className="field">Gemini key<input name="geminiKey" type="password" autoComplete="off" placeholder={settings.hasGeminiKey ? "Saved. Paste a new key to replace it" : "Paste your key"} /></label>
      <label className="field">Gemini model<input name="geminiModel" defaultValue={settings.geminiModel} /></label>
      <label className="field">Who is he teaching?<input name="learner" defaultValue={settings.learner} maxLength={300} placeholder="For example: a girl of 13 in form 1, who likes football" /><small>He chooses words and examples for this person on the board</small></label>
      <details open={settings.hasSketchfabToken}>
        <summary>More models for holograms</summary>
        <p>NOKTO already finds free models from before 2023. With a free <a href="https://sketchfab.com/settings/password" target="_blank" rel="noreferrer">Sketchfab API token</a> he can use the newer ones too.</p>
        <label className="field">Sketchfab token<input name="sketchfabToken" type="password" autoComplete="off" placeholder={settings.hasSketchfabToken ? "Saved" : "Optional"} /></label>
      </details>
      <div className="actions"><button className="solid">Save</button>
        {settings.hasGeminiKey && <button type="button" className="quiet" onClick={() => void save({ geminiKey: "" })}>Remove Gemini key</button>}</div>
      <small>Keys are encrypted on this computer and only sent to the service they belong to.</small>
    </form>
  );
}

const FREE = [
  { id: "groq", name: "Groq", keys: "https://console.groq.com/keys", note: "The fastest. It also hears you, which saves Gemini’s requests. Cannot see pictures." },
  { id: "openrouter", name: "OpenRouter", keys: "https://openrouter.ai/settings/keys", note: "Many free models behind one key. NOKTO comes here last, because it allows few requests a day." },
] as const;

/** More free AIs, and how much of each has been used today. */
function FreeAis({ settings, save }: { settings: Settings; save: Save }) {
  const [usage, setUsage] = useState<AiUsage[]>([]);
  const has = { groq: settings.hasGroqKey, openrouter: settings.hasOpenrouterKey };
  useEffect(() => { void get<AiUsage[]>("ai/usage").then(setUsage); }, [settings]);
  const submit = (id: string) => (event: FormEvent<HTMLFormElement>) => { event.preventDefault(); const key = new FormData(event.currentTarget).get("key"); if (key) void save({ [`${id}Key`]: key }); };
  const models = usage.filter(({ ready }) => ready).flatMap((service) => service.models).filter(({ calls, until }) => calls || until);
  return (
    <section className="local" aria-label="More free AIs">
      <h3>More free AIs</h3>
      <p>Every free AI has a daily limit. With more than one, NOKTO goes on with the next when one is used up, even in the middle of a job, and comes back when it is free again. One key for each service is enough.</p>
      {FREE.map(({ id, name, keys, note }) => (
        <form key={`${id}${has[id]}`} onSubmit={submit(id)}>
          <label className="field">{name} key<input name="key" type="password" autoComplete="off" placeholder={has[id] ? "Saved. Paste a new key to replace it" : "Optional"} /><small>{note}</small></label>
          <div className="actions"><button className="solid">Save {name} key</button>{has[id] ? <button type="button" className="quiet" onClick={() => void save({ [`${id}Key`]: "" })}>Remove {name} key</button> : <a href={keys} target="_blank" rel="noreferrer">Create a free {name} key</a>}</div>
        </form>
      ))}
      {models.length > 0 && <><h3>Used today</h3><ul className="usage">{models.map(({ name, calls, tokens, until }) => <li key={name} data-out={until || undefined}>{name.split("/").at(-1)}<span>{until ? `Used up until ${new Date(until).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}` : `${calls} ${calls === 1 ? "request" : "requests"}${tokens ? `, ${count(tokens)} tokens` : ""}`}</span></li>)}</ul></>}
      <small>What you ask goes to the service that answers. Free services may keep it and use it to train their models, so leave private things out or use the AI on this PC.</small>
    </section>
  );
}

/** Instructions for kinds of work. NOKTO loads one only when a job needs it. */
function Skills() {
  const [skills, setSkills] = useState<Skill[]>([]), [found, setFound] = useState<{ skill?: Skill; names?: string[]; repo: string } | null>(null), [link, setLink] = useState(""), [problem, setProblem] = useState(""), [busy, setBusy] = useState(false);
  useEffect(() => { void get<Skill[]>("skills").then(setSkills); }, []);
  const run = async (work: () => Promise<void>) => { setProblem(""); setBusy(true); try { await work(); } catch (error) { setProblem((error as Error).message); } setBusy(false); };
  const find = (what: string) => run(async () => { setFound(null); setFound(await post<NonNullable<typeof found>>("skills/find", { link: what })); });
  const change = (action: string, name: string) => run(async () => { setSkills(await post<Skill[]>(`skills/${action}`, { name })); setFound(null); });
  return (
    <>
      <p>A skill tells NOKTO and his team how to do a kind of work well. Only its name is sent along with your questions. The text is loaded when a job needs it, which saves tokens.</p>
      <ul className="skills">{skills.map(({ name, description, source }) => <li key={name}><b>{name}</b><small>{description}{source && ` From ${source}.`}</small>{source && <button className="quiet" disabled={busy} onClick={() => void change("remove", name)}>Remove</button>}</li>)}</ul>
      <hr />
      <form onSubmit={(event) => { event.preventDefault(); void find(link); }}>
        <h3>Add a skill</h3>
        <p>Find one on <a href="https://www.skills.sh/" target="_blank" rel="noreferrer">skills.sh</a> and paste its link. Most of them are made for programming tools; those about writing, planning and thinking work best here.</p>
        <label className="field">Link<input value={link} onChange={(event) => setLink(event.target.value)} placeholder="https://www.skills.sh/owner/repo/skill" maxLength={500} /></label>
        <div className="actions"><button className="solid" disabled={busy || !link.trim()}>{busy ? "Looking" : "Look at it"}</button></div>
      </form>
      {problem && <p className="status" role="alert">{problem}</p>}
      {found?.names && <><p>There are {found.names.length} skills in {found.repo}. Choose one.</p><div className="looks">{found.names.map((name) => <button key={name} disabled={busy} onClick={() => void find(`${found.repo}/${name}`)}>{name}</button>)}</div></>}
      {found?.skill && <section className="local" aria-label={`The skill ${found.skill.name}`}>
        <h3>{found.skill.name}</h3><p>{found.skill.description}</p>
        <pre className="notes" tabIndex={0}>{found.skill.text}</pre>
        <small>Strangers write these texts, so read it first and add only what you understand. NOKTO takes the text alone and never runs scripts that come with it. He still asks you before every risky step.</small>
        <div className="actions"><button className="solid" disabled={busy} onClick={() => void change("add", found.skill!.name)}>Add this skill</button><button className="quiet" onClick={() => setFound(null)}>Cancel</button></div>
      </section>}
    </>
  );
}

function Voice({ settings, save, level }: { settings: Settings; save: Save; level: ReactNode }) {
  const [mics, setMics] = useState<MediaDeviceInfo[]>([]);
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  useEffect(() => {
    void navigator.mediaDevices.enumerateDevices().then((all) => setMics(all.filter((device) => device.kind === "audioinput" && device.deviceId !== "default" && device.deviceId !== "communications")));
    const load = () => setVoices(speechSynthesis.getVoices());
    load();
    speechSynthesis.addEventListener("voiceschanged", load);
    return () => speechSynthesis.removeEventListener("voiceschanged", load);
  }, []);
  const [natural, setNatural] = useState<NaturalStatus | null>(null);
  const busy = natural?.state === "downloading" || natural?.state === "starting";
  useEffect(() => { void get<NaturalStatus>("voice").then(setNatural); }, [settings.naturalReady]);
  useEffect(() => {
    if (!busy) return;
    const timer = window.setInterval(() => { void get<NaturalStatus>("voice").then(setNatural); }, 700);
    return () => window.clearInterval(timer);
  }, [busy]);
  const change = (action: string) => () => { void post<NaturalStatus>(`voice/${action}`).then(setNatural); };
  const speech = useSpeech(settings);
  const test = (who: Who) => () => {
    speech.begin({ who, onStart: () => undefined, onEnd: () => undefined });
    speech.feed(who === "rival" ? "I have read everything he told you. Some of it was even correct." : "Good evening. This is how I sound when I read you a longer answer.", true);
  };
  const isNatural = [settings.voice, settings.rivalVoice].some((voice) => !voice || voice.startsWith("kokoro:"));
  const choices = <>
    <optgroup label="Natural, English only">{NATURAL_VOICES.map(({ id, name }) => <option key={id} value={`kokoro:${id}`}>{name}</option>)}</optgroup>
    <optgroup label="Windows">{voices.map((voice) => <option key={voice.voiceURI} value={voice.voiceURI}>{voice.name}</option>)}</optgroup>
  </>;
  return (
    <>
      <label className="field">Microphone<select value={settings.micId} onChange={(event) => void save({ micId: event.target.value })}>
        <option value="">Windows default</option>{mics.map((mic, index) => <option key={mic.deviceId} value={mic.deviceId}>{mic.label || `Microphone ${index + 1}`}</option>)}</select></label>
      {level}
      <Switch label="Only answer after “Hey Nokto”" on={settings.wake} onChange={(wake) => void save({ wake })} />
      <Switch label="Speak answers aloud" on={settings.speak} onChange={(speak) => void save({ speak })} />
      <div className="voice-row"><label className="field">NOKTO’s voice<select value={settings.voice || `kokoro:${NATURAL_VOICES[0].id}`} onChange={(event) => void save({ voice: event.target.value })}>{choices}</select></label>
        <button className="quiet" onClick={test("nokto")}>Hear NOKTO</button></div>
      <div className="voice-row"><label className="field">Vektra’s voice<select value={settings.rivalVoice} onChange={(event) => void save({ rivalVoice: event.target.value })}><option value="">Automatic, never the same as NOKTO</option>{choices}</select></label>
        <button className="quiet" onClick={test("rival")}>Hear Vektra</button></div>
      {natural?.state === "downloading" && <><progress value={natural.progress} /><p role="status">Getting the natural voice, {Math.round(natural.progress * 100)}% of 206 MB. Until then Windows speaks.</p></>}
      {natural?.state === "starting" && <p role="status">The natural voice is starting.</p>}
      {(natural?.state === "none" || natural?.state === "failed") && isNatural && <div className="actions"><button className="quiet" onClick={change("install")}>Get the natural voice, 206 MB</button></div>}
      {natural?.error && <p className="status" role="alert">{natural.error}</p>}
      <label className="field">Speed<input type="range" min="0.6" max="1.6" step="0.1" defaultValue={settings.rate} onPointerUp={(event) => void save({ rate: Number(event.currentTarget.value) })} onKeyUp={(event) => void save({ rate: Number(event.currentTarget.value) })} /></label>
      {natural?.state === "ready" && <div className="actions"><button className="quiet" onClick={change("remove")}>Remove the natural voice</button></div>}
    </>
  );
}

function Updates({ settings }: { settings: Settings }) {
  const [status, setStatus] = useState<UpdateStatus | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => { void get<UpdateStatus>("update").then(setStatus); }, []);
  useEffect(() => {
    if (status?.state !== "downloading") return;
    const timer = window.setInterval(() => { void get<UpdateStatus>("update").then(setStatus); }, 500);
    return () => window.clearInterval(timer);
  }, [status?.state]);
  const call = async (path: string) => {
    setBusy(true); setMessage("");
    try {
      const next = await post<UpdateStatus>(path);
      setStatus(next);
      if (path === "update/check" && !next.latest) setMessage("You have the newest version.");
    } catch (error) { setMessage((error as Error).message); }
    setBusy(false);
  };
  return (
    <>
      <p>You have version {settings.version}.</p>
      {status?.latest && <><p><b>Version {status.latest} is ready.</b></p>{status.notes && <pre className="notes">{status.notes}</pre>}</>}
      {status?.state === "downloading" ? <><progress value={status.progress} /><p>Downloading. NOKTO closes, updates and reopens by itself.</p></> : (
        <div className="actions">
          {status?.latest ? <button className="solid" disabled={busy} onClick={() => void call("update/install")}>Update now</button>
            : <button className="solid" disabled={busy} onClick={() => void call("update/check")}>{busy ? "Checking…" : "Check for updates"}</button>}
        </div>
      )}
      {(status?.error || message) && <p role="status">{status?.error || message}</p>}
      <small>Your key, chat and memories stay when you update.</small>
    </>
  );
}

type Check = { name: string; ok: boolean; detail: string };
/** Tries out on this PC everything that NOKTO needs to work with programs. */
function PcCheck() {
  const [state, setState] = useState<"" | "busy">("");
  const [checks, setChecks] = useState<Check[]>([]);
  const run = () => { setState("busy"); setChecks([]); post<Check[]>("check").then(setChecks, (error: Error) => setChecks([{ name: "The test itself", ok: false, detail: error.message }])).finally(() => setState("")); };
  return (
    <>
      <p>Test whether NOKTO can see and use this PC. He moves your mouse and types one sentence into his own text field. Leave the mouse alone for a moment.</p>
      <div className="actions"><button className="quiet" onClick={run} disabled={Boolean(state)}>{state ? "Testing" : "Test PC control"}</button></div>
      {checks.length > 0 && <ul className="checks">{checks.map(({ name, ok, detail }) => <li key={name} data-ok={ok}><b>{ok ? "Works" : "Fails"}</b> {name}<small>{detail}</small></li>)}</ul>}
    </>
  );
}

/** Every time the program has stood still for a moment, from the start on. */
const pauses: Array<{ at: number; ms: number; doing: string }> = [];
new PerformanceObserver((list) => { for (const { startTime, duration } of list.getEntries()) if (duration > 120) pauses.push({ at: startTime, ms: Math.round(duration), doing: document.querySelector("main")?.dataset.mode ?? "starting" }); }).observe({ type: "longtask", buffered: true });

/** Measures how smoothly this PC draws NOKTO, and names the graphics card that does it. */
function SpeedCheck() {
  const [result, setResult] = useState("");
  const run = () => {
    setResult("Measuring for five seconds");
    const gl = document.createElement("canvas").getContext("webgl2"), info = gl?.getExtension("WEBGL_debug_renderer_info"), card = String((info && gl?.getParameter(info.UNMASKED_RENDERER_WEBGL)) || "unknown");
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
    const began = performance.now();
    let last = began, longest = 0;
    const drawn = pace.drawn;
    const step = (now: number) => {
      longest = Math.max(longest, now - last); last = now;
      if (now - began < 5000) { requestAnimationFrame(step); return; }
      const worst = [...pauses].sort((a, b) => b.ms - a.ms).slice(0, 4).map(({ ms, doing, at }) => `${(ms / 1000).toFixed(1)} s (${doing}, ${Math.round(at / 1000)} s after the start)`);
      setResult(`${Math.round((pace.drawn - drawn) / ((now - began) / 1000))} pictures a second, longest wait ${Math.round(longest)} ms.\nGraphics: ${card}.\n${worst.length ? `Longest pauses so far: ${worst.join(", ")}.` : "No pauses so far."}`);
    };
    requestAnimationFrame(step);
  };
  return (
    <>
      <p>Does NOKTO stutter or freeze? This shows how fast he is drawn, and when he stood still.</p>
      <div className="actions"><button className="quiet" onClick={run}>Test the speed</button></div>
      {result && <pre className="notes" role="status">{result}</pre>}
    </>
  );
}

function AppSection({ onForgetAll }: { onForgetAll: () => void }) {
  const [step, setStep] = useState<"" | "memory" | "uninstall">("");
  const [wipe, setWipe] = useState(false);
  const [error, setError] = useState("");
  return (
    <>
      <div className="actions"><button className="solid" onClick={() => void post("data-folder")}>Open my data folder</button></div>
      <hr />
      <SpeedCheck />
      <hr />
      <PcCheck />
      <hr />
      <p>Forget every memory. Chat, reports and settings stay.</p>
      <div className="actions">{step === "memory"
        ? <><button className="danger" onClick={() => { setStep(""); onForgetAll(); }}>Forget everything</button><button className="quiet" onClick={() => setStep("")}>Keep them</button></>
        : <button className="quiet" onClick={() => setStep("memory")}>Forget all memories</button>}</div>
      <hr />
      <p>Remove NOKTO from this computer.</p>
      {step === "uninstall" ? <>
        <label className="row"><span>Also delete my key, chat and memories</span><input type="checkbox" role="switch" checked={wipe} onChange={(event) => setWipe(event.target.checked)} /></label>
        <div className="actions"><button className="danger" onClick={() => { post("uninstall", { wipe }).catch((cause: Error) => setError(cause.message)); }}>Uninstall NOKTO</button><button className="quiet" onClick={() => setStep("")}>Keep NOKTO</button></div>
      </> : <div className="actions"><button className="quiet" onClick={() => setStep("uninstall")}>Uninstall</button></div>}
      {error && <p role="alert">{error}</p>}
    </>
  );
}

export default function SettingsPanel({ settings, section, onSection, level, onForgetAll }: { settings: Settings; section: Section; onSection: (section: Section) => void; level: ReactNode; onForgetAll: () => void }) {
  const [note, setNote] = useState("");
  const save: Save = async (changes) => {
    setNote("");
    try { await post("settings", changes); setNote("Saved"); } catch (error) { setNote((error as Error).message); }
  };
  useEffect(() => setNote(""), [section]);
  return (
    <div className="settings">
      <nav aria-label="Settings sections">{SECTIONS.map((name) => <button key={name} className={name === section ? "on" : ""} aria-current={name === section} onClick={() => onSection(name)}>{name}</button>)}</nav>
      <div className="settings-body">
        {section === "Look" && <Look settings={settings} save={save} />}
        {section === "AI" && <><Ai settings={settings} save={save} /><hr /><FreeAis settings={settings} save={save} /><hr /><OtherAi settings={settings} save={save} /><hr /><OnThisPc settings={settings} save={save} /></>}
        {section === "Skills" && <Skills />}
        {section === "Voice" && <Voice settings={settings} save={save} level={level} />}
        {section === "Companion" && <>
          <Switch label="Show the companion when I minimize" note="NOKTO moves to the corner and stays above other programs" on={settings.companion} onChange={(companion) => void save({ companion })} />
          <Switch label="Ctrl Shift Space to talk" note="Works in any program" on={settings.hotkey} onChange={(hotkey) => void save({ hotkey })} />
          <Switch label="Start with Windows" note="Opens as the companion" on={settings.startAtLogin} onChange={(startAtLogin) => void save({ startAtLogin })} />
        </>}
        {section === "Guard" && <GuardSection settings={settings} save={save} />}
        {section === "Updates" && <Updates settings={settings} />}
        {section === "App" && <AppSection onForgetAll={onForgetAll} />}
        <div className="note" role="status">{note}</div>
      </div>
    </div>
  );
}
