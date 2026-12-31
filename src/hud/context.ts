import { createContext } from "react";

export const HudContext = createContext<{ streams: Record<string, MediaStream | null> }>({ streams: {} });
