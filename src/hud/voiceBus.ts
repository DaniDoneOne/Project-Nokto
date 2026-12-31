/**
 * Shared, mutable voice signal. The microphone hook and the speech hook write to it every frame and the
 * reactor and the strip waveform read it in their own animation loops, so audio-reactive visuals never
 * cause React re-renders.
 */
export type VoiceMode = "idle" | "listening" | "thinking" | "speaking";

export type VoiceBus = {
  /** 0..1, smoothed loudness of whatever is currently "talking": the user's mic or this one's voice. */
  level: number;
  mode: VoiceMode;
};
export const voiceBus: VoiceBus = { level: 0, mode: "idle" };
/** The second AI, when it is in the room. */
export const rivalBus: VoiceBus = { level: 0, mode: "idle" };
