/** Plain-language routing for spoken or typed commands. Nothing here calls an AI. */

/** What speech recognition writes when someone says the names. Real words count only after a greeting: "hey, knock to" but not "I knock to be polite". */
const HEARD: Array<[RegExp, string]> = [
  [/\b(?:no[ck]{1,2}[td]o[eh]?|no[ck]k?ta|na[ck]to|nakhto|nokhto|noktoe?)\b/gi, "Nokto"],
  [/^((?:hey|hi|hello|ok|okay)[ ,]+)(?:(?:k?nock(?:ed)?|knot|not|nick|neck|dock)[ -]?(?:to|two|toe|tow|o)|noctua|nocturne|nectar|nato|octo|nacho)\b/i, "$1Nokto"],
  [/\b(?:ve[ck]k?tra|we[ck]tra|vektor)\b/gi, "Vektra"],
];
export const named = (text: string) => HEARD.reduce((line, [heard, name]) => line.replace(heard, name), text);

const RESEARCH = /\b(research|investigate|look\s?up|look into|dig into|deep[- ]dive|report on|briefing on|brief me on|find out about|tell me everything about|dashboard (?:of|on|for))\b/i;

const LEADING_NOISE = [
  /^(?:hey|hi|ok|okay)[ ,]+nokto\b[ ,:]*/i,
  /^nokto\b[ ,:]*/i,
  /^(?:um+|uh+|erm+)\b[ ,]*/i,
  /^(?:please[ ,]+)?(?:can|could|would|will) you[ ,]+(?:please[ ,]+)?/i,
  /^(?:please[ ,]+)?(?:i (?:want|need|would like) you to|go and|go ahead and)[ ,]+/i,
  /^(?:do|run|give me|make me|put together|build me|create)[ ,]+(?:me[ ,]+)?(?:an?[ ,]+)?(?:deep[- ]dive|report|brief(?:ing)?|dashboard|investigation|summary)[ ,]+(?:on|about|into|of|for)[ ,]+/i,
  /^(?:research|look up|lookup|investigate|find out about|find out|look into|dig into|tell me everything about|brief me on|report on)\b[ ,]*(?:on |about |into )?/i,
];

export function isResearchIntent(prompt: string) {
  return RESEARCH.test(prompt) && !/\bhologram\b/i.test(prompt);
}

export function topicFromPrompt(prompt: string) {
  let text = prompt.replace(/\b(?:um+|uh+|erm+)\b[ ,]*/gi, "").trim();
  for (let pass = 0; pass < 2; pass += 1) for (const pattern of LEADING_NOISE) text = text.replace(pattern, "").trim();
  text = text.replace(/[ ,]+(?:for me|please|thanks|thank you)\s*[.?!]*$/i, "");
  text = text.replace(/^(?:the|a|an)\s+(?=state of|history of|future of)/i, "");
  text = text.replace(/[?!.,;:\s]+$/, "").trim();
  return (text || prompt.trim()).slice(0, 120);
}

export function isDemoIntent(prompt: string) {
  return /^(?:hey nokto[ ,]+)?(?:(?:run|show|start|play)(?: me)?(?: the| a)? )?(?:demo|sample report|sample dashboard)(?: mode)?[.!?]*$/i.test(prompt.trim());
}

/** "Document what I do": the title of the guide. "Stop documenting": an empty one. Null when it is about something else. */
export function recordWish(prompt: string): string | null {
  const text = prompt.trim().replace(/[.!?]+$/, "");
  if (/^(?:(?:hey|ok|okay|please|nokto)[\s,]+)*(?:stop|finish|end)(?: the)? (?:live )?(?:document(?:ing|ation)|recording|guide|tutorial)$/i.test(text)) return "";
  const live = /\b(?:document|record|write down|note down)\b.*\b(?:what i(?:'m| am)? (?:do|doing)|my (?:screen|steps)|while i\b|as i (?:go|work))/i.test(text) || /\b(?:live (?:documentation|guide|tutorial)|(?:guide|tutorial|documentation) (?:while|as) i)\b/i.test(text);
  if (!live || /^(?:what|how|why|who)\b/i.test(text)) return null;
  const about = text.match(/\b(?:on|of|for|about|called|how to)\s+(?!what i|my (?:screen|steps))(.{3,90})$/i)?.[1].replace(/\b(?:while|as) i\b.*$/i, "").trim();
  return about ? about.replace(/^./, (letter) => letter.toUpperCase()) : "Guide";
}

export type UiCommand = "models" | "forget" | "clear" | "tidy" | "camera-on" | "camera-off" | "screen-on" | "screen-off" | "memory" | "history" | "chat" | "settings" | "help" | "companion";

const TAKE_AWAY = "(?:clear|close|remove|hide|dismiss|delete|wipe|empty|shut|clean|kill|get rid of|take (?:away|down|off)|throw (?:away|out)|put away|i (?:don'?t|do not) need)(?: up| out| away| down| off)?";
const ON_SHOW = "(?:(?:pop ?up |report |research |open |little |floating )?(?:windows?|tiles?|cards?|panels?|boxes|widgets?|results?|reports?|pop ?ups?|blocks?|things?|stuff|items?|tabs?|dashboard|mess))";
/** "Clear these windows", "get rid of all the tiles", "close all of them": in whatever words, but not "close the notepad window". */
const CLEAR = new RegExp(`^${TAKE_AWAY}(?: (?:all|every|each|of|the|these|those|this|your|my|open|other))* (?:${ON_SHOW}|them(?: all)?|(?:all|both) of (?:them|these|those|it)|it all|all (?:these|those|this|that)|everything|these|those)(?: that(?:'s| is| are)? open)?(?: up| away| out)?(?: (?:on|from|in|off) (?:the |my |your |this )?(?:dashboard|screen|wall|display|view|here|front(?: of me)?))?(?: any ?more| now| for me| again| then| here| at once)*$`);

/** Short phrases that drive the dashboard itself, like "clear the screen" or "open the camera". */
export function uiCommand(prompt: string): UiCommand | null {
  const text = prompt.toLowerCase().replace(/[.!?,]/g, " ").replace(/\b(hey|ok|okay)?\s*nokto\b/g, " ").replace(/\b(please|can you|could you|would you|will you|i want you to|i need you to|go ahead and|just|thanks|thank you)\b/g, " ").replace(/\s+/g, " ").trim();
  if (/^clear (?:all )?(?:your |the |my )?memor(?:y|ies)$/.test(text)) return "forget";
  if (/^(?:clear|wipe|reset|close everything)(?: the)?(?: view| screen| wall| display| board)?$/.test(text) || /^clear (?:all|everything)$/.test(text)) return "clear";
  if (CLEAR.test(text)) return "clear";
  if (/^(?:tidy|tidy up|arrange|organi[sz]e|clean up)(?: the)?(?: view| screen| wall| tiles| blocks)?$/.test(text)) return "tidy";
  if (/^(?:turn on|open|show|start)(?: the| my)? camera$/.test(text)) return "camera-on";
  if (/^(?:turn off|close|hide|stop)(?: the| my)? camera$/.test(text)) return "camera-off";
  if (/^(?:share|show|start)(?: my| the)? screen$/.test(text) || /^start screen share$/.test(text)) return "screen-on";
  if (/^(?:stop|end|close)(?: my| the)? screen(?: share| sharing)?$/.test(text)) return "screen-off";
  if (/^(?:forget|clear|delete|wipe|erase) (?:everything|all|(?:all )?(?:of )?(?:your |the |my )?memor(?:y|ies))(?: you (?:know|remember))?$/.test(text)) return "forget";
  if (/^(?:open|show|go to)(?: the)? memory(?: graph| field| map)?$/.test(text)) return "memory";
  if (/^(?:open|show)(?: the)? history$/.test(text)) return "history";
  if (/^(?:open|show)(?: the)? (?:log|chat|conversation)$/.test(text)) return "chat";
  if (/^(?:open|show)(?: the| your)? (?:settings|options|preferences)$/.test(text)) return "settings";
  if (/^(?:open|show|list|see|what are)(?: me)?(?: the| your| all| all the| all your)?(?: list of)?(?: ready ?made| available)? ?(?:3d |three d )?(?:models|holograms)(?: list| library)?(?: (?:you have|do you have|pre ?created|available))?$/.test(text)) return "models";
  if (/^(?:help|open help|show help|what can you do)$/.test(text)) return "help";
  if (/^(?:minimi[sz]e|shrink|go small|companion mode|get small)$/.test(text)) return "companion";
  return null;
}

/** "Show me how to export a PDF in Word": they want to do it themselves, in the real program. Holograms, boards and plain questions are something else. */
export function isGuideWish(prompt: string) {
  const text = prompt.toLowerCase();
  if (/\b(?:hologram|board|draw|sketch)\b/.test(text)) return false;
  const learn = /\b(?:show|teach|guide|walk|coach|help) me\b.*\b(?:how|through|where|to)\b|\bhow (?:do|can|would|should) i\b|\bhow to\b|\blet me (?:practi[cs]e|try)\b|\bpractice\b/;
  const there = /\b(?:on|in) (?:my|the|this) (?:screen|program|app|window|pc|computer)\b|\b(?:in|on|with|using) (?:my |the )?(?:microsoft |google |adobe |ms )?(?:word|excel|powerpoint|outlook|onenote|teams|blender|photoshop|premiere|after effects|illustrator|lightroom|davinci(?: resolve)?|capcut|obs|audacity|gimp|inkscape|krita|figma|canva|unity|unreal|godot|roblox studio|vs ?code|visual studio(?: code)?|cursor|github(?: desktop)?|git|terminal|powershell|notepad(?:\+\+)?|paint|explorer|file explorer|windows(?: 1[01])?|windows settings|task manager|chrome|edge|firefox|discord|steam|spotify|whatsapp|telegram|zoom|youtube(?: studio)?|tiktok|gmail|docs|sheets|slides|drive|notion|trello|autocad|fusion(?: 360)?|sketchup|solidworks|scratch|eclipse|intellij|pycharm|android studio|libreoffice|acrobat)\b/;
  return learn.test(text) && there.test(text);
}

/** Something to do on this PC, as opposed to something to talk about, show or research. */
export function isPcTask(prompt: string) {
  const text = prompt.toLowerCase();
  const noise = "^(?:(?:hey|ok|okay|please|nokto|can you|could you|now|go ahead and|i want you to)[\\s,]+)*";
  // Working with a program or a website: "play ... on youtube", "send a message to", "turn the volume up".
  if (new RegExp(`${noise}(?:play|pause|skip|click|double.?click|press|type|scroll|send|message|email|text|call|join|start|book|order|buy|reply|post|upload|download|log ?in|sign ?in|go to|search|mute|unmute|turn (?:up|down|the)|volume|close|switch to|fill|check (?:my|the)|use my)\\b.*\\b(?:on|in|to|at|using|with|via|from)?\\s*(?:youtube|spotify|google|gmail|meet|zoom|teams|whatsapp|telegram|discord|instagram|facebook|messenger|twitter|tiktok|netflix|shopee|lazada|amazon|maps?|drive|calendar|outlook|word|excel|powerpoint|notepad|chrome|edge|opera|browser|steam|website|web ?site|page|tab|window|app|application|program|button|volume|sound|music|song|playlist|video|email|e-mail|message|meeting|\\S+\\.(?:com|my|org|net|io))\\b`).test(text)) return true;
  // Several agents, by name, and written work that ends up in a file.
  if (/\b(?:use|with|ask|let|have|get|send|as) (?:(?:your|a|the|several|multiple|more|some|two|three|four) )*(?:team|agents)\b|\b(?:split|delegate|divide) (?:this|the|it|up)\b.*\b(?:task|job|work|agents?|team)s?\b/.test(text)) return true;
  if (/\b(?:write|make|create|prepare|build|draft)\b(?: (?:me|us|it|a|an|the|my|some|short|long|full|detailed|\w+ing))* ?(?:[\w-]+ ){0,2}(?:report|essay|study notes|notes|flash ?cards|spreadsheet|budget|timetable|cover letter|letter|web ?page|website)\b/.test(text)) return true;
  const THING = /\b(?:files?|folders?|director(?:y|ies)|documents?|documentation|docs?|word doc|docx|txt|markdown|csv|html|downloads|desktop|recycle bin|\w+\.(?:txt|docx?|md|csv|html?|json|py|js|pdf|png|jpe?g|xlsx?|pptx?|zip))\b/;
  const ACT = /\b(?:create|write|make|save|export|generate|put|store|document|delete|remove|rename|move|copy|open|read|list|find|sort|clean|organi[sz]e|summari[sz]e|sum up|update|edit|replace|what(?:'s| is| are)(?: in)?)\b/;
  if (/^(?:(?:hey|ok|okay|please|nokto|can you|could you|now)[\s,]+)*(?:open|launch|start|run)\s+(?!(?:the |my |your )?(?:demo|camera|screen|memory|history|chat|log|settings|help|options|preferences|hologram|it|this|that|up)\b)\S/.test(text)) return true;
  return THING.test(text) && ACT.test(text) && !/^(?:what|who|why|how|when)\b(?!.*\b(?:in|on) (?:my|the|this)\b)/.test(text);
}

export type VisionRequest = {
  camera: boolean;
  screen: boolean;
  /** "what do you see" with no source named: use whatever is live, or open the camera. */
  generic: boolean;
  /** "what is this" style questions: only treated as vision when a camera or screen feed is already on. */
  weak: boolean;
};

const SEE = /\b(see|looking at|look at|watch|watching|view|check|read|describe|identify|recogni[sz]e|show)\b/i;
const SCREEN = /\b(screen|display|monitor|desktop)\b/i;
const CAMERA_DIRECT = /\b(see me|look at me|watch me|view me|check me out|how do i look|what am i (?:holding|wearing|doing)|what i(?:'m| am) (?:holding|wearing|doing)|in front of you)\b/i;
const CAMERA_PART = /\bmy (?:face|room|hand|hands|desk|outfit|shirt|hair|background|setup)\b/i;
const CAMERA_WORD = /\b(camera|webcam)\b/i;
const GENERIC = /\b(what do you see|what can you see|can you see|do you see|look at (?:this|that|me)|take a look|have a look)\b/i;
const WEAK = /\b(what(?:'s| is) (?:this|that)|what am i (?:holding|wearing|doing)|how do i look)\b/i;

/** Does this request need NOKTO to look at the camera or the shared screen? */
export function visionIntent(prompt: string): VisionRequest | null {
  const text = prompt.trim();
  if (!text || text.length > 200) return null;
  const generic = GENERIC.test(text);
  const weak = WEAK.test(text);
  const screen = SCREEN.test(text) && (SEE.test(text) || /\bwhat(?:'s| is)\b/i.test(text));
  const camera = CAMERA_DIRECT.test(text) || ((CAMERA_PART.test(text) || CAMERA_WORD.test(text)) && SEE.test(text));
  if (!screen && !camera && !generic && !weak) return null;
  return { camera, screen, generic: generic && !screen && !camera, weak: weak && !screen && !camera && !generic };
}
