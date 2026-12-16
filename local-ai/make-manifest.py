import hashlib
import json
import os
import sys

src, repo, tag, version = sys.argv[1], sys.argv[2], sys.argv[3], sys.argv[4]
base = "https://github.com/%s/releases/download/%s/" % (repo, tag)
mirrors = {
    "29940d98d42b91fbd05ce489f3ecf7c72f0a42f027e4875919a28fb4c04ea2cf": [
        "https://huggingface.co/ggml-org/whisper-vad/resolve/main/ggml-silero-v5.1.2.bin"
    ],
    "31cd2b148cbc883e842a42754952a20068b2df70c9230721bfdf197add5fbda8": [
        "https://huggingface.co/ceylonailabs/whisper-small-sinhala-ggml/resolve/main/ggml-small-sinhala-q8_0.bin"
    ],
}


def entry(folder, name, exe=False):
    path = os.path.join(src, folder, name)
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return {
        "name": name,
        "size": os.path.getsize(path),
        "sha256": h.hexdigest(),
        "exec": exe,
        "urls": [base + name] + mirrors.get(h.hexdigest(), []),
    }


def folder(name, exe=False):
    path = os.path.join(src, name)
    if not os.path.isdir(path):
        return []
    return [entry(name, n, exe) for n in sorted(os.listdir(path))]


manifest = {
    "version": version,
    "model": "SinhaSpeech/whisper-small-sinhala-run12-best",
    "engine": "whisper.cpp " + os.environ.get("WHISPER_TAG", ""),
    "files": {
        "common": folder("common"),
        "mac": folder("mac", True),
        "win": folder("win"),
    },
    "models": [
        {
            "id": "standard",
            "label": "Standard",
            "note": "Recommended. Same accuracy in tests, smaller and lighter.",
            "file": entry("models", "ggml-si-small-q8_0.bin"),
        },
        {
            "id": "hq",
            "label": "High quality",
            "note": "Full-precision version of the same model. Larger download, uses more memory.",
            "file": entry("models", "ggml-si-small-f16.bin"),
        },
    ],
}

with open(os.path.join(src, "manifest.json"), "w", encoding="utf-8", newline="\n") as f:
    json.dump(manifest, f, indent=2)
    f.write("\n")
print(json.dumps({k: [x["name"] for x in v] for k, v in manifest["files"].items()}, indent=1))
