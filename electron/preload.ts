import { contextBridge, ipcRenderer } from "electron";

/** The only thing the window gets from the desktop side: short commands such as { type: "talk" }. */
contextBridge.exposeInMainWorld("desktop", {
  onCommand: (listener: (command: { type: string; text?: string }) => void) => {
    const forward = (_event: unknown, command: { type: string; text?: string }) => listener(command);
    ipcRenderer.on("command", forward);
    return () => { ipcRenderer.removeListener("command", forward); };
  },
});
