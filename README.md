<div align="center">

<img src="branding/icon.svg" width="96" alt="Sayvane icon" />

# Sayvane

**Speak where you type.** Private, on-device voice dictation for macOS and Windows.

![macOS 13+](https://img.shields.io/badge/macOS-13%2B-black?logo=apple)
![Windows 10/11 x64 and ARM64](https://img.shields.io/badge/Windows-10%20%7C%2011%20%C2%B7%20x64%20%2B%20ARM64-0078D4?logo=windows)
![License: MIT](https://img.shields.io/badge/license-MIT-E8573A)
![Built with Tauri](https://img.shields.io/badge/built%20with-Tauri%202-24C8DB?logo=tauri)

</div>

---

Put your cursor in any text field, hold a key, and talk. Sayvane transcribes your voice
**on your own computer** and types the result where you were writing. It never presses
Enter for you, and every recording and transcript stays in a local, searchable History.

## Why Sayvane

Typing is the bottleneck for most of what we write: messages, notes, docs, prompts.
Voice is three to four times faster, but most dictation tools send your audio to someone
else's server, need an account, or only work inside their own window.

Sayvane is built on a few simple promises:

- **Your voice stays on your computer unless you choose the cloud.** Recognition runs
  locally and works offline once a model is installed. No account, no subscription, no backend.
- **It works in every app.** Slack, Mail, VS Code, your browser: wherever the cursor is.
- **Nothing is lost.** Every recording is saved before anything else happens, so a crash,
  a closed laptop, or a failed AI request never costs you what you said.
- **AI is optional and yours to choose.** Turn on polishing to clean up filler words and
  punctuation through a provider *you* pick (OpenRouter, any OpenAI-compatible API, or a
  model running on your own machine). It is off by default.

## Features

| | |
| --- | --- |
| 🎙️ **Hold-to-talk & hands-free** | Hold <kbd>fn</kbd> (Mac) or <kbd>Ctrl</kbd>+<kbd>Alt</kbd>+<kbd>Space</kbd> (Windows) to talk; double-tap for hands-free. All shortcuts are configurable. |
| 🫧 **Floating bar** | A small capsule above the Dock/taskbar with a live waveform. It never steals focus from the app you're typing in. |
| 🔒 **Local recognition** | Five model sizes, from 78 MB to 1.6 GB, all verified by SHA-256 before use. |
| ✨ **Optional AI polish** | Removes filler and repetition, fixes grammar and punctuation. Pick a style or write your own instructions. |
| ☁️ **Optional cloud speech** | Faster speech to text with one key from Groq, OpenRouter or OpenAI. |
| 🗂️ **History** | Search, copy, recover, retry, compare the original and polished text, and export TXT, JSON, SRT, VTT or TSV. |
| 📁 **File transcription** | Import WAV, MP3, M4A, FLAC or OGG files and get timed subtitles. |
| 🛡️ **Safe insertion** | Refuses password fields, pauses if you switch apps, pastes at most once, and puts your old clipboard back. |

## Quick start

### Use the app

Download the installer for your computer from
[Releases](https://github.com/Arunkumar-MS/sayvane/releases), then:

1. Open Sayvane and click **Install** on the **Balanced** model (148 MB, one time).
2. Allow the microphone when asked.
3. **Mac:** turn Sayvane on in System Settings › Privacy & Security › Accessibility, so it
   can type into other apps. Set System Settings › Keyboard › "Press 🌐 key to" to
   **Do Nothing**, so <kbd>fn</kbd> is free for dictation.
4. Click into any text field, hold the shortcut, speak, and let go.

### If your computer blocks the app

Sayvane is not signed with Apple or Microsoft yet.

- **Mac:** run `curl -fsSL https://sayvane.vercel.app/install.sh | sh` in Terminal. Or open the
  app once, then go to System Settings › Privacy & Security and press **Open Anyway**.
  After installing a newer build, use **Settings › Privacy › Reset access** if permissions
  show "Not allowed".
- **Windows, "Windows protected your PC":** press **More info**, then **Run anyway**.
- **Windows, "Smart App Control blocked an app":** that PC only runs signed apps, so Sayvane
  cannot be installed on it until it is signed. See [docs/release.md](docs/release.md).

### Run from source

**Prerequisites**

| Tool | Version | Notes |
| --- | --- | --- |
| Node.js | 22+ | with [pnpm](https://pnpm.io) 10 |
| Rust | 1.89+ | install via [rustup](https://rustup.rs) |
| CMake | 3.21+ | builds the speech engine |
| Platform tools | — | macOS: Xcode Command Line Tools · Windows: Visual Studio 2022 Build Tools (C++), WebView2 |

**Build and run**

```bash
git clone https://github.com/Arunkumar-MS/sayvane.git
cd sayvane
pnpm install

# 1. Build the bundled speech engine for your machine (one time, about 2–5 minutes)
scripts/build-worker.sh                 # macOS (Apple Silicon or Intel)
# pwsh scripts/build-worker.ps1         # Windows

# 2. Launch the app with hot reload
MACOSX_DEPLOYMENT_TARGET=13.0 pnpm tauri dev
```

Working on the UI only? `pnpm dev:mock` runs the interface in your browser against a fake
backend, with no Rust or speech engine needed.

**Build an installer**

```bash
pnpm tauri build --bundles app,dmg      # macOS → src-tauri/target/release/bundle/dmg/
pnpm tauri build --bundles nsis         # Windows → src-tauri/target/release/bundle/nsis/
```

## Choosing and changing the speech model

Pick a model any time in **Settings › Dictation › Speech model**. Sayvane keeps one model
loaded between dictations, and your choice applies to the next recording.

| Model | ID | Size | Languages | Translate to English | Suggested memory |
| --- | --- | --- | --- | --- | --- |
| Fastest | `tiny` | 78 MB | 99 languages | ✅ | 2 GB |
| **Balanced** (default) | `base` | 148 MB | 99 languages | ✅ | 4 GB |
| More accurate | `small` | 488 MB | 99 languages | ✅ | 8 GB |
| High accuracy | `large-v3-turbo` | 1.6 GB | 99 languages | — | 16 GB |
| English fast | `tiny.en` | 78 MB | English | — | 2 GB |

**Offline machines:** download the `.bin` file elsewhere, then use **Import model file**.
Sayvane checks it against the published SHA-256 before using it.

**Adding a model:** models are listed in [`models/manifest.json`](models/manifest.json).
Add an entry with the file's `url`, exact `sizeBytes` and `sha256` (from the Hugging Face
file page), then rebuild. Downloads that don't match the manifest are rejected, so never
leave the hash out.

Other recognition options, such as language, translation, vocabulary hints, beam search
and threads, are under **Settings › Dictation › Advanced**.

### TinyASR (experimental)

[TinyASR](https://github.com/dkaraush/tinyasr) is a second, much smaller speech engine you can
try next to Whisper. It is off by default and also runs entirely on your computer.

1. Open **Settings › Dictation › TinyASR** and turn it on.
2. Add the language you speak. A pack is 30 to 40 MB and often covers related languages, such
   as Tamil, Telugu, Kannada and Malayalam together.
3. Dictate something, then press **Compare** to run that recording through both engines.

TinyASR is used for the languages you added. Everything else, translation included, stays
with your speech model, which also takes over if TinyASR can't handle a recording.

## Cloud AI (optional)

Off by default. One key turns on both features. Open **Settings › Cloud AI**, pick a service,
paste its key and press **Connect**. Sayvane checks the key, picks working models and runs a
quick test.

| Service | Speech to text | AI polish | Cost |
| --- | --- | --- | --- |
| [Groq](https://console.groq.com/keys) | Whisper | Yes | Has a free tier |
| [OpenRouter](https://openrouter.ai/keys) | Models that accept audio | Yes | Speech needs credit |
| [OpenAI](https://platform.openai.com/api-keys) | Yes | Yes | Needs credit |

**Cloud speech to text** sends each recording to the service. If it cannot be reached or the
quota runs out, an installed local model takes over.

**AI polish** sends the text of the current transcript. Pick a style (Clean up, Professional,
Casual, Bullet points) or choose **My own** to write your own instructions, and try them on
sample text before saving. If the service fails or times out (15 s), your original text is used.

Under **Advanced** you can add any OpenAI-compatible API, a company gateway, or a local server
such as Ollama or LM Studio (`http://127.0.0.1:11434/v1`).

Keys are stored in the macOS Keychain or Windows Credential Manager, never in files. History,
clipboard contents and app names are never sent.

## How it works

```
 hotkey / floating bar
          │
          ▼
 ┌─────────────────┐   16 kHz WAV   ┌───────────────────┐
 │  Rust core      │ ─────────────▶ │  Speech worker    │   on-device C++,
 │  session state  │ ◀───────────── │  (bundled)        │   CPU · Metal
 │  audio capture  │   transcript   └───────────────────┘
 │  SQLite History │
 │                 │ ── optional ──▶ AI provider of your choice
 │                 │
 │                 │ ──────────────▶ paste into the focused app
 └─────────────────┘                 (Accessibility / UI Automation)
          ▲
          │ typed IPC commands & events
 ┌─────────────────┐
 │ React interface │  Home · History · Settings · floating bar
 └─────────────────┘
```

Every step is saved before the next one starts: the recording, then the original
transcript, then the polished text, and only then the paste. A single coordinator owns the
session, and stale results from a canceled recording are discarded before they can touch
your clipboard or another app.

## Tech stack

| Layer | Technology |
| --- | --- |
| Desktop shell | [Tauri 2](https://tauri.app) |
| Interface | React 19, TypeScript, Vite, plain CSS with design tokens, [Lucide](https://lucide.dev) icons |
| Core | Rust: cpal (CoreAudio/WASAPI), rusqlite, reqwest, symphonia, keyring |
| Speech engine | C++ worker on [whisper.cpp](https://github.com/ggml-org/whisper.cpp) 1.9.5 (Metal on Apple Silicon, CPU elsewhere); optionally [TinyASR](https://github.com/dkaraush/tinyasr) in Rust |
| macOS integration | Accessibility API, CGEvent tap, NSPasteboard, NSPanel |
| Windows integration | UI Automation, SendInput, Win32 clipboard |
| Storage | SQLite (WAL) with versioned migrations, atomic file writes |
| CI | GitHub Actions on native runners for Apple Silicon, Intel Mac, Windows x64, x86 and ARM64 |

## Project layout

```
branding/         Product name, colors and icon: rename the app here
ui/src/           React interface (pages, components, state, typed IPC)
src-tauri/src/    Rust core
  session.rs        dictation state machine
  insertion.rs      safe paste procedure shared by all platforms
  platform/         macOS and Windows adapters
  speech/           speech-worker client and verified model manager
  providers.rs      optional cloud speech and AI polishing
speech-worker/    C++ recognition worker and its JSON protocol
models/           model and language pack lists (URLs, sizes, SHA-256)
third_party/      TinyASR source, built into the app
docs/             development, release and compatibility notes
```

## Testing

```bash
pnpm test                                   # interface unit tests
cd src-tauri && cargo test                  # core: gestures, storage, exports, insertion safety…
SAYVANE_TEST_MODEL=/path/to/ggml-tiny.en.bin cargo test   # adds real speech recognition
```

## Make it your own

The product name, colors and icon live in one place. Edit
[`branding/brand.json`](branding/brand.json) and `branding/icon.svg`, then run:

```bash
node scripts/generate-branding/index.mjs --icons
```

Window titles, tray menus, permission prompts and installers all update. Keep
`applicationId` unchanged once you've shipped, because it identifies your users' data and
saved keys.

## Status

| Platform | Status |
| --- | --- |
| macOS Intel | ✅ Builds, runs, tested on real hardware |
| macOS Apple Silicon | 🟡 Built by CI on every push; needs hands-on testing |
| Windows x64 | 🟡 Built by CI on every push; needs hands-on testing |
| Windows x86 (32-bit) | 🟡 Built by CI; the 1.6 GB model cannot load in a 32-bit process (tiny, base and small work); needs hands-on testing |
| Windows ARM64 | 🟡 Built natively by CI on an ARM64 runner (worker smoke test runs there); needs hands-on testing on a real device |

See [`docs/compatibility.md`](docs/compatibility.md) for the full test matrix. Hands-on
reports from Apple Silicon and Windows users are especially welcome.

## Contributing

Contributions of every size are welcome: bug reports, testing on your hardware,
translations, design polish and code. Start with
[CONTRIBUTING.md](CONTRIBUTING.md), which covers setup, the areas that need help, and how
to send a pull request.

## License

[MIT](LICENSE) © 2026 Sayvane contributors.

Sayvane builds on excellent open-source work, including
[whisper.cpp](https://github.com/ggml-org/whisper.cpp) and OpenAI's open speech model
weights (both MIT). Full credits are in
[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). Sayvane is an independent project, not
affiliated with or endorsed by OpenAI or the ggml project.
