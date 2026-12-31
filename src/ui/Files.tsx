import { useEffect, useRef, useState } from "react";
import type { ClipboardEvent, DragEvent } from "react";
import Icon from "./Icon";

/** Something in the message line, as the desktop core takes it (electron/attach.ts). */
export type Attachment = { name: string; mime: string; data: string };
type Held = Attachment & { id: number; /** A small picture of it. */ view?: string };
const MOST = 6, MAX = 15_000_000, SIDE = 1800;
const ACCEPT = "image/*,.pdf,.docx,.pptx,.xlsx,.txt,.md,.csv,.json,.html,.xml,.log,.py,.js,.ts,.java,.c,.cpp,.cs,.sql,.yaml,.yml";

const base64 = (blob: Blob) => new Promise<string>((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result).split(",")[1] ?? ""); reader.onerror = () => reject(new Error("The file could not be read.")); reader.readAsDataURL(blob); });
/** A picture in a size that is still easy to read, and in a format that every AI takes. */
async function pictured(file: File): Promise<Omit<Held, "id">> {
  const picture = await createImageBitmap(file), scale = Math.min(1, SIDE / Math.max(picture.width, picture.height)), canvas = document.createElement("canvas"), pen = canvas.getContext("2d")!;
  canvas.width = Math.max(1, Math.round(picture.width * scale)); canvas.height = Math.max(1, Math.round(picture.height * scale));
  // A see-through drawing would turn black.
  pen.fillStyle = "#fff"; pen.fillRect(0, 0, canvas.width, canvas.height);
  pen.drawImage(picture, 0, 0, canvas.width, canvas.height);
  picture.close();
  const view = canvas.toDataURL("image/jpeg", 0.88);
  return { name: file.name || "picture.jpg", mime: "image/jpeg", data: view.split(",")[1], view };
}

/** Pictures and files for the next message: pasted, dropped, or chosen. */
export function useFiles(onProblem: (text: string) => void) {
  const [held, setHeld] = useState<Held[]>([]);
  const count = useRef(0);
  const add = async (files: Iterable<File>) => {
    for (const file of files) {
      try {
        if (file.size > MAX) throw new Error(`“${file.name}” is larger than 15 MB.`);
        const next = file.type.startsWith("image/") ? await pictured(file) : { name: file.name, mime: file.type || "application/octet-stream", data: await base64(file) };
        if (!next.data) throw new Error(`“${file.name}” is empty.`);
        setHeld((list) => (list.length < MOST ? [...list, { ...next, id: count.current += 1 }] : list));
      } catch (error) { onProblem(error instanceof DOMException ? `“${file.name}” is not a picture that I can read.` : (error as Error).message); }
    }
  };
  return {
    held, add,
    remove: (id: number) => setHeld((list) => list.filter((item) => item.id !== id)),
    /** Hands them over and leaves the line empty. */
    take: (): Attachment[] => { setHeld([]); return held.map(({ name, mime, data }) => ({ name, mime, data })); },
    onPaste: (event: ClipboardEvent) => {
      const files = [...event.clipboardData.files];
      // Text copied from Word brings a picture of itself along. The text is what was meant.
      if (!files.length || event.clipboardData.getData("text/plain").trim()) return;
      event.preventDefault();
      void add(files);
    },
    onDrop: (event: DragEvent) => { event.preventDefault(); void add([...event.dataTransfer.files]); },
    onDragOver: (event: DragEvent) => event.preventDefault(),
  };
}
export type Files = ReturnType<typeof useFiles>;

/** What is attached, with a cross to take it off again. */
export function Chips({ files }: { files: Files }) {
  if (!files.held.length) return null;
  return <div className="chips">{files.held.map(({ id, name, view }) => (
    <span key={id} title={name}>{view ? <img src={view} alt="" /> : <i>{name.split(".").pop()!.slice(0, 4)}</i>}{!view && <b>{name}</b>}<button type="button" onClick={() => files.remove(id)} aria-label={`Remove ${name}`}><Icon name="clear" size={12} /></button></span>
  ))}</div>;
}

export function AttachButton({ files, size = 20 }: { files: Files; size?: number }) {
  const input = useRef<HTMLInputElement>(null);
  return <>
    <input ref={input} type="file" multiple hidden accept={ACCEPT} onChange={(event) => { void files.add([...event.target.files ?? []]); event.target.value = ""; }} />
    <button type="button" className="mic add" onClick={() => input.current?.click()} aria-label="Add a picture or file" title="Add a picture or file"><Icon name="attach" size={size} /></button>
  </>;
}

/** A file that lands beside the line would otherwise replace the whole program. */
export function useDropAnywhere(files: Files) {
  const latest = useRef(files);
  latest.current = files;
  useEffect(() => {
    const over = (event: globalThis.DragEvent) => { if (event.dataTransfer?.types.includes("Files")) event.preventDefault(); };
    const drop = (event: globalThis.DragEvent) => { if (event.defaultPrevented || !event.dataTransfer?.files.length) return; event.preventDefault(); void latest.current.add([...event.dataTransfer.files]); };
    window.addEventListener("dragover", over); window.addEventListener("drop", drop);
    return () => { window.removeEventListener("dragover", over); window.removeEventListener("drop", drop); };
  }, []);
}
