<img src="build/icon.png" width="120" alt="">

# NOKTO

An AI assistant for Windows with a living 3D body. It talks, researches, works on your PC and remembers what you discussed.

> **Disclaimer:** AI was used as an assisting tool in making this project.

## Features

- **Talk or type:** by microphone, or with text, pictures and files
- **Research:** answers with sources, charts and photos
- **Holograms:** 3D models of almost anything, which you can turn, open and take apart
- **Learn it in the real program:** NOKTO points at the buttons and you click. Each time he helps less, until you can do it alone. Then you can hand it over to him
- **Board:** lessons that are drawn and explained step by step, with physics and 3D shapes to play with, and a map of what you have learned
- **Work on your PC:** creates files, opens programs, and uses websites for you
- **Memory:** a 3D field of what you asked before
- **Vektra:** a second AI that argues with NOKTO, and hides a mistake in math for you to find
- **Guard:** warns you before mistakes, such as a command that deletes too much. Off until you turn it on
- **Companion:** a small NOKTO that stays above your other programs

## Install

1. Download `NOKTO-Setup-x.y.z.exe` from [Releases](https://github.com/DaniDoneOne/Project-Nokto/releases) and run it. The installer is not signed, so Windows may warn you: choose **More info**, then **Run anyway**.
2. Paste a free Gemini API key from [Google AI Studio](https://aistudio.google.com/apikey) into **Settings** and press **Save**.

On an old or small PC, NOKTO changes to a lighter look by itself. You can also choose it in **Settings, Look**.

Optional: **Settings, AI** adds an AI that runs on your PC, and other services such as Groq, OpenRouter, ChatGPT and Claude.

## Controls

| Key | What it does |
| --- | --- |
| `Ctrl+Shift+Space` | Talk, from any program |
| `/` | Type a message |
| `Esc` | Menu, or stop NOKTO while it uses your PC |
| `Ctrl+K` | Search the memories |
| `F11` | Full screen |

## Privacy and safety

- Memories, chats and settings stay on your PC, in `%APPDATA%\NOKTO`. API keys are encrypted.
- Questions, voice recordings, attached files, and camera or screen pictures go to the AI service that answers. Free services may keep them and train on them. Searches go to public websites.
- While NOKTO uses your PC or watches your screen, it sends pictures of the screen. Close anything private first.
- The guard looks only at the programs that you choose. Commands are checked on your PC, and for other programs a picture of that window goes to the AI.
- NOKTO asks before it deletes, replaces, sends or buys something. It can make mistakes, so keep an eye on it.

## Build it yourself

Needs Windows and Node.js 24.

```powershell
npm ci
npm start        # run
npm test         # test
npm run dist     # make the installer
```

## Credits and license

The code is under the [MIT License](LICENSE). The installer also contains espeak-ng, so the GPL 3 applies to the installer as a whole.

The voice is [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M) (Apache 2.0). 3D models come from [NASA](https://github.com/nasa/NASA-3D-Resources), [Khronos](https://github.com/KhronosGroup/glTF-Sample-Assets), [Objaverse](https://objaverse.allenai.org) and Sketchfab. NOKTO shows the author and license of each one.
