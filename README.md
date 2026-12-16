<p align="center"><img src="icons/upasirasi.png" width="96" alt="Upasirasi"></p>

# Upasirasi

Sinhala subtitles for Premiere Pro and DaVinci Resolve Studio.

Transcribe the timeline, fix the text, then put it back as captions or styled caption clips.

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

To uninstall: Settings > Apps on Windows. On macOS:

```sh
curl -fsSL https://raw.githubusercontent.com/l4km47/upasirasi/main/install.sh | bash -s -- --uninstall
```

## Requirements

- Windows 10/11 or macOS 11+
- Premiere Pro 2019 or newer, or DaVinci Resolve Studio 18 or newer (the free Resolve can't run plugins)
- A Gemini or ElevenLabs API key, or the offline model (download it in Settings)

## Build

```powershell
installer\build.bat
```

```sh
bash installer/build-mac.sh
```

Output goes to `dist/`. Set the version with `installer\set-version.ps1 0.0.2`.

## Release

```powershell
.\installer\set-version.ps1 0.0.2
git commit -am "0.0.2"
git tag v0.0.2
git push origin main v0.0.2
```

GitHub Actions builds and tests the Windows installer and publishes the release. There is no Mac build in CI: Mac users build from source as shown above.

## Offline model

The panel downloads the offline transcription files from the `local-ai` release. To make or refresh that release, run Actions > Offline model files > Run workflow. It builds every file from public sources:

- Windows: the official whisper.cpp v1.9.1 build
- Model: [SinhaSpeech/whisper-small-sinhala-run12-best](https://huggingface.co/SinhaSpeech/whisper-small-sinhala-run12-best) converted to ggml (f16 and q8_0)
- Voice detection: Silero VAD from [ggml-org/whisper-vad](https://huggingface.co/ggml-org/whisper-vad)

## Credits

- Unicode to FM Abhaya mapping: UCSC Language Technology Research Laboratory
- Offline transcription: [whisper.cpp](https://github.com/ggml-org/whisper.cpp) and the SinhaSpeech model
- Fonts: SIL Open Font License, see `fonts/OFL.txt`
- `js/lib/CSInterface.js`: Adobe

## License

GPL-3.0. Copyright (C) 2026 l4km47. See [LICENSE](LICENSE).
