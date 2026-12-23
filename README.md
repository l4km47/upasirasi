<p align="center"><img src="icons/upasirasi.png" width="96" alt="Upasirasi"></p>

# Upasirasi

Sinhala subtitles for Premiere Pro and DaVinci Resolve Studio.

Transcribe the timeline, fix the text, then put it back as captions or styled caption clips.

![Upasirasi in DaVinci Resolve: review lanes per voice and styled captions placed on a track per voice](docs/screenshot.webp)

- Finds each voice in the clip and transcribes every speech piece on its own
- Review lines in one lane per voice: drag to retime, trim the edges, move a line to another voice, split, join and undo
- Styled captions highlight each word as it is spoken, in a colour per voice
- The style preview plays your own lines over a frame from your video
- Place each voice on its own video track, or pick an existing track per voice
- Find hooks: AI or offline rules mark the strong lines and give each a hook style
- Transcripts are saved per project and timeline, so you can open an earlier one again
- In Resolve, captions can be Text+ titles you edit in the Inspector
- Hopecore video: build a vertical edit with a card frame, coloured captions, black beats and B-roll
- MCP server: let AI apps control Resolve and the panel

## Install

Windows (PowerShell):

```powershell
irm https://raw.githubusercontent.com/l4km47/upasirasi/main/install.ps1 | iex
```

macOS (Terminal):

```sh
curl -fsSL https://raw.githubusercontent.com/l4km47/upasirasi/main/install.sh | bash
```

The Windows command downloads the latest installer from [Releases](https://github.com/l4km47/upasirasi/releases), checks its SHA-256 and runs it. The macOS command downloads the source of the latest release, builds the installer on your Mac and runs it.

Or build it yourself on a Mac:

```sh
git clone https://github.com/l4km47/upasirasi.git
cd upasirasi
bash installer/build-mac.sh
bash dist/Upasirasi-Installer-*.command
```

Then restart the app and open:

- Premiere Pro: Window > Extensions > Upasirasi
- DaVinci Resolve: Workspace > Workflow Integrations > Upasirasi

The first time it opens, the setup guide walks you through the API keys, the offline model and the GPU speed-up, with download sizes and times. Open it again from the ... menu > Setup guide.

To uninstall: Settings > Apps on Windows. On macOS:

```sh
curl -fsSL https://raw.githubusercontent.com/l4km47/upasirasi/main/install.sh | bash -s -- --uninstall
```

## Requirements

- Windows 10/11 or macOS 11+
- Premiere Pro 2019 or newer, or DaVinci Resolve Studio 18 or newer (the free Resolve can't run plugins)
- A Gemini or ElevenLabs API key, or the offline model (download it from the setup guide)
- Optional: an NVIDIA graphics card with driver 528 or newer, for faster offline transcription on Windows

## Hopecore video

Open it from the ... menu > Hopecore video, after you have a transcript.

- Auto-direct picks the word colours, big words, black beats and B-roll lines, with AI or offline rules. Click any word to change it.
- Video length, Resolve only: keep the full timeline, or let AI plan a short cut. The cut is built as a new timeline, so the original stays as it is.
- When voices talk over each other, each caption gets its own track and they are stacked inside the card. Black beats and arched lines are shown as normal captions while another voice is talking.
- B-roll clips come from a folder you choose and are placed without sound.
- The card frame, watermark, fonts and text size can be changed.
- Editable text layers (Text+), Resolve only: each caption is one title clip you can edit in the Inspector. When it is off, captions are placed as images. The card frame is always an image.

AI planning and AI Auto-direct need a Gemini API key.

## MCP server (Resolve)

Lets AI apps on your computer control DaVinci Resolve and the panel. Open the ... menu > MCP server and press Start. It is off until you start it.

- HTTP: `http://127.0.0.1:47832/mcp`
- Stdio: `mcp/stdio-bridge.js`, needs Node.js

Copy the settings for your app from the same page. The panel has to stay open while you use it.

There is no password. While it runs, any program on your computer can use it, including to delete clips and projects. Other computers can't reach it.

## Transcription engines

- Gemini: online, most accurate for Sinhala, also translates. Needs a free API key.
- ElevenLabs: online, word-level timing. Needs an API key.
- Offline: runs on your computer, free, no internet. Pick a Sinhala model or an "any language" model (about 100 languages). On Windows with an NVIDIA card you can add the GPU speed-up; if the GPU fails, it falls back to the processor.

API keys are stored encrypted with Windows DPAPI or the macOS Keychain, so only your user account can read them. They are sent only to Google or ElevenLabs.

## Build

```powershell
installer\build.bat
```

```sh
bash installer/build-mac.sh
```

Output goes to `dist/`. Set the version with `installer\set-version.ps1 X.Y.Z`.

## Release

```powershell
.\installer\set-version.ps1 X.Y.Z
git commit -am "X.Y.Z"
git tag vX.Y.Z
git push origin main vX.Y.Z
```

GitHub Actions builds and tests the Windows installer and publishes the release. There is no Mac build in CI: Mac users build from source as shown above.

## Offline model

The panel downloads the offline transcription files from the `local-ai` release. To make or refresh that release, run Actions > Offline model files > Run workflow. It builds every file from public sources:

- Windows: the official whisper.cpp v1.9.1 build
- GPU speed-up: the official whisper.cpp v1.9.1 CUDA 12.4 build with NVIDIA's runtime libraries, gzipped
- Sinhala model: [SinhaSpeech/whisper-small-sinhala-run12-best](https://huggingface.co/SinhaSpeech/whisper-small-sinhala-run12-best) converted to ggml (f16 and q8_0)
- Any language models: OpenAI Whisper small and large-v3-turbo from [ggerganov/whisper.cpp](https://huggingface.co/ggerganov/whisper.cpp)
- Voice detection: Silero VAD from [ggml-org/whisper-vad](https://huggingface.co/ggml-org/whisper-vad)
- Speaker detection: [sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx) v2.0.4 speaker diarization (pyannote segmentation and 3D-Speaker embedding models)

## Credits

- Unicode to FM Abhaya mapping: UCSC Language Technology Research Laboratory
- Offline transcription: [whisper.cpp](https://github.com/ggml-org/whisper.cpp), the SinhaSpeech model and OpenAI Whisper
- Speaker detection: sherpa-onnx, see `local-ai/THIRD-PARTY-LICENSES.txt`
- GPU speed-up: NVIDIA CUDA runtime, see `local-ai/THIRD-PARTY-LICENSES.txt`
- Fonts: SIL Open Font License, see `fonts/OFL.txt`
- `js/lib/CSInterface.js`: Adobe

## License

GPL-3.0. Copyright (C) 2026 l4km47. See [LICENSE](LICENSE).
