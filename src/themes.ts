import type { Settings } from "./api";
import type { Who } from "./hud/duo";

/** What a mind is made of. */
export type CoreKind = "neural" | "shards" | "liquid" | "contour" | "atom" | "vortex" | "tesseract" | "iris" | "star" | "eye" | "slit";
/** What is behind everything. */
export type Backdrop = "wall" | "dust" | "stars" | "nebula" | "aurora" | "grid" | "rain" | "empty";
/** The colors and the body of one mind. */
export type Body = { core: CoreKind; /** Main light, second light, hot centre. */ a: string; b: string; hot: string };
/** Every look: page colours, how panels are built, and what goes with it when nothing else is chosen. */
export type Theme = Body & {
  id: string; name: string; about: string; backdrop: Backdrop;
  back: string; ink: string;
  radius: string; corner: "round" | "bevel" | "squircle" | "notch";
  /** How panels are drawn: plates of armor, glass with a thin edge, corner brackets, scan lines, solid blocks, or one heavy side. */
  frame: "armor" | "glass" | "brackets" | "scan" | "block" | "rail";
  width: number;
};

export const THEMES: Theme[] = [
  { id: "arc", name: "Nokto", about: "The armored eye, cold blue light on steel", core: "eye", backdrop: "wall", frame: "armor", a: "#5ab2ff", b: "#ffb45c", hot: "#eaf6ff", back: "#03060c", ink: "#e9f2fb", radius: "14px", corner: "bevel", width: 106 },
  { id: "sentinel", name: "Vektra", about: "A crystal with a slit eye, lit red from inside", core: "slit", backdrop: "wall", frame: "armor", a: "#ff4a38", b: "#ffc9a3", hot: "#fff0e4", back: "#090304", ink: "#ffeae4", radius: "12px", corner: "bevel", width: 100 },
  { id: "nova", name: "Nova", about: "Violet liquid glass, soft panels", core: "liquid", backdrop: "nebula", frame: "glass", a: "#a78bff", b: "#ff79c8", hot: "#fff1ff", back: "#07040f", ink: "#f3edff", radius: "26px", corner: "squircle", width: 108 },
  { id: "ghost", name: "Ghost", about: "White contour lines, nothing extra", core: "contour", backdrop: "empty", frame: "glass", a: "#f1f5f8", b: "#8fa3b0", hot: "#ffffff", back: "#050607", ink: "#f4f6f7", radius: "2px", corner: "round", width: 100 },
  { id: "rose", name: "Rose", about: "The original pink, now in 3D", core: "neural", backdrop: "dust", frame: "glass", a: "#ff5f93", b: "#8fd6ff", hot: "#fff0f5", back: "#0a0308", ink: "#ffeaf1", radius: "20px", corner: "round", width: 100 },
  { id: "aurum", name: "Aurum", about: "Gold tesseract, corner brackets", core: "tesseract", backdrop: "grid", frame: "brackets", a: "#ffcf5c", b: "#ff7d5c", hot: "#fff7df", back: "#0a0703", ink: "#fff4dc", radius: "0px", corner: "round", width: 92 },
  { id: "verdant", name: "Verdant", about: "Green atom, scan lines, falling code", core: "atom", backdrop: "rain", frame: "scan", a: "#5dff9b", b: "#d8ff5c", hot: "#eafff2", back: "#020a05", ink: "#e3ffec", radius: "4px", corner: "round", width: 84 },
  { id: "abyss", name: "Abyss", about: "Deep sea liquid, solid soft blocks", core: "liquid", backdrop: "aurora", frame: "block", a: "#35e0d0", b: "#ff7f6e", hot: "#e6fffb", back: "#010b10", ink: "#dffaf7", radius: "30px", corner: "round", width: 112 },
  { id: "eclipse", name: "Eclipse", about: "Black hole, stars, one heavy edge", core: "vortex", backdrop: "stars", frame: "rail", a: "#ff9a3c", b: "#6fb4ff", hot: "#fff0de", back: "#060403", ink: "#ffeedd", radius: "6px", corner: "round", width: 104 },
  { id: "ion", name: "Ion", about: "Electric iris, magenta sparks", core: "iris", backdrop: "nebula", frame: "brackets", a: "#6d8bff", b: "#ff4fd8", hot: "#eef1ff", back: "#03040f", ink: "#e8ebff", radius: "0px", corner: "round", width: 96 },
];
export const BODIES: Array<{ id: CoreKind; name: string }> = [
  { id: "eye", name: "Eye" }, { id: "slit", name: "Slit" }, { id: "neural", name: "Neural" }, { id: "liquid", name: "Liquid" }, { id: "shards", name: "Plates" }, { id: "contour", name: "Contour" }, { id: "atom", name: "Atom" },
  { id: "vortex", name: "Black hole" }, { id: "tesseract", name: "Tesseract" }, { id: "iris", name: "Iris" }, { id: "star", name: "Star" },
];
export const BACKDROPS: Array<{ id: Backdrop; name: string }> = [
  { id: "wall", name: "Cube wall" }, { id: "dust", name: "Dust" }, { id: "stars", name: "Star flight" }, { id: "nebula", name: "Nebula" }, { id: "aurora", name: "Aurora" }, { id: "grid", name: "Grid" }, { id: "rain", name: "Code rain" }, { id: "empty", name: "Empty" },
];

export const themeById = (id: string) => THEMES.find((theme) => theme.id === id) ?? THEMES[0];

/** How a mind looks: what was chosen for it, and otherwise what goes with the theme. */
export function bodyOf(settings: Pick<Settings, "theme" | "body" | "colors" | "rivalBody" | "rivalColors">, who: Who): Body {
  const theme = themeById(settings.theme);
  const own = { core: BODIES.find(({ id }) => id === settings.body)?.id ?? theme.core, from: themeById(settings.colors || settings.theme) };
  if (who === "nokto") return { core: own.core, a: own.from.a, b: own.from.b, hot: own.from.hot };
  // Two of the same would be hard to tell apart.
  const from = themeById(settings.rivalColors || (own.from.id === "sentinel" ? "nova" : "sentinel"));
  return { core: BODIES.find(({ id }) => id === settings.rivalBody)?.id ?? (own.core === "slit" ? "eye" : "slit"), a: from.a, b: from.b, hot: from.hot };
}
export const backdropOf = (settings: Pick<Settings, "theme" | "backdrop">): Backdrop => BACKDROPS.find(({ id }) => id === settings.backdrop)?.id ?? themeById(settings.theme).backdrop;

export function applyTheme(theme: Theme, calm: boolean) {
  const root = document.documentElement;
  const values = { "--a": theme.a, "--b": theme.b, "--hot": theme.hot, "--back": theme.back, "--ink": theme.ink, "--radius": theme.radius, "--corner": theme.corner, "--stretch": `${theme.width}%` };
  for (const [name, value] of Object.entries(values)) root.style.setProperty(name, value);
  root.dataset.theme = theme.id;
  root.dataset.frame = theme.frame;
  root.toggleAttribute("data-calm", calm);
}
