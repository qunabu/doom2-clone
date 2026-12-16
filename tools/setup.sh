#!/usr/bin/env bash
# setup.sh: checks tools, clones the Doom reference source (GPL-2.0), finds a WAD.
# Run from doom2-clone/:  bash tools/setup.sh
set -u
cd "$(dirname "$0")/.."
ok=1
for c in node python3 git; do
  if command -v "$c" >/dev/null; then echo "[ok] $c: $($c --version 2>&1 | head -1)"; else echo "[X] missing: $c"; ok=0; fi
done
mkdir -p references wad game/tests game/shots game/src/gen
if [ -f references/DOOM/linuxdoom-1.10/r_bsp.c ]; then
  echo "[ok] reference source present: references/DOOM/linuxdoom-1.10"
else
  echo "[..] cloning https://github.com/id-Software/DOOM (about 1 MB, GPL-2.0) into references/DOOM"
  git clone --depth 1 https://github.com/id-Software/DOOM references/DOOM || { echo "[X] clone failed"; ok=0; }
fi
WAD=""
for f in wad/DOOM2.WAD wad/doom2.wad wad/freedoom2.wad; do
  if [ -f "$f" ]; then WAD="$f"; break; fi
done
if [ -n "$WAD" ]; then
  echo "[ok] WAD: $WAD"
  node tools/wad-inspect.mjs "$WAD" | head -20
else
  echo "[X] no WAD. Copy your DOOM2.WAD into wad/ (true 1:1), or put freedoom2.wad there (https://freedoom.github.io/download.html)."
  ok=0
fi
[ $ok = 1 ] && echo "SETUP OK" || { echo "SETUP INCOMPLETE"; exit 1; }
