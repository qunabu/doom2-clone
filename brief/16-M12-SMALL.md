# 16 — M12 split into small tasks

M12 (status bar + HUD messages) covers four C files, about 2900 lines. Two full runs and
the planning runs ended in LOOP_DETECTED. Do these twelve tasks instead, one per worker
run, in order. Each one has its own DONE marker. Do NOT write another split brief.

## Rules for every small task

- Read PROGRESS.md only with `grep -nE "^## M12|^BLOCKED" PROGRESS.md`.
- Do not read 00-BRIEF.md, 01-PLAN.md or other brief files. The facts below are enough.
- C files are in references/DOOM/linuxdoom-1.10/. Read ONLY the line ranges your task
  lists, each range once. To get one C function use `node tools/c-func.mjs <Name>`.
- Do not read whole JS files over 200 lines. Use grep.
- By your 8th tool call at the latest start writing code. Then add ONE test, then run
  `node --test game/tests/*.test.mjs`.
- Never repeat a tool call you already made. Write what you have instead.
- After each edit that works, append `- step: <what changed>` under your task heading in
  PROGRESS.md at once.
- Sound calls: leave `// TODO sound: S_StartSound(...)`.
- Heading `## M12x — <title>`, finish with the line `## M12x DONE`.
- Browser checks: `node tools/doom-eval.mjs '<js>'` (headless) or the test API
  window.__doom (pause, teleport, press, runTics, state, frameHash) at
  http://localhost:8100/game/index.html.

## Facts already established (do not look them up again)

- i_video.js: `SCREENWIDTH=320, SCREENHEIGHT=200`, `screens = [Uint8Array(64000) x2]`.
  C uses screens[4] as the status bar background (BG); in JS use **screens[1]** (BG) and
  screens[0] (FG). `I_SetPalette(pal768)` takes a 768-byte slice. main.js calls
  `I_SetPalette(W_CacheLumpName('PLAYPAL').subarray(0, 768))` once at startup.
  Palette n is `playpal.subarray(n*768, n*768+768)`.
- v_video.js: `V_DrawPatch(x, y, scrn, patchBytes)`, `V_DrawPatchDirect(...)` (same),
  `V_DrawPatchFlipped`, `V_CopyRect(srcx, srcy, srcscrn, width, height, destx, desty,
  destscrn)`. A patch is the Uint8Array from `W_CacheLumpName(name)` /
  `W_CacheLumpNum(n)`. Width = int16 at byte 0, height at 2, leftoffset 4, topoffset 6
  (read with a DataView, little-endian). C `SHORT(p->width)` becomes that read.
- w_wad.js: `W_CacheLumpName, W_CacheLumpNum, W_GetNumForName, W_CheckNumForName`
  (returns -1 if missing).
- doomstat.js `S`: S.gamestate, S.gametic, S.screenblocks (10), S.paused, S.gameskill,
  S.gamemap. Add new shared globals (e.g. S.automapactive=false, S.menuactive=false,
  S.message_dontfuckwithme) to S with a comment naming the C writers.
- g_game.js: `players`, `consoleplayer`, `playeringame`. p_mobj.js `new_player_t()` has:
  mo, playerstate, health, cards[6], weaponowned[9], powers[6], readyweapon,
  pendingweapon, cheats, killcount, itemcount, secretcount, message (null),
  damagecount, bonuscount, extralight, fixedcolormap. It does NOT yet have
  armorpoints, armortype, ammo[4], maxammo[4], backpack, attacker, frags[4]. Task M12a
  adds them with the C defaults that G_PlayerReborn sets (ammo[am_clip]=50,
  maxammo = [200,50,300,50], health 100; check g_game.c G_PlayerReborn with c-func).
- r_main.js: view size from S.screenblocks=10 → viewheight 168, so the status bar
  covers y 168..199 (ST_Y = 168, ST_HEIGHT = 32).
- d_main.js `D_Display()` (about line 68) renders the view then calls I_FinishUpdate.
  Its comment lists HU_Erase / ST_Drawer / I_SetPalette as TODO M12. `gameTic()` calls
  M_Ticker, G_Ticker. C G_Ticker (GS_LEVEL case) calls P_Ticker, ST_Ticker, AM_Ticker,
  HU_Ticker in that order; AM_Ticker does not exist (skip with a TODO).
- Doom II (commercial): the arms panel graphic is STARMS; face graphics are STF*
  (STFST00.., STFTL.., STFOUCH, STFEVL, STFKILL, STFGOD0, STFDEAD0); numbers STTNUM0-9,
  STTPRCNT, STTMINUS, STYSNUM0-9, STGNUM0-9; keys STKEYS0-5; background STBAR;
  HU font STCFN033..STCFN095 (HU_FONTSTART '!' = 33, HU_FONTSIZE 63).
- Message strings (dstrings / d_englsh.h) can go in a new `game/src/dstrings.js`;
  only the ones used now (GOTCLIP "Picked up a clip." etc. are M13 — skip them).

New files: st_lib.js, st_stuff.js, hu_lib.js, hu_stuff.js (same function names as C).
New tests go in game/tests/st_hu.test.mjs (create in M12a, append later).

## Tasks

### M12a — player fields + st_lib part 1
- Add the missing player_t fields listed above to new_player_t and set them in the JS
  G_PlayerReborn as C does.
- st_lib.c 1-57 (header) and STlib_init 58-61, STlib_initNum 65-82, STlib_drawNum
  90-148, STlib_updateNum 152-158 → game/src/st_lib.js. A widget is a plain object;
  C `int* num` becomes a getter function `num: () => value` (or {obj, key}) — pick one,
  note it in a comment, use it everywhere after.
Test: drawNum of 50 into a blank screen writes non-zero pixels in the expected box.
DONE marker: M12a.

### M12b — st_lib part 2
STlib_initPercent 162-174, updatePercent 179-188, initMultIcon 192-207, updateMultIcon
211-240, initBinIcon 244-259, updateBinIcon 263-292 → st_lib.js.
Test: updateMultIcon with a changed index redraws (pixels change). DONE marker: M12b.

### M12c — st_stuff header, globals, load graphics
st_stuff.c 1-498 is header/defines/statics: read it in two parts (1-250, 251-498) and
port the #defines and the statics you need into st_stuff.js. Then loadGraphics
1124-1199, loadData 1201-1205, unloadGraphics/unloadData (1207-1247: just a comment,
nothing to free), initData 1249-1278, ST_Init 1466-1471.
Test: ST_Init() loads STBAR and 10 STTNUM patches (all non-null). DONE marker: M12c.

### M12d — createWidgets
createWidgets 1282-1439, ST_Start 1444-1454, ST_Stop 1456-1464.
Test: after ST_Start(), the ammo widget's value getter returns 50. DONE marker: M12d.

### M12e — face widget
calcPainOffset 729-743, updateFaceWidget 752-922. Use m_random.js M_Random.
Test: with health 100 and no damage, faceindex is one of the ST_FACESTRAIGHT range.
DONE marker: M12e.

### M12f — ticker, palette, drawer
updateWidgets 924-986, ST_Ticker 988-996, doPaletteStuff 1000-1052 (I_SetPalette with a
PLAYPAL slice, see facts), ST_refreshBackground 499-512, drawWidgets 1054-1087,
doRefresh 1089-1100, diffDraw 1102-1106, ST_Drawer 1108-1122.
ST_Responder 517-725 is cheats: port only a stub that returns false, with
`// TODO M16: cheats`.
Test: bonuscount=6 → after ST_Ticker the palette index is a bonus palette (9..12).
DONE marker: M12f.

### M12g — wire the status bar
- main.js: call ST_Init() after R_Init (C D_DoomMain order: R_Init, P_Init, ..., HU_Init,
  ST_Init).
- g_game.js: G_DoLoadLevel / the place C calls ST_Start (check with
  `grep -n "ST_Start\|HU_Start" references/DOOM/linuxdoom-1.10/*.c`) → call ST_Start.
- G_Ticker GS_LEVEL: after P_Ticker call ST_Ticker (and leave `// TODO M15: AM_Ticker`).
- d_main.js D_Display: port the GS_LEVEL part of d_main.c 193-353 that draws the status
  bar: `ST_Drawer(viewheight == 200, redrawsbar)`, the palette is set in ST_Ticker.
Test: all tests pass; headless `frameHash()` changes once the bar is drawn.
DONE marker: M12g.

### M12h — hu_lib
hu_lib.c 1-41 header, HUlib_init 42-44, clearTextLine 46-51, initTextLine 53-66,
addCharToTextLine 68-84, delChar 86-97, drawTextLine 99-139, eraseTextLine 143-174,
initSText 176-198, addLineToSText 200-214, addMessageToSText 216-229, drawSText 231-252,
eraseSText 254-267 → hu_lib.js. IText (269-353) is chat: skip with `// TODO: chat`.
eraseTextLine needs R_VideoErase (r_draw.c): if it is not in r_draw.js, port only that
function (grep it first).
Test: a text line with "HELLO" drawn at (0,0) writes pixels. DONE marker: M12h.

### M12i — hu_stuff
hu_stuff.c 1-386 header/statics (read 1-200 and 201-386), HU_Init 392-412, HU_Stop
414-417, HU_Start 419-484, HU_Drawer 486-494, HU_Erase 496-503, HU_Ticker 505-578.
Skip the chat queue 587-615 and HU_Responder 617-759 except a stub
`HU_Responder() { return false; } // TODO: chat`. Map name: Doom II uses mapnames2[]
(HUSTR_1.. "level 1: entryway"); put the 32 strings in dstrings.js.
Test: set player.message = "TEST"; after HU_Ticker the message widget holds it.
DONE marker: M12i.

### M12j — wire the HUD
- main.js: HU_Init() before ST_Init().
- Where ST_Start is called, call HU_Start() too (C order).
- G_Ticker GS_LEVEL: HU_Ticker() after ST_Ticker.
- D_Display: HU_Drawer() after ST_Drawer, HU_Erase() at the C spot.
- g_game.js G_Responder: replace the HU_Responder TODO with the stub call.
Test: all tests pass. DONE marker: M12j.

### M12k — fix state().player.sector
testapi.js state().player.sector is always -1 (mo.sector is never set). Use
`mo.subsector.sector.index`. Test: after load, sector >= 0. DONE marker: M12k.

### M12l — browser checks T12
Server: 127.0.0.1:8100 (start `python3 -m http.server 8100 --bind 127.0.0.1` from the
repo root if `curl -s -o /dev/null -w "%{http_code}" http://localhost:8100/game/index.html`
is not 200). Check:
- Screenshot game/shots/M12-statusbar.png: STBAR with ammo 50, health 100%, armor 0%,
  face, arms panel (STARMS), key boxes.
- Set `players[0].message = "Picked up a clip."` from the page, runTics(1), screenshot
  game/shots/M12-message.png: the text is visible at the top left.
- Set `players[0].bonuscount = 6`, runTics(1): the palette changed (frameHash differs),
  then after more tics it goes back.
- Press real keys once to confirm walking still works.
Write "## M12l DONE", then "## M12 DONE", and set the M12 status row to done.
DONE marker: M12l.
