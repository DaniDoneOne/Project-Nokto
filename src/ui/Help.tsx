import { LIBRARY } from "../library";

type Line = [say: string, what: string];
/** Everything that NOKTO understands. */
export const COMMANDS: Array<[title: string, lines: Line[], about?: string]> = [
  ["Ask and research", [
    ["What is a black hole?", "a short spoken answer, saved to memory"],
    ["Research solid state batteries", "a wall of tiles with text, charts, figures and photos. Also: look up, investigate, brief me on"],
    ["Run the demo", "shows the wall without using the internet"],
    ["Tidy up", "arranges the tiles"],
    ["Clear these windows", "removes the tiles, in whatever words you say it, and stops the camera and screen share"],
    ["Open history", "your past reports"],
  ]],
  ["Work on this PC", [
    ["Create a Word document about the water cycle", "writes a .docx into Documents, or into the folder you name"],
    ["Save this as a text file on my desktop", "“this” is what you just talked about. Also .md, .csv, .html"],
    ["Make a folder called Trips in Documents", "new folders, also inside others"],
    ["What is in my Downloads folder?", "lists files. “Find my assignment” searches for one"],
    ["Read notes.txt in Documents and sum it up", "reads text files and Word documents"],
    ["Rename the newest file in Downloads", "also: move, or delete to the Recycle Bin. NOKTO asks first"],
    ["Open Spotify", "any installed program, a file, a folder, or a website"],
    ["Start a Google Meet", "opens it in your own browser, where you are signed in"],
    ["Play lofi music on YouTube", "NOKTO works in his own browser window: he opens pages, searches, clicks and types"],
    ["Find the cheapest flight to Tokyo in March on a website", "longer jobs go on step by step until they are done"],
    ["Open Notepad and write a shopping list", "uses your mouse and keyboard in any program. He asks once before the first time"],
    ["Turn the volume down", "also: pause the music, minimize a window, press a shortcut"],
  ], "NOKTO works in your own folders and on other drives. He asks before he replaces, moves, deletes or runs anything, and before he sends, posts, buys or books. Press Esc or Stop to stop him. He never types passwords: sign in yourself, once, in his browser window."],
  ["Plan, teach and document", [
    ["Prepare my presentation about black holes", "for a short request NOKTO asks what matters, or shows a plan. After your yes he does every step and checks it"],
    ["Teach me photosynthesis on a whiteboard", "he draws while he explains. Draw, write or highlight on the board yourself and ask “is this right?”"],
    ["Teach me how to solve quadratic equations", "math, programming, science: with formulas, exact graphs and code, based on textbooks and papers that he names"],
    ["Solve this on the board", "with a photo of the homework in your message. He tests his results with the PC and corrects himself"],
    ["Show me a pendulum on the board", "something that moves, computed exactly. Drag it, or change its sliders. Under Shapes you find more, also in 3D"],
    ["Show me my learning map", "everything you were taught on the board, how it hangs together, and what is still missing"],
    ["Wipe the board", "takes everything off it. Ctrl Z brings it back"],
    ["Document what I do on my screen", "he watches while you work and writes a guide with pictures, as a Word document in Documents"],
    ["Stop documenting", "finishes the guide"],
  ]],
  ["Learn it, then hand it over", [
    ["Show me how to export a PDF in Word", "he points at the real buttons, you click. Next time he only gives hints, then he only watches, and then it is yours"],
    ["Show me my skills", "everything you can do without him, and what to try again. For what is yours he can take over: then one sentence is enough"],
    ["Duel", "Vektra hides one mistake in something correct. Find it and say why. Equations, derivatives, integrals, graphs and more"],
    ["Duel me on fractions", "begins with a topic"],
  ], "He never clicks while he guides you. The guard in Settings warns you before mistakes such as a command that deletes too much. It is off until you turn it on."],
  ["A team of agents", [
    ["Compare three laptops for students and write a report", "NOKTO splits a large job, shows you who does what, and several agents work at the same time"],
    ["Use your team to plan a trip to Kyoto", "asks for the team by name"],
    ["Write study notes about photosynthesis with practice questions", "loads the skill for this kind of work first. See Settings, Skills"],
  ], "There are researchers, writers, file workers, a checker, and one operator for mouse and browser. Small jobs NOKTO does alone, because a team costs more. When a free AI is used up, the next one goes on. Add more of them in Settings, AI."],
  ["Let NOKTO see", [
    ["Can you see me?", "sends one camera picture with your question"],
    ["What is on my screen?", "lets you pick a screen or window first"],
    ["Turn on the camera", "“turn off the camera” closes it again"],
    ["Share my screen", "“stop sharing” ends it"],
  ]],
  ["Holograms", [
    ["Show me your 3D models", "the list of ready-made models"],
    ["Show me a hologram of the Earth", "or anything else you can name. Drag to turn it, scroll to zoom"],
    ["Split it in half to show the core", "cuts it open and builds what is inside"],
    ["Show me a hologram of the Earth and its core", "finds a real model and opens it"],
    ["Show me a hologram of yourself", "NOKTO from the inside, part by part, down to the core. Works with Vektra too"],
    ["Make it blue", "changes the hologram on show: colors, parts, shape"],
    ["Take it apart", "spreads its parts. Click one and NOKTO explains it. “Put it back together” ends it"],
    ["Another one", "a different model of the same thing"],
    ["Show it as a solid object", "“as light” gives a see-through grid, “as cubes” the stacked cubes"],
    ["Close the hologram", "the cubes flow back into NOKTO"],
  ]],
  ["Two minds", [
    ["Bring Vektra here", "a second AI joins. One of them answers you, the other agrees or objects"],
    ["Talk to each other about free will", "a longer debate between the two"],
    ["Vektra, what do you think?", "asks one of them by name"],
    ["Vektra, leave", "sends him away"],
  ]],
  ["Move around", [
    ["Open memory", "the 3D field of everything you asked. Click a memory to fly to it"],
    ["Forget everything", "opens the memory field, where one more click lets NOKTO swallow all of it"],
    ["Open chat", "everything you and NOKTO have said"],
    ["Open settings", "themes, bodies, colors, backgrounds, voices, AIs, skills, updates"],
    ["Help", "this list"],
    ["Minimize", "shrinks NOKTO to the corner of your desktop"],
    ["Kaizen", "how many memories and links NOKTO holds"],
  ]],
];
const KEYS: Line[] = [
  ["Esc", "close what is on top, or open the menu"],
  ["/", "type to NOKTO"],
  ["Shift Enter", "a new line in your message"],
  ["Ctrl V", "paste a picture or file into your message. You can also drop it there, or press +"],
  ["F11", "full screen on or off"],
  ["Ctrl K", "search memory"],
  ["Hold the pen still", "at the end of a line on the board: it becomes a clean line, arrow, box, circle or triangle"],
  ["Right button", "drag to move the board. Turn the wheel to zoom"],
  ["Ctrl Shift Space", "talk to NOKTO from any program"],
];

export default function Help({ onTry, onModels }: { onTry: (text: string) => void; onModels: () => void }) {
  return (
    <div className="help">
      <section><h3>Ready-made 3D models</h3><p>{LIBRARY.length} detailed models, and a search for thousands more. Choose what NOKTO projects.</p><div className="actions"><button className="solid" onClick={onModels}>Show the list of 3D models</button></div></section>
      <p>Say or type these in your own words. Click one to try it.</p>
      {COMMANDS.map(([title, lines, about]) => (
        <section key={title}><h3>{title}</h3>{about && <p>{about}</p>}
          {lines.map(([say, what]) => <button key={say} className="help-line" onClick={() => onTry(say)}><b>{say}</b><span>{what}</span></button>)}
        </section>
      ))}
      <section><h3>Keys</h3>{KEYS.map(([key, what]) => <div key={key} className="help-line"><kbd>{key}</kbd><span>{what}</span></div>)}</section>
      <section><h3>Companion</h3><p>Minimize this window and NOKTO moves to the corner of your screen, above your other programs. Click it for its buttons, or drag it anywhere.</p></section>
    </div>
  );
}
