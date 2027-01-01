import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties, ReactNode } from "react";
import { get, post, stream } from "./api";
import type { Answer, MemoryGraph, Settings } from "./api";
import { dismissed, invited } from "./hud/duo";
import { hologramLook, hologramSubject, insideOf, isAnotherOne, isHologramChange, isHologramIntent, isPutTogether, isTakeApart, MINDS, mindOf, openingOf, savedHolograms, savedLook, saveHologram, saveLook } from "./hologram";
import type { HoloLook, HoloSpec } from "./hologram";
import { onShow } from "./scene/Hologram";
import { birth, whenBorn } from "./scene/places";
import { light as lightly } from "./pace";
import { boardWish, lessonsOf } from "./board";
import { duelWish } from "./duel";
import { isMapWish } from "./learningMap";
import type { Lesson } from "./board";
import { hologramViews } from "./scene/hologramViews";
import { memoryColors } from "./scene/memoryLayout";
import BlockStage from "./hud/BlockStage";
import { HudContext } from "./hud/context";
import { captureFrame } from "./hud/frames";
import { growBlocks, placeBlock, settleBlocks } from "./hud/grid";
import { addHistory, loadHistory, storeHistory } from "./hud/history";
import { isDemoIntent, isGuideWish, isPcTask, isResearchIntent, recordWish, topicFromPrompt, uiCommand, visionIntent } from "./hud/intents";
import type { UiCommand } from "./hud/intents";
import ScreenPicker from "./hud/ScreenPicker";
import type { BlockContent, HistoryEntry, HudBlock } from "./hud/types";
import { useMedia } from "./hud/useMedia";
import { useResearch } from "./hud/useResearch";
import { micMeter } from "./hud/useVoiceInput";
import Scene from "./scene/Scene";
import { applyTheme, backdropOf, bodyOf, themeById } from "./themes";
import { Approval, Doing, MadeFiles, PlanList, Recording } from "./ui/Approval";
import Board from "./ui/Board";
import type { BoardHandle } from "./ui/Board";
import Chat from "./ui/Chat";
import { Coaching } from "./ui/Coaching";
import Duel from "./ui/Duel";
import Help from "./ui/Help";
import { AttachButton, Chips, useDropAnywhere, useFiles } from "./ui/Files";
import type { Attachment } from "./ui/Files";
import Icon from "./ui/Icon";
import MemoryPanel from "./ui/MemoryPanel";
import Menu from "./ui/Menu";
import type { MenuItem } from "./ui/Menu";
import Panel from "./ui/Panel";
import SettingsPanel from "./ui/SettingsPanel";
import type { Section } from "./ui/SettingsPanel";
import Rim, { FlowLayer } from "./ui/Rim";
import Models, { specOf } from "./ui/Models";
import { LIBRARY } from "./library";
import Speech from "./ui/Words";
import WindowBar from "./ui/WindowBar";
import { useNokto, useConversation, useSettings } from "./useNokto";
import type { Frame } from "./useNokto";

type PanelId = "chat" | "settings" | "help" | "history" | "models";
const EMPTY: MemoryGraph = { nodes: [], edges: [] };
/** What is on the projector. `spec` is empty while a new design is being made. */
type Show = {
  title: string; spec: HoloSpec | null;
  /** What is being done to it, or empty. */
  busy: string;
  /** What was asked for, and the ready-made models that were turned down. */
  subject: string; skip: string[];
  parts: number;
};
/** Meanwhile the draft can already be seen. */
const CHECKING = "Checking the shape";
/** Pictures of a design, or nothing when this PC cannot draw them: the work goes on without. */
const viewsOf = (spec: HoloSpec) => { try { return hologramViews(spec, spec.model && onShow.built ? onShow.built : undefined); } catch (error) { console.warn("No pictures of the hologram:", error); return ""; } };

const SLOW = "nokto.slow";
const Level = () => <meter className="level" min={-60} max={0} value={micMeter.use().level} aria-label="Microphone level" />;

/** Fades the command line away while nobody is using the mouse or keyboard. */
function useQuiet(delay = 6000) {
  const [quiet, setQuiet] = useState(false);
  useEffect(() => {
    let timer = 0;
    const wake = () => { setQuiet(false); window.clearTimeout(timer); timer = window.setTimeout(() => setQuiet(true), delay); };
    wake();
    const events = ["pointermove", "pointerdown", "keydown"] as const;
    events.forEach((name) => window.addEventListener(name, wake, { passive: true }));
    return () => { window.clearTimeout(timer); events.forEach((name) => window.removeEventListener(name, wake)); };
  }, [delay]);
  return quiet;
}

export default function Dashboard({ initial }: { initial: Settings }) {
  const settings = useSettings(initial);
  const turns = useConversation();
  const [panels, setPanels] = useState<PanelId[]>(initial.configured ? [] : ["settings"]);
  const [section, setSection] = useState<Section>(initial.configured ? "Look" : "AI");
  const [menuOpen, setMenuOpen] = useState(false);
  const [memoryOpen, setMemoryOpen] = useState(false);
  const [graph, setGraph] = useState<MemoryGraph>(EMPTY);
  const [selected, setSelected] = useState("nokto");
  const [hologram, setHologram] = useState<Show | null>(null);
  const [apart, setApart] = useState(false);
  const [part, setPart] = useState("");
  const [library, setLibrary] = useState(savedHolograms);
  const [blocks, setBlocks] = useState<HudBlock[]>([]);
  const [history, setHistory] = useState<HistoryEntry[]>(loadHistory);
  /** The name of the second AI while it is in the room. */
  const [rival, setRival] = useState("");
  const [look, setLook] = useState<HoloLook>(savedLook);
  const show3d = (next: HoloLook) => { setLook(next); saveLook(next); };
  /** What NOKTO has just made on this PC. */
  const [files, setFiles] = useState<string[]>([]);
  /** The memories that went into the last answer. They light up in the field. */
  const [recalled, setRecalled] = useState<string[]>([]);
  const [boardOpen, setBoardOpen] = useState(false);
  const [drawing, setDrawing] = useState(false);
  /** The duel with Vektra: a topic, "any", an empty text for the list of topics, or null when there is none. */
  const [dueling, setDueling] = useState<string | null>(null);
  const [sources, setSources] = useState<Array<{ title: string; url: string }>>([]);
  const board = useRef<BoardHandle>(null);
  const [draft, setDraft] = useState("");
  const [hidden, setHidden] = useState(false);
  const [pick, setPick] = useState<((id: string) => void) | null>(null);
  const cols = useRef(12);
  const command = useRef<HTMLTextAreaElement>(null);
  const labels = useRef<HTMLDivElement>(null);
  const quiet = useQuiet();
  const light = lightly.use();
  /** Kept for the next start. After two weeks this PC gets a new chance: maybe something else was slowing it down. */
  const onSlow = useCallback(() => { localStorage.setItem(SLOW, String(Date.now())); void post("settings", { slow: true }); }, []);
  useEffect(() => { if (settings.slow && Date.now() - Number(localStorage.getItem(SLOW)) > 12e8) void post("settings", { slow: false }); }, []);
  /** The chat box and the windows come out of NOKTO, so he has to be there first. */
  const [alive, setAlive] = useState(birth.done);
  useEffect(() => whenBorn(() => setAlive(true)), []);

  const handle = useRef<(text: string) => void>(() => undefined);
  const nokto = useNokto(settings, (text) => handle.current(text));
  const { voice, mic } = nokto;
  const media = useMedia(useCallback(() => new Promise<string>((resolve) => {
    setPick(() => (id: string) => { setPick(null); resolve(id); });
  }), []));
  const theme = themeById(settings.theme);
  const body = useMemo(() => bodyOf(settings, "nokto"), [settings]), rivalBody = useMemo(() => bodyOf(settings, "rival"), [settings]);
  const bodies = useMemo(() => ({ nokto: body.core, rival: rivalBody.core }), [body, rivalBody]);
  useEffect(() => { applyTheme(theme, settings.still); }, [theme, settings.still, settings.theme]);

  const show = (id: PanelId) => setPanels((open) => [...open.filter((item) => item !== id), id]);
  const hide = (id: PanelId) => setPanels((open) => open.filter((item) => item !== id));
  const openSettings = (name: Section) => { setSection(name); show("settings"); };

  const loadGraph = useCallback(() => { void get<MemoryGraph>("graph").then(setGraph); }, []);
  useEffect(loadGraph, [loadGraph]);

  // ---- tiles
  const settle = (list: HudBlock[]) => settleBlocks(list, cols.current);
  const add = (list: HudBlock[], content: BlockContent) => [...list, placeBlock(list, content, cols.current)];
  const live = (list: HudBlock[]) => list.filter((block) => block.kind === "camera" || block.kind === "screen");
  const syncLive = (kind: "camera" | "screen", on: boolean, title: string) => setBlocks((list) => {
    const id = `live-${kind}`;
    const rest = list.filter((block) => block.id !== id);
    if (!on) return rest.length === list.length ? list : rest;
    return rest.length === list.length ? growBlocks(add(list, { id, kind, title }), cols.current) : list;
  });
  useEffect(() => syncLive("camera", Boolean(media.camera), "Camera"), [media.camera]);
  useEffect(() => syncLive("screen", Boolean(media.screen), "Shared screen"), [media.screen]);
  const closeBlock = (id: string) => {
    if (id === "live-camera") media.stopCamera();
    else if (id === "live-screen") media.stopScreen();
    else setBlocks((list) => list.filter((block) => block.id !== id));
  };

  const research = useResearch({
    onBlocks: (fresh) => setBlocks((list) => fresh.reduce(add, list)),
    onDone: (result) => {
      setBlocks(settle);
      setHistory((entries) => { const next = addHistory(entries, result.title, result.blocks, result.sources); storeHistory(next); return next; });
      if (result.memoryNodeId) setSelected(result.memoryNodeId);
      nokto.say(result.summary);
    },
    onFail: (message) => nokto.say(`I couldn't finish that research. ${message}`),
  });
  const clear = () => { research.cancel(); if (research.card?.status === "running") nokto.stop(); setBlocks([]); media.stopCamera(); media.stopScreen(); };
  const reopen = (entry: HistoryEntry) => {
    research.cancel();
    leaveViews();
    setBlocks((list) => settle(entry.blocks.reduce(add, live(list))));
    hide("history");
  };
  const leaveViews = () => { setMemoryOpen(false); setHologram(null); setBoardOpen(false); setDueling(null); };
  const startDuel = (topic: string) => { leaveViews(); setRival("Vektra"); setDueling(topic); };
  /** They do it again in the real program, and NOKTO only watches or gives hints. */
  const practice = (name: string) => void nokto.request((onText, signal) => stream<Answer>("practice", { name }, signal, onText));

  // ---- holograms
  const showHologram = (spec: HoloSpec, subject = spec.title, skip: string[] = []) => { setDueling(null); setMemoryOpen(false); setBoardOpen(false); setApart(false); setPart(""); setHologram({ title: spec.title, spec, busy: "", subject, skip, parts: 0 }); };
  const toOpen = useRef("");
  /** `skip` lists models to pass over; `own` asks NOKTO to design it himself instead of finding a model. */
  const design = async (subject: string, base: HoloSpec | null, { skip = [], own = false }: { skip?: string[]; own?: boolean } = {}) => {
    setDueling(null);
    setMemoryOpen(false);
    setBoardOpen(false);
    setPart("");
    const mind = !base && mindOf(subject);
    if (mind) { showHologram(MINDS[mind], subject); nokto.say(MINDS[mind].note); return; }
    if (base?.built) {
      // Their bodies are what they are. They can be opened, but not redrawn.
      const cut = openingOf(subject);
      if (cut === null) nokto.say("That body is real, so I can't redraw it. I can cut it open, or take it apart.");
      else { setHologram((now) => now && { ...now, spec: { ...base, cut } }); nokto.say(cut ? "Look inside." : "Closed again."); }
      return;
    }
    const ready = !base && !own && !skip.length && LIBRARY.find(({ title }) => title.toLowerCase() === subject.toLowerCase().replace(/^(?:the|an?|my) /, ""));
    if (ready) { showHologram(specOf(ready), subject); nokto.say(ready.note); return; }
    const show: Show = { title: base ? base.title : subject.replace(/^./, (letter) => letter.toUpperCase()).slice(0, 58), spec: base, busy: base ? "Changing it" : own ? "Designing" : "Looking for a model", subject: base ? hologram?.subject ?? subject : subject, skip, parts: 0 };
    setHologram(show);
    const made = await nokto.request(async (_onText, signal) => {
      const stage = (busy: string) => setHologram((now) => (now?.busy ? { ...now, busy } : now));
      const send = async (body: object) => (await stream<{ spec: HoloSpec }>("hologram", { subject, ...body }, signal, stage)).spec;
      const plain = base || own ? "" : insideOf(subject);
      let spec = await send(base ? { base, views: viewsOf(base), size: onShow.built?.size.toArray() ?? [] } : { skip, own, plain });
      // A ready-made model is whole. As soon as it stands there it is cut open.
      toOpen.current = plain && spec.model ? subject : "";
      if (!base && !spec.model) {
        signal.throwIfAborted();
        setApart(false);
        setHologram({ ...show, title: spec.title, spec, busy: CHECKING });
        const views = viewsOf(spec);
        setLibrary(saveHologram(spec));
        if (views) spec = await send({ base: spec, views, review: true });
        else void post("say", { text: spec.note });
      }
      return { spec, answer: spec.note || `Here is ${spec.title}.` };
    });
    if (made) { showHologram(made.spec, show.subject, skip); setLibrary(saveHologram(made.spec)); }
    else setHologram((now) => (now?.busy ? (now.spec ? { ...now, busy: "" } : null) : now));
  };
  /** Passes over the model on show. After a few tries NOKTO designs one. */
  const another = () => {
    if (!hologram) return;
    if (hologram.spec?.built) { const other = MINDS[hologram.spec.built === "nokto" ? "vektra" : "nokto"]; showHologram(other); nokto.say(other.note); return; }
    const skip = [...hologram.skip, ...(hologram.spec?.model ? [hologram.spec.model.uid] : [])];
    void design(hologram.subject, null, { skip, own: skip.length > 3 || !hologram.spec?.model });
  };
  const explain = (name: string, picture: string) => {
    if (!hologram?.spec) return;
    const { title } = hologram.spec;
    void nokto.request((onText, signal) => stream<Answer>("hologram/part", { title, name, picture }, signal, onText));
  };
  const explainRef = useRef(explain);
  explainRef.current = explain;
  const onPick = useCallback((name: string, picture: string) => explainRef.current(name, picture), []);
  const anotherRef = useRef(another);
  anotherRef.current = another;
  const openRef = useRef((_wish: string) => {});
  openRef.current = (wish) => { if (hologram?.spec) void design(`Cut it open to show ${wish}`, hologram.spec); };
  const onReady = useCallback((parts: number) => {
    if (!parts) { anotherRef.current(); return; }
    setHologram((now) => now && { ...now, parts });
    const wish = toOpen.current;
    toOpen.current = "";
    // Once it stands there whole.
    if (wish) window.setTimeout(() => openRef.current(wish), 3200);
  }, []);

  // ---- the board
  const teach = async (message: string, again = false, files: Attachment[] = []) => {
    setDueling(null);
    setMemoryOpen(false);
    setHologram(null);
    setBoardOpen(true);
    setDrawing(true);
    let lessons: Lesson[] = [];
    await nokto.request(async (onText, signal) => {
      while (!board.current) await new Promise((resolve) => setTimeout(resolve, 30));
      if (again || files.length || boardWish(message)) board.current.begin();
      const strokes = board.current.strokes();
      const answer = await stream<Answer>("board", { message, again, files, board: strokes, view: board.current.view(), picture: strokes.length ? await board.current.picture("image/jpeg") : "" }, signal, onText);
      setSources(answer.sources ?? []);
      return answer;
    }, "", () => nokto.openLines((raw, done) => (lessons = lessonsOf(raw, done)).map(({ say }) => ({ who: "nokto", text: say })), { onLine: (index) => board.current?.draw(lessons[index]) ?? Promise.resolve() }));
    setDrawing(false);
  };
  const openMap = async () => {
    setMemoryOpen(false); setHologram(null); setDueling(null); setBoardOpen(true);
    while (!board.current) await new Promise((resolve) => setTimeout(resolve, 30));
    board.current.map();
    nokto.say("This is what you have learned with me. Click something to go on from there.");
  };
  const saveBoard = async () => {
    if (!board.current) return;
    try { const { path } = await post<{ path: string }>("board/save", { picture: await board.current.picture("image/png", true) }); setFiles([path]); } catch (error) { nokto.say((error as Error).message); }
  };

  // ---- guides of what the user does
  const record = async (title: string) => {
    try { await post("record", { start: true, title: title === "Guide" ? `Guide ${new Date().toLocaleDateString([], { day: "numeric", month: "long" })}` : title }); } catch (error) { nokto.say((error as Error).message); return; }
    nokto.say("I am watching your screen now. Do it step by step, and press Finish when you are done.");
    window.setTimeout(() => void post("window", { action: "companion" }), 2600);
  };
  const finishRecord = async () => { const answer = await nokto.request((onText, signal) => stream<Answer>("record", {}, signal, onText)); if (answer?.files?.length) setFiles(answer.files); };

  /** He swallows all of it, and that is worth seeing. */
  const forgetAll = () => {
    hide("settings");
    setHologram(null);
    setBoardOpen(false);
    setSelected("nokto");
    setMemoryOpen(true);
    void post("learned/forget", {});
    window.setTimeout(() => void post("memory/forget", { id: "all" }), memoryOpen ? 100 : 2600);
  };

  // ---- what NOKTO does with a sentence
  const run = (name: UiCommand) => {
    const actions: Record<UiCommand, [() => void, string]> = {
      clear: [() => { clear(); setPanels([]); setBoardOpen(false); }, "Cleared."],
      models: [() => show("models"), "Here are the models I have ready. Pick one."],
      tidy: [() => setBlocks(settle), "Tidied up."],
      "camera-on": [() => void media.startCamera(), "Opening the camera."],
      "camera-off": [media.stopCamera, "The camera is off."],
      "screen-on": [() => void media.startScreen(), "Choose what to share."],
      "screen-off": [media.stopScreen, "I stopped looking at your screen."],
      memory: [() => { setHologram(null); setBoardOpen(false); setMemoryOpen(true); }, "Here is everything I remember."],
      forget: [() => { setHologram(null); setBoardOpen(false); setMemoryOpen(true); }, "Press Forget all, and I swallow every one of them."],
      history: [() => show("history"), "Here are your past reports."],
      chat: [() => show("chat"), "Here is our chat."],
      settings: [() => openSettings("Look"), "Here are the settings."],
      help: [() => show("help"), "Here is what I can do."],
      companion: [() => void post("window", { action: "companion" }), "I'll be in the corner."],
    };
    const [action, line] = actions[name];
    action();
    nokto.say(line);
  };

  /** The same by the hand of the AI, for every wording that the lines above do not know. */
  const control = ({ action, target }: { action: string; target: string }) => {
    const name = target.toLowerCase(), close = action === "close", panel = (["settings", "chat", "help", "history", "models"] as const).find((id) => name.includes(id) || name.includes(id.replace(/s$/, "")));
    if (action === "clear_tiles") clear();
    else if (action === "tidy_tiles") setBlocks(settle);
    else if (action === "wipe_board") board.current?.wipe();
    else if (action === "close_everything") { clear(); setPanels([]); leaveViews(); }
    else if (action === "close_tile") { const tile = blocks.find(({ title, kicker }) => `${title} ${kicker}`.toLowerCase().includes(name)); if (tile) closeBlock(tile.id); else if (blocks.length === 1 || !name) clear(); }
    else if (panel) { if (close) hide(panel); else if (panel === "settings") openSettings(section); else show(panel); }
    else if (name.includes("camera")) { if (close) media.stopCamera(); else void media.startCamera(); }
    else if (name.includes("screen")) { if (close) media.stopScreen(); else void media.startScreen(); }
    else if (name.includes("memory")) { if (!close) { setHologram(null); setBoardOpen(false); } setMemoryOpen(!close); }
    else if (name.includes("board")) { if (!close) { setHologram(null); setMemoryOpen(false); } setBoardOpen(!close); }
    else if (name.includes("hologram") && close) setHologram(null);
  };

  /** What an answer brings besides words: new files, and a wish for the projector. */
  const follow = async (answer: Answer | null) => {
    if (answer?.files?.length) setFiles(answer.files);
    if (answer?.recalled) setRecalled(answer.recalled);
    if (answer?.dashboard) { control(answer.dashboard); return; }
    if (answer?.board) { await teach(answer.board, true); return; }
    if (answer?.document) { await record(answer.document); return; }
    if (!answer?.hologram) return;
    const { change, wish } = answer.hologram;
    await design(wish, change ? hologram?.spec ?? null : null);
  };
  const stage = hologram?.spec?.title ?? "";
  const seeAndAsk = async (prompt: string, need: { screen: boolean; camera: boolean }, task = false) => {
    nokto.think();
    const images: Frame[] = [];
    if (need.screen) {
      const stream = media.liveScreen() ?? await media.startScreen();
      const frame = stream && await captureFrame(stream);
      if (frame) images.push({ ...frame, label: "screen" });
    }
    if (need.camera) {
      const stream = media.liveCamera() ?? await media.startCamera();
      const frame = stream && await captureFrame(stream);
      if (frame) images.push({ ...frame, label: "camera" });
    }
    if (!images.length) { nokto.announce(`I couldn't get a picture from your ${need.screen ? "screen" : "camera"}.`); return; }
    await follow(await nokto.request((onText, signal) => stream<Answer>("agent/ask", { message: prompt, images, rival, task, stage }, signal, onText), rival));
  };

  const send = async (raw: string, files: Attachment[] = []) => {
    const prompt = raw.trim() || (files.length ? "Look at this and help me with it." : "");
    if (!prompt || nokto.activity === "thinking") return;
    setFiles([]);
    setMenuOpen(false);
    const plain = prompt.toLowerCase().replace(/[^a-z ]/g, "").trim();
    if (files.length) {
      // What was brought along decides: this is about it, whatever the words look like.
      if (boardOpen || boardWish(prompt)) { await teach(prompt, false, files); return; }
      await follow(await nokto.request((onText, signal) => stream<Answer>("agent/ask", { message: prompt, files, rival, task: isPcTask(prompt), stage }, signal, onText), rival));
      return;
    }
    const guest = invited(prompt);
    if (guest) {
      if (rival) { nokto.perform(`${rival}: I am already here. Ask something worth answering.`, rival); return; }
      setRival(guest);
      nokto.perform(`NOKTO: Bringing ${guest} in.\n${guest}: So this is where you keep yourself, Nokto. Small. Go on, ask us something, and I will tell you where he is wrong.\nNOKTO: He means hello.`, guest);
      return;
    }
    if (rival && (dismissed(prompt) || plain === "hi nokto")) {
      nokto.perform(`${rival}: Fine. You will miss the accuracy.`, rival, () => setRival(""));
      return;
    }
    if (plain === "kaizen") {
      const linked = new Set(graph.edges.flatMap((edge) => [edge.source, edge.target]));
      const alone = graph.nodes.filter((node) => node.id !== "nokto" && !linked.has(node.id)).length;
      nokto.say(`I hold ${graph.nodes.length - 1} memories and ${graph.edges.length} links. ${alone ? `${alone} of them are not connected to anything.` : "Everything is connected."}`);
      return;
    }
    const wanted = uiCommand(prompt);
    if (wanted && !(boardOpen && wanted === "clear")) { run(wanted); return; }
    if (isDemoIntent(prompt)) { leaveViews(); setBlocks(live); nokto.think(); research.startDemo(); return; }
    const guide = recordWish(prompt);
    if (guide !== null) { if (guide) await record(guide); else await finishRecord(); return; }
    if (boardOpen) {
      if (/^(?:wipe|clear|clean|erase|empty)(?: (?:the|this|it|all|off))*(?: (?:white)?board)?(?: clean| off)?$/.test(plain)) { board.current?.wipe(); nokto.say("Clean."); return; }
      if (/^(?:close|hide|leave|exit)(?: (?:the|this|it))?(?: (?:white)?board)?$/.test(plain)) { setBoardOpen(false); nokto.say("Closed."); return; }
      if (/^save(?: (?:the|this|it))?(?: (?:white)?board| picture)?$/.test(plain)) { await saveBoard(); return; }
    }
    if (isMapWish(prompt)) { await openMap(); return; }
    const challenge = duelWish(prompt);
    if (challenge !== null) { startDuel(challenge || "any"); return; }
    const show = isGuideWish(prompt), lesson = show ? null : boardWish(prompt);
    if (lesson !== null) {
      if (lesson) await teach(lesson); else { setMemoryOpen(false); setHologram(null); setBoardOpen(true); nokto.say("The board is ready. What shall we look at?"); }
      return;
    }
    if (wanted) { run(wanted); return; }
    const task = show || isPcTask(prompt);
    if (hologram?.spec && !task) {
      const wantedLook = hologramLook(prompt);
      if (wantedLook) { show3d(wantedLook); nokto.say(wantedLook === "solid" ? "Here it is as a solid object." : wantedLook === "light" ? "Here it is as light." : "Back to cubes."); return; }
      if (isTakeApart(prompt)) { setApart(true); nokto.say("Here are its parts. Point at one to see its name."); return; }
      if (isPutTogether(prompt)) { setApart(false); nokto.say("Back in one piece."); return; }
      if (/^(?:close|hide|remove|turn off)(?: (?:it|the|this|that))?(?: holo\w*)?$/.test(plain)) { setHologram(null); nokto.say("Closed."); return; }
      if (isAnotherOne(prompt)) { another(); return; }
      if (isHologramChange(prompt) && !isHologramIntent(prompt)) {
        await design(prompt, hologram.spec);
        return;
      }
    }
    if (task) {
      // "In this folder" is what the shared screen shows.
      if (media.liveScreen() && !show) { await seeAndAsk(prompt, { screen: true, camera: false }, true); return; }
      await follow(await nokto.request((onText, signal) => stream<Answer>("agent/ask", { message: prompt, focus_node_id: selected, rival, task, stage }, signal, onText), rival));
      return;
    }
    if (isHologramIntent(prompt)) {
      const subject = hologramSubject(prompt);
      if (subject) await design(subject, null); else { setDraft("Show me a hologram of "); command.current?.focus(); nokto.say("Of what?"); }
      return;
    }
    if (isResearchIntent(prompt)) { leaveViews(); setBlocks(live); nokto.think(); void research.start(topicFromPrompt(prompt)); return; }
    // While the board is up, every question is answered on it.
    if (boardOpen) { await teach(prompt); return; }
    const vision = visionIntent(prompt);
    const [seesScreen, seesCamera] = [Boolean(media.liveScreen()), Boolean(media.liveCamera())];
    if (vision && !(vision.weak && !seesScreen && !seesCamera)) {
      const open = vision.generic || vision.weak;
      await seeAndAsk(prompt, { screen: vision.screen || (open && seesScreen), camera: vision.camera || (open && seesCamera) || (vision.generic && !seesScreen && !seesCamera) });
      return;
    }
    const answer = await nokto.request((onText, signal) => stream<Answer>("agent/ask", { message: prompt, focus_node_id: selected, rival, stage }, signal, onText), rival);
    if (answer?.memory_node_id && selected !== "nokto") setSelected(answer.memory_node_id);
    await follow(answer);
  };
  handle.current = (text) => { void send(text); };

  const attached = useFiles(nokto.announce);
  useDropAnywhere(attached);

  // ---- the desktop side and the keyboard
  const talk = () => { if (nokto.activity === "speaking") nokto.stop(); else mic.toggle(); };
  const talkRef = useRef(talk);
  const onCore = useCallback(() => talkRef.current(), []);
  talkRef.current = talk;
  const micStop = mic.stop;
  useEffect(() => window.desktop.onCommand((command) => {
    if (command.type === "memory") loadGraph();
    if (command.type === "hidden") { setHidden(true); micStop(); }
    if (command.type === "shown") setHidden(false);
    if (command.type === "talk") talkRef.current();
    if (command.type === "prompt" && command.text) handle.current(command.text);
  }), [loadGraph, micStop]);
  useEffect(() => {
    const prompt = new URLSearchParams(window.location.search).get("prompt");
    if (prompt) handle.current(prompt);
  }, []);

  const escape = () => {
    if (menuOpen) setMenuOpen(false);
    else if (panels.length) hide(panels[panels.length - 1]);
    else if (hologram) setHologram(null);
    else if (dueling !== null) setDueling(null);
    else if (boardOpen) setBoardOpen(false);
    else if (memoryOpen) setMemoryOpen(false);
    else setMenuOpen(true);
  };
  const escapeRef = useRef(escape);
  escapeRef.current = escape;
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const field = (event.target as HTMLElement).closest("input, textarea, select");
      if (event.key === "Escape" && !document.querySelector(".scrim")) {
        if (field) (field as HTMLElement).blur(); else escapeRef.current();
      } else if (event.ctrlKey && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setHologram(null);
        setMemoryOpen(true);
      } else if (event.key === "F11") {
        event.preventDefault();
        void post("window", { action: "fullscreen" });
      } else if (event.key === "/" && !field) {
        event.preventDefault();
        command.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const mode = memoryOpen ? "memory" : hologram ? "hologram" : boardOpen || dueling !== null ? "board" : blocks.length ? "wall" : "home";
  const menu: MenuItem[] = [
    { id: "chat", label: "Chat", icon: "chat", active: panels.includes("chat"), run: () => (panels.includes("chat") ? hide("chat") : show("chat")) },
    { id: "research", label: "Research", icon: "research", active: Boolean(blocks.length), entries: [
      { label: "New report", run: () => { leaveViews(); setDraft("Research "); command.current?.focus(); } },
      { label: "Past reports", run: () => show("history") },
      ...(blocks.length ? [{ label: "Tidy tiles", run: () => setBlocks(settle) }, { label: "Clear tiles", run: clear }] : []),
    ] },
    { id: "hologram", label: "Hologram", icon: "hologram", active: Boolean(hologram), entries: [
      { label: "Ready-made models", on: panels.includes("models"), run: () => show("models") },
      { label: "New hologram", run: () => { setMemoryOpen(false); setDraft("Show me a hologram of "); command.current?.focus(); } },
      ...library.slice(0, 6).map((spec) => ({ label: spec.title, on: hologram?.spec === spec, run: () => showHologram(spec) })),
    ] },
    { id: "board", label: "Board", icon: "edit", active: boardOpen, run: () => { setMemoryOpen(false); setHologram(null); setDueling(null); setBoardOpen(!boardOpen); } },
    { id: "skills", label: "What you can do", icon: "skills", run: () => void openMap() },
    { id: "duel", label: "Duel Vektra", icon: "duel", active: dueling !== null, run: () => (dueling === null ? startDuel("") : setDueling(null)) },
    { id: "vision", label: "Vision", icon: "eye", active: Boolean(media.camera || media.screen), entries: [
      { label: media.camera ? "Turn camera off" : "Turn camera on", on: Boolean(media.camera), run: () => (media.camera ? media.stopCamera() : void media.startCamera()) },
      { label: media.screen ? "Stop sharing screen" : "Share a screen", on: Boolean(media.screen), run: () => (media.screen ? media.stopScreen() : void media.startScreen()) },
      ...(media.devices.length > 1 ? media.devices.map((device) => ({ label: device.label, on: device.id === media.deviceId, run: () => media.chooseDevice(device.id) })) : []),
    ] },
    { id: "memory", label: "Memory", icon: "memory", active: memoryOpen, run: () => { setHologram(null); setBoardOpen(false); setMemoryOpen(!memoryOpen); } },
    { id: "companion", label: "Shrink to corner", icon: "companion", run: () => void post("window", { action: "companion" }) },
    { id: "settings", label: "Settings", icon: "settings", active: panels.includes("settings"), run: () => openSettings(section) },
    { id: "help", label: "Help", icon: "help", active: panels.includes("help"), run: () => show("help") },
  ];

  // Tags for the closest memories; the selected one always has its tag.
  const tags = useMemo(() => {
    const direct = new Set(graph.edges.filter((edge) => edge.source === "nokto" || edge.source === selected || edge.target === selected).flatMap((edge) => [edge.source, edge.target]));
    const colors = memoryColors(graph);
    return graph.nodes.filter((node) => node.id !== "nokto" && direct.has(node.id)).slice(-90).map((node) => ({ ...node, color: colors.get(node.id) }));
  }, [graph, selected]);

  const running = research.card?.status === "running" ? research.card : null;
  const status = mic.error || media.error || (mic.silent ? "No sound is coming from this microphone." : "");
  const listening = mic.enabled && voice === "listening";
  const placeholder = !settings.configured ? "Add a free key in Settings to start"
    : voice === "thinking" ? "Thinking" : listening ? (mic.phase === "hearing" ? "Hearing you" : mic.phase === "transcribing" ? "Got it" : settings.wake && !mic.awake ? "Say “Hey Nokto”" : "Listening") : "Ask NOKTO anything";
  const levelRow: ReactNode = <div className="actions"><Level /><button className="quiet" onClick={mic.toggle}>{mic.enabled ? "Stop test" : "Test microphone"}</button></div>;

  const shift = menuOpen ? 0.05 : panels.length === 1 && window.innerWidth > 1000 ? -0.13 : 0;

  return (
    <HudContext.Provider value={{ streams: { camera: media.camera, screen: media.screen } }}>
      <main className="dashboard" data-mode={mode} data-windowed={!settings.fullscreen || undefined} data-voice={voice} data-company={Boolean(rival)} style={{ "--rival": rivalBody.a, "--rival2": rivalBody.b } as CSSProperties} data-quiet={quiet && !menuOpen && !panels.length && voice === "idle" && !draft && !attached.held.length} onContextMenu={(event) => event.preventDefault()}>
        {/* Behind the small window nobody sees it. On a slow PC it gives everything back meanwhile, and he builds himself again afterwards. */}
        {!(hidden && light) && <Scene
          onSlow={onSlow}
          mode={mode} body={body} rivalBody={rivalBody} backdrop={backdropOf(settings)} calm={settings.still} paused={hidden} onCore={onCore}
          shift={shift}
          graph={graph} recalled={recalled} selected={selected} onSelect={setSelected} labels={labels}
          hologram={hologram?.spec ?? null} building={Boolean(hologram?.busy) && hologram?.busy !== CHECKING} rival={Boolean(rival)} apart={apart} look={look} onPart={setPart} onPick={onPick} onReady={onReady}
        />}
        {menuOpen && <div className="menu-shade" onPointerDown={() => setMenuOpen(false)} />}
        <i className="core-anchor" aria-hidden="true" />

        {mode === "memory" && <div className="tags" ref={labels}>{tags.map((node) => (
          <button key={node.id} data-id={node.id} className={node.id === selected ? "on" : ""} style={{ "--c": node.color } as CSSProperties} onClick={() => setSelected(node.id)}>{node.label}</button>
        ))}</div>}
        {mode === "hologram" && hologram && (
          <div className="stand">
            <p className="part-name">{hologram.busy || part}</p>
            <h2>{hologram.title}</h2>
            {hologram.spec?.by && <p className="made-by">Designed by {hologram.spec.by}</p>}
            {hologram.spec?.model && <p className="made-by"><a href={hologram.spec.model.url} target="_blank" rel="noreferrer">Model by {hologram.spec.model.author}</a>, {hologram.spec.model.license}</p>}
            {hologram.spec && <div className="looks" role="radiogroup" aria-label="Look of the hologram">{(["particles", "light", "solid"] as const).map((name) => (
              <button key={name} role="radio" aria-checked={look === name} onClick={() => show3d(name)}>{name === "particles" ? "Cubes" : name[0].toUpperCase() + name.slice(1)}</button>
            ))}</div>}
            <div className="actions">
              {hologram.spec && !hologram.busy && <>
                {hologram.parts > 1 && <button className={`quiet${apart ? " on" : ""}`} aria-pressed={apart} onClick={() => setApart(!apart)}>{apart ? "Put together" : "Take apart"}</button>}
                <button className="quiet" onClick={another}>{hologram.spec.built ? `Show ${hologram.spec.built === "nokto" ? "Vektra" : "NOKTO"}` : "Another one"}</button>
              </>}
              <button className="quiet" onClick={() => { if (hologram.busy) nokto.stop(); if (!hologram.busy || !hologram.spec) setHologram(null); }}>{!hologram.busy ? "Close" : hologram.spec ? "Keep as it is" : "Cancel"}</button>
            </div>
          </div>
        )}
        <div className="wall-holder" hidden={mode !== "wall" && mode !== "home"}>
          <BlockStage blocks={blocks} onChange={setBlocks} onClose={closeBlock} onMetrics={(count) => { cols.current = count; }} />
        </div>

        {mode === "board" && dueling !== null && <Duel topic={dueling} onSay={(script) => nokto.perform(script, rival || "Vektra")} onClose={() => { nokto.stop(); setDueling(null); }} />}
        {mode === "board" && boardOpen && <Board ref={board} busy={drawing} sources={sources} onDuel={startDuel} onPractice={practice} onDo={(wish) => void send(wish)} onSave={() => void saveBoard()} onTeach={(wish) => { void teach(wish); }} onClose={() => { if (drawing) nokto.stop(); setBoardOpen(false); }} />}

        <Speech text={nokto.caption} voice={voice} aloud={settings.speak} mode={mode} who={nokto.speaker} />

        <PlanList />
        <div className="talk">
          {running && <div className="progress" role="status"><span>{running.title}</span><span>{running.stage}</span><progress value={running.progress} /></div>}
          {mode === "hologram" && hologram?.spec && !hologram.busy && !part && voice === "idle" && <p className="hint">Click a part and NOKTO explains it</p>}
          <Recording onStop={() => void finishRecord()} />
          <Doing />
          <Coaching />
          <Approval />
          <MadeFiles files={files} onClose={() => setFiles([])} />
          {status && <p className="status" role="alert">{status} {(mic.silent || mic.error) && <button className="link" onClick={() => openSettings("Voice")}>Choose a microphone</button>}</p>}
          {alive && <form className="command pop" data-tall={draft.includes("\n") || draft.length > 60 || undefined} onSubmit={(event) => { event.preventDefault(); if (nokto.activity === "thinking" || (!draft.trim() && !attached.held.length)) return; void send(draft, attached.take()); setDraft(""); }}
            onPaste={attached.onPaste} onDrop={attached.onDrop} onDragOver={attached.onDragOver}>
            <Rim dense={0.7} />
            <Chips files={attached} />
            <AttachButton files={attached} />
            <button type="button" className="mic" onClick={talk} aria-pressed={mic.enabled} aria-label={voice === "speaking" ? "Stop speaking" : mic.enabled ? "Turn microphone off" : "Turn microphone on"}><Icon name={voice === "speaking" ? "stop" : "mic"} /></button>
            <textarea ref={command} rows={1} value={draft} onChange={(event) => setDraft(event.target.value)} placeholder={nokto.heard || placeholder} aria-label="Message NOKTO" maxLength={16000}
              onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); event.currentTarget.form?.requestSubmit(); } }} />
            {(draft.trim() || attached.held.length > 0) && <button className="send" aria-label="Send"><Icon name="send" /></button>}
          </form>}
        </div>

        <FlowLayer calm={settings.still} bodies={bodies} />
        <WindowBar fullscreen={settings.fullscreen} />
        <Menu items={menu} open={menuOpen} onOpen={setMenuOpen} />

        {alive && <>
        {panels.includes("chat") && <Panel id="chat" title="Chat" start={() => ({ x: window.innerWidth - 460, y: 60, w: 420, h: Math.min(680, window.innerHeight - 200) })} onClose={() => hide("chat")}><Chat turns={turns} thinking={voice === "thinking"} /></Panel>}
        {panels.includes("settings") && <Panel id="settings" title="Settings" accent="var(--b)" start={() => ({ x: window.innerWidth - 680, y: 60, w: 640, h: Math.min(660, window.innerHeight - 200) })} onClose={() => hide("settings")}><SettingsPanel settings={settings} section={section} onSection={setSection} level={levelRow} onForgetAll={forgetAll} /></Panel>}
        {panels.includes("help") && <Panel id="help" title="Help" accent="#8df0b4" start={() => ({ x: window.innerWidth - 560, y: 80, w: 520, h: Math.min(680, window.innerHeight - 200) })} onClose={() => hide("help")}><Help onTry={(text) => { hide("help"); void send(text); }} onModels={() => show("models")} /></Panel>}
        {panels.includes("models") && <Panel id="models" title="3D models" start={() => ({ x: window.innerWidth - 860, y: 70, w: 820, h: Math.min(720, window.innerHeight - 200) })} onClose={() => hide("models")}><Models onPick={(spec) => { showHologram(spec); nokto.say(spec.note || spec.title); }} /></Panel>}
        {panels.includes("history") && <Panel id="history" title="Past reports" accent="#ffd27a" start={() => ({ x: window.innerWidth - 480, y: 80, w: 440, h: 460 })} onClose={() => hide("history")}>
          <div className="memory-list">{history.map((entry) => (
            <div key={entry.id} className="report"><button onClick={() => reopen(entry)}><b>{entry.title}</b><span>{new Date(entry.at).toLocaleDateString([], { day: "numeric", month: "short" })}, {entry.blocks.length} tiles from {entry.sources} sources</span></button>
              <button className="panel-close" aria-label={`Delete ${entry.title}`} onClick={() => setHistory((entries) => { const next = entries.filter((item) => item.id !== entry.id); storeHistory(next); return next; })} /></div>
          ))}{!history.length && <p className="empty">No reports yet. Try “research solid state batteries”.</p>}</div>
        </Panel>}
        {memoryOpen && <Panel id="memory" title="Memory" accent="#b79cff" start={() => ({ x: window.innerWidth - 420, y: 60, w: 380, h: Math.min(640, window.innerHeight - 200) })} onClose={() => setMemoryOpen(false)}><MemoryPanel graph={graph} selected={selected} onSelect={setSelected} /></Panel>}
        </>}
        {pick && <ScreenPicker onPick={pick} />}
      </main>
    </HudContext.Provider>
  );
}
