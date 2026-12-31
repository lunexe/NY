#!/bin/zsh
set -e
cd -- "$(dirname -- "$0")"
python3 - <<'PY'
from pathlib import Path
from urllib.parse import quote
import json
import re

folder = Path("assets/audio")
folder.mkdir(parents=True, exist_ok=True)
manifest = Path("playlist.js")
saved_titles = {}
if manifest.exists():
    match = re.search(r"window\.NY_PLAYLIST\s*=\s*(\[.*\])\s*;", manifest.read_text(encoding="utf-8"), flags=re.S)
    if match:
        try:
            previous = json.loads(match.group(1))
            for track in previous:
                if isinstance(track, dict) and isinstance(track.get("src"), str) and isinstance(track.get("title"), str):
                    saved_titles[track["src"]] = track["title"]
        except (ValueError, TypeError):
            pass

extensions = {".mp3", ".m4a", ".aac", ".ogg", ".oga", ".wav", ".webm", ".flac"}
tracks = []
for audio in sorted(folder.iterdir(), key=lambda p: p.name.casefold()):
    if not audio.is_file() or audio.name.startswith(".") or audio.suffix.lower() not in extensions:
        continue
    src = "./assets/audio/" + quote(audio.name, safe="")
    title = saved_titles.get(src, audio.stem.replace("_", " "))
    tracks.append({"src": src, "title": title})

header = """/*
 * Музыка: редактируйте список или запустите update-playlist.command.
 * Автоматическое обновление сортирует файлы по имени и сохраняет заданные названия.
 */
"""
temp = manifest.with_suffix(".js.tmp")
temp.write_text(header + "window.NY_PLAYLIST = " + json.dumps(tracks, ensure_ascii=False, indent=2) + ";\n", encoding="utf-8")
temp.replace(manifest)
print(f"Плейлист обновлён: {len(tracks)} трек(ов).")
for number, track in enumerate(tracks, 1):
    print(f"{number}. {track['title']}")
PY
