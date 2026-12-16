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
    "49c8fb02b65e6049d5fa6c04f81f53b867b5ec9540406812c643f177317f779f": [
        "https://huggingface.co/ggerganov/whisper.cpp/resolve/5359861c739e955e79d9a303bcbc70fb988958b1/ggml-small-q8_0.bin"
    ],
    "394221709cd5ad1f40c46e6031ca61bce88931e6e088c188294c6d5a55ffa7e2": [
        "https://huggingface.co/ggerganov/whisper.cpp/resolve/5359861c739e955e79d9a303bcbc70fb988958b1/ggml-large-v3-turbo-q5_0.bin"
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


def gz_files(group):
    path = os.path.join(src, group)
    meta_path = os.path.join(path, "files.json")
    if not os.path.isfile(meta_path):
        return []
    meta = json.load(open(meta_path, encoding="utf-8"))
    out = []
    for name in sorted(meta):
        gz = entry(group, name + ".gz")
        out.append({
            "name": name,
            "size": meta[name]["size"],
            "sha256": meta[name]["sha256"],
            "exec": False,
            "gz": {"size": gz["size"], "sha256": gz["sha256"]},
            "urls": gz["urls"],
        })
    return out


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
        "win_cuda": gz_files("win_cuda"),
        "win_diar": gz_files("win_diar"),
    },
    "models": [
        {
            "id": "standard",
            "label": "Sinhala",
            "note": "Recommended for Sinhala. Fine-tuned for Sinhala speech, small and light.",
            "languages": "si",
            "dtw": "small",
            "file": entry("models", "ggml-si-small-q8_0.bin"),
        },
        {
            "id": "hq",
            "label": "Sinhala, full precision",
            "note": "Full-precision version of the Sinhala model. Larger download, uses more memory.",
            "languages": "si",
            "dtw": "small",
            "file": entry("models", "ggml-si-small-f16.bin"),
        },
        {
            "id": "multi-small",
            "label": "Any language, fast",
            "note": "OpenAI Whisper small. Around 100 languages, quick on most computers. Weaker on Sinhala than the Sinhala model.",
            "languages": "*",
            "dtw": "small",
            "file": entry("models", "ggml-small-q8_0.bin"),
        },
        {
            "id": "multi-turbo",
            "label": "Any language, best",
            "note": "OpenAI Whisper large-v3-turbo. Best accuracy for most languages, needs a faster computer.",
            "languages": "*",
            "dtw": "large.v3.turbo",
            "file": entry("models", "ggml-large-v3-turbo-q5_0.bin"),
        },
    ],
}

with open(os.path.join(src, "manifest.json"), "w", encoding="utf-8", newline="\n") as f:
    json.dump(manifest, f, indent=2)
    f.write("\n")
print(json.dumps({k: [x["name"] for x in v] for k, v in manifest["files"].items()}, indent=1))
