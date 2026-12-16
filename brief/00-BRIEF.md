# 00 — MASTER BRIEF: Doom II MAP01 clone in the browser

Read this file completely before every milestone. It overrides every other file if they disagree.

## 1. Goal (one sentence)

Build a browser game in `game/` that plays Doom II MAP01 "Entryway" exactly like the original 1994 DOS game, by porting the original Doom source code (linuxdoom-1.10, C) to JavaScript and loading the map, graphics and sounds from a WAD file at runtime.

## 2. What "1:1" means here (the only definition you use)

1. The map is MAP01 read from the WAD. Same walls, heights, textures, lights, doors, monsters, items, positions.
2. The renderer is a port of the Doom software renderer: 320x200 pixels, 256-color palette from PLAYPAL, light from COLORMAP, BSP walk, visplanes, sprites with 8 rotations.
3. Game logic runs at 35 tics per second with the same fixed-point math, the same state tables (info.c) and the same random table (m_random.c).
4. Movement, weapons, monster AI, doors, lifts, switches, damage and pickups come from the ported C code, not from your own ideas.

## 3. HARD RULES (MUST / MUST NOT)

R1. MUST: every pixel of the game image comes from WAD data: patches, textures, flats, sprites, fonts (STCFN*, STTNUM*, WINUM*), menus (M_*), status bar (ST*), PLAYPAL, COLORMAP.
R2. MUST NOT draw game graphics with code. Forbidden in `game/`: `fillRect`, `strokeRect`, `arc`, `lineTo`, `fillText`, `strokeText`, `createLinearGradient`, `createRadialGradient`, CSS-colored `<div>` as game objects, SVG, emoji, noise or `Math.random()` generated textures, WebGL shaders that invent colors.
    Allowed: `putImageData` of the 320x200 framebuffer converted through PLAYPAL; clearing the framebuffer to palette index 0; text in the browser console; a debug overlay ONLY when the URL contains `?debug=1`.
R3. MUST NOT use any 3D library (no three.js, no Babylon). This project uses sprites from the WAD for every object. No 3D models are used.
R4. MUST NOT hand-write map coordinates, textures or thing positions. All map data comes from the WAD lumps of MAP01.
R5. MUST load the WAD with `fetch()` from `../wad/` (see section 6). MUST NOT copy any WAD or any extracted image into `game/`.
R6. MUST port C functions one by one. Each JS function keeps the C name exactly (`R_RenderPlayerView`, `P_XYMovement`, `A_Chase`) and starts with a comment `// port of r_main.c R_RenderPlayerView`.
R7. MUST use 16.16 fixed-point integers where the C code uses `fixed_t`, and 32-bit unsigned angles (BAM) where the C code uses `angle_t`. Use the helpers in `03-PORTING-RULES.md`. MUST NOT replace them with floats or degrees.
R8. MUST NOT use npm packages, bundlers or frameworks. Plain ES modules (`<script type="module">`). Node.js is used only for tools and tests.
R9. MUST NOT edit files in `brief/`, `tools/wad-inspect.mjs`, `tools/test-wad-inspect.mjs` or `references/`.
R10. MUST do the milestones in `01-PLAN.md` in order. MUST NOT start milestone N+1 before every check of milestone N passes.
R11. MUST NOT add features that are not in `01-PLAN.md` (no new weapons, no new UI, no mods, no "improvements").
R12. MUST NOT port: networking (d_net.c, i_net.c), demo recording/playback, savegames (p_saveg.c), the automap (am_map.c; it draws lines with code, rule R2), z_zone.c memory manager, OS layers i_*.c (they are replaced by the browser platform layer in `03-PORTING-RULES.md`).

## 4. Tech stack (fixed, do not change)

- Language: JavaScript ES2022 modules, no TypeScript.
- Display: one `<canvas id="screen" width="320" height="200">`, CSS size 960x720 (`image-rendering: pixelated`). The 4:3 stretch is correct: the original ran 320x200 on a 4:3 CRT.
- Framebuffer: `Uint8Array(320*200)` of palette indices. Converted to RGBA once per frame.
- Audio: Web Audio API.
- Server: `python3 -m http.server 8100` started in `doom2-clone/` (the parent of `game/`). Game URL: `http://localhost:8100/game/index.html`.
- Browser for checks: Chrome, through the chrome-devtools MCP tools (navigate, take_screenshot, evaluate_script, list_console_messages).

## 5. Directory layout (create exactly these paths)

```
doom2-clone/
  brief/             (read only) these instructions
  tools/             (read only, except files you create in milestone M2) node scripts
  references/        (read only) Doom source code: references/DOOM/linuxdoom-1.10/*.c
  wad/               WAD files: DOOM2.WAD (user's own copy) or freedoom2.wad. Never committed.
  game/
    index.html
    style.css
    src/             one JS module per ported C file, same base name: r_main.c -> src/r_main.js
    src/gen/         generated data: tables.js, info.js, rndtable.js (made by tools in M2)
    tests/           node unit tests: *.test.mjs, run with `node --test game/tests/*.test.mjs`
    shots/           screenshots taken during checks: M05-walls.png etc.
  PROGRESS.md        your log: one section per milestone, checks and results
```

## 6. WAD selection (exact)

`game/src/d_main.js` tries these URLs in this order and uses the first one that answers HTTP 200:

1. `../wad/DOOM2.WAD`  (user's own copy of Doom II: the true 1:1 version)
2. `../wad/doom2.wad`
3. `../wad/freedoom2.wad` (Freedoom Phase 2, BSD license: same engine, different art and a different MAP01)

If none answers 200, show the HTML message `No WAD found. Put DOOM2.WAD or freedoom2.wad into doom2-clone/wad/` in a `<p id="error">` and stop. This message is the only allowed HTML text.

## 7. Working protocol (follow every time)

1. Open `01-PLAN.md`, find the first milestone that is not marked DONE in `PROGRESS.md`.
2. Read only the brief files that milestone lists under "Read".
3. Do the steps in order. One step = one small change.
4. After every step run the step's "Check". Paste the command and its output into `PROGRESS.md`.
5. If a check fails: fix it, run the check again. Max 5 attempts per step. After 5 failed attempts write `BLOCKED: <step id> <error>` in `PROGRESS.md` and stop.
6. When all checks of the milestone pass, write `## Mxx DONE` in `PROGRESS.md` and stop. Do not start the next milestone in the same session unless the user prompt says so.
7. Never delete a passing test to make the suite pass.
8. When you are unsure how something works: read the C file named in the step. The C source is the answer. These brief files only say where to look and what to check.

## 8. Legal (do not skip)

- Doom source code (linuxdoom-1.10) is GPL-2.0. A port of it is GPL-2.0 too. Put `game/LICENSE` with the GPL-2.0 text name and a link: https://www.gnu.org/licenses/old-licenses/gpl-2.0.txt (one line is enough: "This port is licensed under GPL-2.0, derived from id Software's Doom source.").
- DOOM2.WAD is commercial. It stays in `wad/` on this machine. Never copy it, never extract its images into the repo.
- freedoom2.wad is BSD-licensed and may be shipped.
