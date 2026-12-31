import { createRoot } from "react-dom/client";
import "@fontsource-variable/saira/standard.css";
import "@fontsource-variable/caveat";
import "./styles.css";
import { get } from "./api";
import type { Settings } from "./api";
import Companion from "./Companion";
import Dashboard from "./Dashboard";
import { applyTheme, themeById } from "./themes";
import { isLight, light } from "./pace";

// Before 3.0 these were stored under the app's earlier name.
for (const key of Object.keys(localStorage).filter((name) => name.startsWith("cisco."))) { const now = key.replace("cisco.", "nokto."); if (localStorage.getItem(now) === null) localStorage.setItem(now, localStorage.getItem(key)!); localStorage.removeItem(key); }

const companion = new URLSearchParams(window.location.search).has("companion");
document.documentElement.dataset.window = companion ? "companion" : "dashboard";
const settings = await get<Settings>("settings");
applyTheme(themeById(settings.theme), settings.still);
light.set(isLight(settings));
createRoot(document.getElementById("root")!).render(companion ? <Companion initial={settings} /> : <Dashboard initial={settings} />);
