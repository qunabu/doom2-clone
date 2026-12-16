# 19 — M16 split into small tasks

M16 (menus, title loop, intermission, game flow) covers parts of four C files:
m_menu.c (1893 lines), wi_stuff.c (1850), d_main.c (pages) and g_game.c (level exit /
new game). The first full worker run ended in LOOP_DETECTED with only a plan logged, and
it left g_game.js importing two files that do not exist, so the whole test suite fails.
Do these fifteen tasks instead, one per worker run, in order. Each one has its own DONE
marker. Do NOT write another split brief.

## Rules for every small task

- Read PROGRESS.md only with `grep -nE "^## M16|^BLOCKED|^- step" PROGRESS.md | tail -40`.
  Do not read the whole file.
- Do not read 00-BRIEF.md, 01-PLAN.md or other brief files. The facts below are enough.
  If you need a porting rule, grep brief/03-PORTING-RULES.md for that one heading.
- C files are in references/DOOM/linuxdoom-1.10/. Read ONLY the line ranges your task
  lists (read_file with offset and limit), each range exactly once. To get one function
  use `node tools/c-func.mjs <Name> <file.c>`.
- Do not read whole JS files over 200 lines. Use grep_search to find what you need.
- Order of work: read the listed ranges, then by your 8th tool call at the latest start
  writing the code, then add ONE test, then run the tests (command below).
- If you are about to repeat a tool call you already made (same file, same range, same
  grep), do not. Write what you have instead. Repeating calls is what killed the earlier
  runs.
- First check whether your task's code already exists (an earlier aborted run may have
  written part of it): grep for the function names. Keep what exists and passes tests;
  write only what is missing.
- After each edit that works (file saved and tests pass), append a line
  `- step: <what changed>` under your task heading in PROGRESS.md at once.
- Log the steps, the test command and its result in PROGRESS.md under a heading
  `## M16x — <title>`, and finish with the line `## M16x DONE` (x = your task letter).
- Test command, run from the repo root (not from game/):
  `for f in game/tests/*.test.mjs; do node $f >/dev/null 2>&1 || echo FAIL $f; done`
  No output = all pass. New tests go in game/tests/m16.test.mjs (create it in M16a,
  append in later tasks).
- Sound calls: S_StartSound / S_ChangeMusic / S_StartMusic exist in s_sound.js (M15).
  Import and call them as C does. Music lumps may be missing or unsupported: if a call
  throws, wrap only that call in try/catch and leave `// TODO M17 music`.
- Number rules (03-PORTING-RULES §2): int expressions end `| 0`; integer division is
  `(a/b)|0`.
- Commercial (Doom II) paths only. gamemode is always commercial. Where C branches on
  gamemode / episode for shareware/registered/retail, port only the commercial branch
  and leave a one-line comment `// C: non-commercial branch not ported`.
- No netgame, no deathmatch, no demos, no savegames. Skip those branches with a one-line
  comment.

## Facts already established (do not look them up again)

### Current state (02:55, 16.12)

- game/src/g_game.js lines 50-60 already import `WI_Start` from ./wi_stuff.js,
  `M_StartControlPanel` from ./m_menu.js and `D_PageTicker` from ./d_main.js. wi_stuff.js
  and m_menu.js DO NOT EXIST and d_main.js does not export D_PageTicker, so every test
  file that imports g_game.js fails with ERR_MODULE_NOT_FOUND. M16a fixes that first.
- The import cycles g_game <-> wi_stuff / m_menu / d_main are fine in ES modules as long
  as the imported functions are only called at run time, never at module top level.
  Keep module top levels free of calls into the other modules.

### Existing JS (use these, do not re-port)

- g_game.js: gamestate constants are NOT the C order: `GS_FULL=0, GS_TITLE=1,
  GS_DEMOSCENE=2, GS_LEVEL=3, GS_FINALE=4, GS_DEMOPAUSE=5`. There is no GS_INTERMISSION.
  M16a adds `export const GS_INTERMISSION = 6;`. Do not renumber the others. C's
  GS_DEMOSCREEN is the JS GS_DEMOSCENE.
- g_game.js gameaction constants: ga_nothing 0, ga_loadlevel 1, ga_newgame 2,
  ga_loadgame 3, ga_savegame 4, ga_playdemo 5, ga_screenshot 6, ga_completed 7,
  ga_worlddone 8. (No ga_victory; add `ga_victory = 9` only if a task needs it.)
- g_game.js exports: players[], consoleplayer, playeringame[], G_Responder,
  G_BuildTiccmd, G_DoLoadLevel, G_InitNew(skill, episode, map), G_DoReborn (single
  player: sets ga_loadlevel — already works, do not touch), G_ExitLevel (sets
  ga_completed; secretexit not ported), G_Ticker (switch handles only ga_loadlevel /
  ga_newgame stub / default; the gamestate switch handles only GS_LEVEL), wipegamestate.
- G_Ticker already calls G_DoReborn for players with PST_REBORN, and p_user.js
  P_DeathThink already sets PST_REBORN when BT_USE is pressed. So death + Space already
  restarts the level; T16c only has to be checked, not coded.
- doomstat.js shared object S: S.gamestate, S.gameaction, S.gameskill, S.gameepisode,
  S.gamemap, S.gametic, S.leveltime, S.totalkills, S.totalitems, S.totalsecret (grep to
  confirm), S.snd_SfxVolume, S.snd_MusicVolume, S.showMessages,
  S.message_dontfuckwithme, S.paused (grep), S.usergame (grep). Add missing fields to
  the S object literal in doomstat.js with a comment naming the C variable.
- d_main.js: D_PostEvent, D_ProcessEvents (calls a local stub `M_Responder` at ~line 47),
  D_Display (handles only GS_LEVEL, comment at ~88 says WI_Drawer / D_PageDrawer are
  M16), a local stub `M_Ticker() {}` at ~line 127, gameTic, startGameLoop.
- v_video.js: V_DrawPatch(x, y, scrn, patchBytes), V_DrawPatchDirect(x, y, scrn,
  patchBytes). patchBytes = `W_CacheLumpName('NAME')`. screens from i_video.js.
- w_wad.js: W_CacheLumpName, W_CheckNumForName, W_GetNumForName.
- hu_stuff.js / st_lib.js / hu_lib.js: the HUD font and message display. For a menu
  message use `players[consoleplayer].message = '...'` (HU shows it).
- i_input.js: ev_keydown 0, ev_keyup 1, ev_mouse 2; KEY_ESCAPE 27, KEY_ENTER 13,
  KEY_BACKSPACE 127, KEY_UPARROW 0xad, KEY_DOWNARROW 0xaf, KEY_LEFTARROW 0xac,
  KEY_RIGHTARROW 0xae, KEY_EQUALS, KEY_MINUS, KEY_RSHIFT, KEY_RCTRL. Space is 32,
  'y' is 121, 'n' is 110.
- main.js currently always calls `G_InitNew(3, 1, 1)` and then startGameLoop.
- testapi.js: window.__doom with ready, pause, state, press(code, tics), runTics,
  teleport, mobjs, mapStats. Browser tests navigate to the game URL; from M16n on they
  must add `?warp=1&skill=3` to start directly in MAP01 (07-TESTS).

### C facts

- wbstartstruct_t (d_player.h 187-211): epsd, didsecret, last, next, maxkills,
  maxitems, maxsecret, maxfrags, partime, pnum, plyr[MAXPLAYERS]. wbplayerstruct_t
  (d_player.h ~170-185): in, skills, sitems, ssecret, stime, frags[4], score.
  In JS: `S.wminfo = { epsd, didsecret, last, next, maxkills, maxitems, maxsecret,
  maxfrags, partime, pnum, plyr: [ {in, skills, sitems, ssecret, stime, frags:[0,0,0,0],
  score}, x4 ] }` created once in doomstat.js.
- cpars[32] par times: g_game.c line 987 (read lines 987-993).
- stateenum_t in wi_stuff: NoState = -1, StatCount = 0, ShowNextLoc = 1. TICRATE 35.
- WAD (freedoom2.wad) has all menu lumps (M_DOOM, M_NGAME, M_OPTION, M_LOADG, M_SAVEG,
  M_QUITG, M_SKILL, M_SKULL1/2, M_NEWG, M_JKILL, M_ROUGH, M_HURT, M_ULTRA, M_NMARE,
  M_OPTTTL, M_MSENS, M_SVOL, M_SFXVOL, M_MUSVOL, M_THERMO/L/M/R, M_ENDGAM) and all
  intermission lumps (INTERPIC, CWILV00-31, WINUM0-9, WIPCNT, WIF, WIENTER, WIOSTK,
  WIOSTS, WISCRT2, WIOSTI, WITIME, WIPAR, WISUCKS, WIMINUS, WICOLON). TITLEPIC and
  CREDIT exist.
- mouseSensitivity default 5 (m_misc.c defaulttable).

## Tasks

### M16a — make the test suite pass again (stubs + GS_INTERMISSION)
1. g_game.js: add `export const GS_INTERMISSION = 6;` after GS_DEMOPAUSE with a comment
   that C's gamestate_t order is not used here.
2. Create game/src/wi_stuff.js with a header comment `// port of wi_stuff.c (M16)` and
   exported stubs: `WI_Start(wbstartstruct)`, `WI_Ticker()`, `WI_Drawer()`,
   `WI_Responder(ev) { return false; }`, `WI_End()`. Each stub body is a single
   `// TODO M16x` comment naming the task that fills it (M16e-M16h).
3. Create game/src/m_menu.js the same way: `M_Init()`, `M_StartControlPanel()`,
   `M_Responder(ev) { return false; }`, `M_Ticker()`, `M_Drawer()`; export
   `let menuactive = false` as `export let menuactive = false;` plus a setter
   `export function setMenuactive(v) { menuactive = v; }`.
4. d_main.js: add `export function D_PageTicker() {}` (stub, filled in M16i).
5. Create game/tests/m16.test.mjs with one test: importing g_game.js, wi_stuff.js,
   m_menu.js and d_main.js succeeds and GS_INTERMISSION === 6.
6. Run the test command: no FAIL lines. If any FAIL remains, run that file alone, read the
   first error line and fix only the import/export it names.
DONE marker: M16a.

### M16b — wminfo, cpars, G_PlayerFinishLevel, G_SecretExitLevel
C: g_game.c 779-792 (G_PlayerFinishLevel), 987-993 (cpars), 1002-1018 (G_ExitLevel,
G_SecretExitLevel); d_player.h 160-211 (the two structs).
1. doomstat.js: add `S.wminfo` (shape in Facts) and `S.secretexit = false`.
2. g_game.js: port cpars as `const cpars = [...]`; port G_PlayerFinishLevel(player)
   (clear powers/cards, extralight, fixedcolormap, damagecount, bonuscount — field names:
   grep `powers\b|cards\b` in p_user.js / p_inter.js); make G_ExitLevel set
   `S.secretexit = false`; add G_SecretExitLevel (commercial: if MAP31 lump missing
   (`W_CheckNumForName('MAP31') < 0`) secretexit = false else true; then ga_completed).
3. Test: G_SecretExitLevel sets S.gameaction to ga_completed and S.secretexit to true
   (freedoom2 has MAP31).
DONE marker: M16b.

### M16c — G_DoCompleted + ga_completed in G_Ticker
C: g_game.c 1020-1141 (G_DoCompleted). Port the commercial path only:
1. g_game.js: port G_DoCompleted: G_PlayerFinishLevel for players in game; automap
   close is not ported (comment); wminfo.next for commercial: if secretexit then
   MAP15 -> 30, MAP31 -> 31; else MAP31/MAP32 -> 15; else next = gamemap (0-based next =
   gamemap, as in C); last = gamemap - 1; maxkills/maxitems/maxsecret from
   S.totalkills/S.totalitems/S.totalsecret; partime = 35 * cpars[gamemap-1]; pnum =
   consoleplayer; plyr[i].in/skills/sitems/ssecret/stime = player killcount/itemcount/
   secretcount/S.leveltime (grep the player field names in p_inter.js); then
   `S.gamestate = GS_INTERMISSION; S.viewactive = false; S.automapactive = false;`
   (add fields to S if missing) and `WI_Start(S.wminfo)`.
2. G_Ticker gameaction switch: `case ga_completed: G_DoCompleted(); break;`.
3. Test: put a fake level in place the same way existing g_game tests do (grep
   g_game.test.mjs for G_InitNew), call G_ExitLevel then G_Ticker: S.gamestate ===
   GS_INTERMISSION, S.wminfo.next === 1 for MAP01 (next map index 1 = MAP02),
   S.wminfo.partime === 35 * cpars[0].
DONE marker: M16c.

### M16d — G_WorldDone, G_DoWorldDone, gamestate switch in G_Ticker
C: g_game.c 1147-1179, and the gamestate switch at the end of G_Ticker (605-748, read
only lines 725-748).
1. Port G_WorldDone: gameaction = ga_worlddone; secretexit -> players[consoleplayer]
   .didsecret = true; commercial finale cases (maps 6, 11, 20, 30, and secret 15/31)
   call F_StartFinale in C: F_StartFinale is not ported — leave `// TODO finale (not in
   scope)` and do nothing for those maps (MAP01 -> MAP02 must just work).
2. Port G_DoWorldDone: gamestate = GS_LEVEL; gamemap = wminfo.next + 1; G_DoLoadLevel();
   gameaction = ga_nothing; viewactive = true.
3. G_Ticker: `case ga_worlddone: G_DoWorldDone(); break;`; gamestate switch:
   `GS_INTERMISSION -> WI_Ticker()`, `GS_DEMOSCENE -> D_PageTicker()` (GS_FINALE: leave
   the TODO).
4. Test: after M16c's setup, call G_WorldDone() then G_Ticker(): S.gamestate === GS_LEVEL
   and S.gamemap === 2.
DONE marker: M16d.

### M16e — wi_stuff.js: variables, WI_loadData, WI_initVariables, WI_Start
C: wi_stuff.c 300-400 (statics), 1538-1706 (WI_loadData: commercial branch only — NUMCMAPS
= 32, lnames = CWILV00..CWILV31, bg = INTERPIC), 1796-1850 (WI_initVariables, WI_Start).
1. Port the statics you need as module `let`s: acceleratestage, me, state, wbs, plrs,
   cnt, bcnt, firstrefresh, cnt_kills/items/secret (arrays of 4), cnt_time, cnt_par,
   cnt_pause, and the patches (bg, percent, colon, num[10], wiminus, finished, entering,
   sp_secret, kills, secret, items, time, par, sucks, lnames[]). A patch is the lump
   bytes from W_CacheLumpName.
2. Port WI_loadData (commercial lumps: WIURH0/1 and WISPLAT are not used in commercial;
   skip them), WI_initVariables, WI_Start (calls WI_initStats; netgame / deathmatch
   branches skipped). WI_initStats is filled in M16g; until then call it only if it is
   defined in the module (write it as an empty function now with `// TODO M16g`).
3. Test: WI_Start(S.wminfo-like object) after loading the WAD (grep an existing test for
   how it loads freedoom2.wad) does not throw.
DONE marker: M16e.

### M16f — wi_stuff.js draw helpers
C: wi_stuff.c 406-453 (WI_slamBackground, WI_drawLF, WI_drawEL), 611-721 (WI_drawNum,
WI_drawPercent, WI_drawTime). Patch width/height/offsets: grep v_video.js or r_things.js
for how SHORT(patch->width) is read from patch bytes and reuse that helper.
1. Port all six. WI_slamBackground: C copies screens[1] to screens[0]; here draw bg with
   V_DrawPatch(0, 0, 0, bg) (comment why). WI_drawLF / WI_drawEL commercial: lnames[]
   index = wbs.last / wbs.next.
2. Test: WI_drawNum(100, 10, 42, 2) returns the x where the number starts (left of 100).
DONE marker: M16f.

### M16g — single-player stats: WI_initStats, WI_updateStats, WI_drawStats, accelerate
C: wi_stuff.c 1318-1498.
1. Port WI_initStats, WI_updateStats (S_StartSound calls: sfx_pistol, sfx_barexp,
   sfx_sgcock — import the sfx enum from where M15 put it; grep `sfx_pistol`),
   WI_drawStats, WI_checkForAccelerate (reads players[i].cmd.buttons BT_ATTACK / BT_USE;
   attackdown / usedown fields: add them to the player object if missing).
2. Test: with plrs[me].skills = 5 and maxkills = 10, calling WI_updateStats repeatedly
   (up to 200 times) ends with cnt_kills[0] === 50 (percent). Export a tiny getter
   `WI_getCounts()` for the test only.
DONE marker: M16g.

### M16h — WI_Ticker, WI_Drawer, NoState, ShowNextLoc, WI_End; draw in D_Display
C: wi_stuff.c 724-816 (WI_End, WI_initNoState, WI_updateNoState 737-746,
WI_initShowNextLoc, WI_updateShowNextLoc, WI_drawShowNextLoc, WI_drawNoState),
1503-1536 (WI_Ticker), 1772-1793 (WI_Drawer). Commercial: no animated background —
WI_updateAnimatedBack / WI_drawAnimatedBack return early in commercial; skip them.
1. Port them. WI_Ticker: bcnt++, music start on bcnt == 1 (S_ChangeMusic mus_dm2int,
   wrap per Rules), WI_checkForAccelerate, switch on state. WI_updateNoState calls
   WI_End then G_WorldDone (import from g_game.js) when --cnt reaches 0.
2. d_main.js D_Display: add `case GS_INTERMISSION: WI_Drawer(); break;` (as an if-branch
   next to GS_LEVEL) before I_FinishUpdate.
3. Test: after M16c's setup + G_ExitLevel + G_Ticker, run G_Ticker 2000 times with
   BT_USE pressed every 10th tic: the game ends back in GS_LEVEL on gamemap 2.
DONE marker: M16h.

### M16i — title loop: D_PageTicker, D_PageDrawer, D_AdvanceDemo, D_DoAdvanceDemo, D_StartTitle
C: d_main.c 409-530 (pagetic/pagename statics, D_PageTicker 423-427, D_PageDrawer
434-437, D_AdvanceDemo 444-447, D_DoAdvanceDemo ~448-523, D_StartTitle 525-530), and
the GS_DEMOSCREEN branch of D_Display (read d_main.c 240-265 only) and the
`if (advancedemo) D_DoAdvanceDemo ();` line in D_DoomLoop (~line 370).
1. Port them commercial-only. Demo playback cases (G_DeferedPlayDemo "demo1/2/3") are
   not ported: in D_DoAdvanceDemo those cases just set pagename = "TITLEPIC" or
   "CREDIT" with pagetic 200 and gamestate GS_DEMOSCENE (comment: no demos in this
   port). The title page plays music mus_dm2ttl (wrap per Rules).
2. Replace the D_PageTicker stub; in gameTic (d_main.js) call
   `if (S.advancedemo) D_DoAdvanceDemo();` before G_Ticker (add S.advancedemo).
3. D_Display: `GS_DEMOSCENE -> D_PageDrawer()`.
4. Test: D_StartTitle(); then 35*11 + 1 calls of D_PageTicker + D_DoAdvanceDemo-if-set:
   the page name moves from TITLEPIC to the next page. Export `D_GetPagename()` for the
   test.
DONE marker: M16i.

### M16j — m_menu.js data + M_Init, M_SetupNextMenu, M_ClearMenus, M_StartControlPanel, M_Ticker
C: m_menu.c 109-500 (menuitem_t, menu_t, MainMenu/MainDef, NewGameMenu/NewDef,
OptionsMenu/OptionsDef, SoundMenu/SoundDef; skip EpisodeMenu — commercial skips the
episode menu; skip ReadThis/Load/Save menus except their `routine` names), 1723-1732,
1811-1841, 1847-1892.
1. Port the menu tables as JS objects: `{ status, name, routine, alphaKey }` and
   `{ numitems, prevMenu, menuitems, routine, x, y, lastOn }`. Routines are the
   function names; functions that come in M16m can be empty stubs now with
   `// TODO M16m`.
2. Port M_Init (commercial: MainMenu[readthis] -> quitdoom, NUM_MENU_ITEMS adjusted,
   NewDef.prevMenu = &MainDef, as in C), M_SetupNextMenu, M_ClearMenus,
   M_StartControlPanel, M_Ticker (skull animation).
3. d_main.js: delete the local M_Ticker stub and import M_Ticker from m_menu.js.
   main.js: call M_Init() right before HU_Init().
4. Test: M_StartControlPanel() sets menuactive true and currentMenu is MainDef;
   M_Ticker 8 times flips whichSkull.
DONE marker: M16j.

### M16k — menu drawing
C: m_menu.c 800-809 (M_DrawSound), 856-871 (M_DrawMainMenu, M_DrawNewGame),
951-966 (M_DrawOptions), 1182-1224 (M_DrawThermo, cells), 1255-1338 (M_StringWidth,
M_StringHeight, M_WriteText), 1740-1805 (M_Drawer).
1. Port them. M_WriteText uses the HUD font hu_font[] — grep hu_stuff.js for `hu_font`
   and import it. M_DrawOptions: the C options menu also has endgame / messages /
   detail / screensize; this port keeps only the items in Facts (sfx/music volume via
   the Sound menu, mouse sensitivity); draw only those rows.
2. d_main.js D_Display: call `M_Drawer()` after the gamestate drawing and before
   I_FinishUpdate (C: "menus go directly to the screen", d_main.c ~330).
3. Test: M_StartControlPanel(); M_Drawer() does not throw.
DONE marker: M16k.

### M16l — M_Responder (keyboard only)
C: m_menu.c 1349-1716. Skip: joystick and mouse menu navigation (1360-1420 roughly —
keep only `if (ev->type == ev_keydown) ch = ev->data1;`), savestring entry, function
keys F1-F12 except F2/F3 (they open "NOT AVAILABLE IN THIS PORT"), gamma (F11),
screen-size keys. Keep: messageToPrint handling, Escape opens/closes, up/down arrows,
left/right (call routine with 0/1), Enter (call routine with itemOn, status 2 -> 1),
Backspace (prevMenu), alphaKey jump.
1. Port it into m_menu.js; delete the local M_Responder stub in d_main.js and import the
   real one.
2. Test: with the menu closed, M_Responder({type: ev_keydown, data1: KEY_ESCAPE})
   returns true and opens it; KEY_DOWNARROW moves itemOn from 0 to 1.
DONE marker: M16l.

### M16m — menu actions + new game
C: m_menu.c 811-848 (M_Sound, M_SfxVol, M_MusicVol), 873-917 (M_NewGame,
M_VerifyNightmare, M_ChooseSkill), 968-971 (M_Options), 1080-1126 (M_QuitResponse,
M_QuitDOOM, M_ChangeSensitivity), 1227-1248 (M_StartMessage, M_StopMessage);
g_game.c 1332-1358 (G_DeferedInitNew, G_DoNewGame).
1. Port them. M_QuitDOOM in this port: no quit — it calls M_ClearMenus() and
   D_StartTitle() (comment: a browser tab cannot quit). M_LoadGame / M_SaveGame /
   M_QuickSave / M_QuickLoad: `M_StartMessage('NOT AVAILABLE IN THIS PORT\n\n' +
   PRESSKEY, null, false)` (PRESSKEY from dstrings.js; grep). M_ChooseSkill (commercial:
   no episode menu) calls G_DeferedInitNew(choice, 1, 1).
2. G_DoNewGame: port without netgame lines; G_Ticker `case ga_newgame: G_DoNewGame();`.
3. Test: M_ChooseSkill(2) then G_Ticker(): S.gamestate === GS_LEVEL, S.gameskill === 2,
   S.gamemap === 1, menuactive === false.
DONE marker: M16m.

### M16n — main.js boot: ?warp / title loop
1. main.js: replace `G_InitNew(3, 1, 1)` with: read `?warp` and `?skill` from
   location.search; if warp is set, `G_InitNew(skill, 1, warp)` with skill clamped to
   0..4 (default 2); otherwise `D_StartTitle()`. initTestApi() stays after it; check
   that window.__doom.ready is still set in both paths (ready = WAD loaded; the title
   path has no level, so mapStats() may return null — guard it).
2. Find every browser-check helper or doc in game/tests and tools that opens the game
   URL (grep `index.html`): add `?warp=1&skill=3` there so the old checks still start in
   MAP01.
3. Test: node tests stay green (main.js is not imported by node tests; just run them).
DONE marker: M16n.

### M16o — browser checks T16a/T16b/T16c + M16 DONE
1. Server: python3 http.server on 127.0.0.1:8100 serving the repo root (start it only if
   `curl -s -o /dev/null -w "%{http_code}" http://localhost:8100/game/index.html` is not
   200). Use the test API window.__doom.
2. T16a: load game/index.html without `?warp`, screenshot (TITLEPIC), `press('Escape',1)`,
   screenshot (menu with M_DOOM), `press('Enter',1)` twice: skill menu, then the level
   (state().gamestate is GS_LEVEL). Shots: game/shots/M16-title.png, M16-menu.png.
3. T16b: with `?warp=1&skill=3`, trigger the exit as in T11d (grep PROGRESS.md for T11d
   for the exact steps), `runTics(200)`: screenshot shows the intermission with CWILV00
   and percentages. Shot: game/shots/M16-inter.png.
4. T16c: with `?warp=1&skill=3`, set player health to 1 through __doom (or teleport into
   a damaging sector), wait for death, `press('Space',1)`: level restarted, health 100.
5. Write `## M16o DONE`, then `## M16 DONE` in PROGRESS.md, and set the status-table row
   "M16" to done.
DONE marker: M16o.
