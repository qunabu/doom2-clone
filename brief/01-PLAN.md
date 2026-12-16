# 01 — PLAN: milestones M0..M17

Do the milestones in this order. Each milestone has: **Read** (brief files to read), **Port** (C files), **Steps** (numbered; do them in order), **Checks** (all must pass). Test details are in `07-TESTS.md`.

Paths: `$ROOT` = `doom2-clone/`. Run every command from `$ROOT`.
Server for browser checks (start once, keep running): `python3 -m http.server 8100` in `$ROOT`.
WAD path used in commands below: `$WAD` = the first file that exists of `wad/DOOM2.WAD`, `wad/doom2.wad`, `wad/freedoom2.wad`.

---

## M0 — Setup and facts

Read: 00-BRIEF, 05-MAP01.
Steps:
- M0.1 Run `bash tools/setup.sh`. It checks node, python3, git, clones the reference source and finds the WAD.
- M0.2 Run `node tools/test-wad-inspect.mjs`. Expected output: `OK`.
- M0.3 Run `node tools/wad-inspect.mjs $WAD`. Copy the output into `PROGRESS.md` under `## M0 facts`.
- M0.4 Run `node tools/wad-inspect.mjs $WAD --map MAP01` and copy the full output into `PROGRESS.md`. This is the list of things, specials and textures your engine must support.
- M0.5 Run `node tools/wad-inspect.mjs $WAD --map MAP01 --json > game/tests/map01-facts.json` (create `game/tests/` first).
Checks:
- `ls references/DOOM/linuxdoom-1.10/r_bsp.c` exists.
- `game/tests/map01-facts.json` exists and contains `"map": "MAP01"`.

## M1 — Page skeleton and WAD loader

Read: 00-BRIEF sections 4-6, 02-WAD-FORMAT sections 1-2, 03-PORTING-RULES sections 1-7.
Port: w_wad.c.
Steps:
- M1.1 Create `game/index.html`: `<canvas id="screen" width="320" height="200" tabindex="0">`, `<p id="error" hidden>`, `<script type="module" src="src/main.js">`. Create `game/style.css`: body black, margin 0, canvas centered, `width: 960px; height: 720px; image-rendering: pixelated; cursor: none`.
- M1.2 Create `game/src/w_wad.js`: `W_InitFile(arrayBuffer)`, `W_CheckNumForName(name)` (search from last lump), `W_GetNumForName(name)` (throws `Error('W_GetNumForName: <name> not found')`), `W_LumpLength(lump)`, `W_CacheLumpNum(lump)` (returns `Uint8Array` view, no copy), `W_CacheLumpName(name)`, `W_LumpName(lump)`, `W_NumLumps()`.
- M1.3 Create `game/src/main.js`: tries the 3 WAD URLs from 00-BRIEF section 6, calls `W_InitFile`, then `console.log('WAD loaded', W_NumLumps())`. On failure shows `#error`.
- M1.4 Create `game/tests/w_wad.test.mjs` (node): reads `$WAD` with `fs`, calls `W_InitFile`, asserts `W_CheckNumForName('MAP01') >= 0`, `W_LumpLength(W_GetNumForName('PLAYPAL')) === 10752`, `W_LumpLength(W_GetNumForName('COLORMAP')) === 8704`.
Checks:
- `node --test game/tests/*.test.mjs` passes.
- Browser: open the game URL, console shows `WAD loaded <n>` with n equal to `numlumps` from M0.3, no errors.

## M2 — Generated data: tables, info, random

Read: 03-PORTING-RULES sections 2-6.
Steps:
- M2.1 Create `tools/extract-tables.mjs`: parses `references/DOOM/linuxdoom-1.10/tables.c`, finds arrays `finetangent`, `finesine`, `tantoangle` (numbers in decimal or hex `0x...`, comma separated, inside `{ }`), writes `game/src/gen/tables.js` exporting `finetangent` (Int32Array 4096), `finesine` (Int32Array 10240), `tantoangle` (Uint32Array 2049), `finecosine = finesine.subarray(2048)`. The script prints the three lengths.
- M2.2 Create `tools/extract-random.mjs`: parses `rndtable` (256 numbers) from `m_random.c`, writes `game/src/gen/rndtable.js`.
- M2.3 Create `tools/extract-info.mjs`: parses `info.c` and `info.h` and writes `game/src/gen/info.js` with:
  - `spritenames`: array of 4-letter strings from `sprnames[]` in order.
  - `SPR_*` constants (index in sprnames) and `S_*` state constants and `MT_*` mobjtype constants, numbered exactly like the enums in info.h.
  - `states`: array of `{ sprite, frame, tics, action, nextstate, misc1, misc2 }` from `state_t states[NUMSTATES]`. `action` is the action function NAME as a string (e.g. `"A_Chase"`) or `null`. Frame values keep the `32768` (FF_FULLBRIGHT) bit.
  - `mobjinfo`: array of objects with the 23 fields in the order of `mobjinfo_t` in info.h (`doomednum, spawnstate, spawnhealth, seestate, seesound, reactiontime, attacksound, painstate, painchance, painsound, meleestate, missilestate, deathstate, xdeathstate, deathsound, speed, radius, height, mass, damage, activesound, flags, raisestate`). Resolve `S_*`, `MT_*`, `sfx_*`, `MF_*` names and `*FRACUNIT` expressions to numbers.
  - The script prints `states: N, mobjinfo: M` and fails if N != NUMSTATES or M != NUMMOBJTYPES from info.h.
- M2.4 Create `tools/extract-sounds.mjs`: parses `S_sfx[]` and `S_music[]` from `sounds.c` and `sfxenum_t` / `musicenum_t` from `sounds.h`, writes `game/src/gen/sounds.js` (`sfx_*` constants, `S_sfx` array of `{ name, singularity, priority, link, pitch, volume }`, `mus_*` constants, `S_music` array of names).
- M2.5 Create `game/src/m_fixed.js` (exact code in 03-PORTING-RULES section 3) and `game/src/m_random.js` (`P_Random`, `M_Random`, `M_ClearRandom`, indexes `prndindex`, `rndindex` exactly as m_random.c).
- M2.6 Action names -> functions: in `p_mobj.js` / `p_pspr.js` (later milestones) build `const ACTIONS = { A_Chase, A_Look, ... }` and resolve `states[i].action` strings to functions once at startup. Until those milestones exist, a missing action is skipped with `console.warn` once per name.
Checks:
- `node tools/extract-tables.mjs` prints `finetangent 4096 finesine 10240 tantoangle 2049`.
- `node tools/extract-info.mjs` prints the counts and exits with 0.
- `node --test game/tests/*.test.mjs` passes, including `fixed.test.mjs`, `tables.test.mjs`, `random.test.mjs` from 07-TESTS section 2.

## M3 — Palette, patches, title screen

Read: 02-WAD-FORMAT section 4, 03-PORTING-RULES section 7 (i_video).
Port: v_video.c (V_DrawPatch, V_DrawPatchDirect, V_DrawPatchFlipped, V_CopyRect), i_video replacement.
Steps:
- M3.1 Create `game/src/i_video.js` exactly as 03-PORTING-RULES section 7.
- M3.2 Create `game/src/v_video.js`: `V_DrawPatch(x, y, scrn, patchBytes)` reads the picture format (subtract leftoffset/topoffset), clips to 320x200, writes only post pixels.
- M3.3 In `main.js`: `I_InitGraphics()`, `I_SetPalette(W_CacheLumpName('PLAYPAL').subarray(0, 768))`, `V_DrawPatch(0, 0, 0, W_CacheLumpName('TITLEPIC'))`, `I_FinishUpdate()`.
Checks:
- Screenshot `game/shots/M03-titlepic.png` shows the Doom II (or Freedoom) title picture filling the canvas, correct colors (not blue-tinted: if red and blue are swapped, fix pal32 byte order).
- `grep -rnE "fillRect|fillText|strokeRect|arc\(|lineTo|Gradient" game/src` returns nothing.

## M4 — Textures, flats, sprites (r_data, r_things init)

Read: 02-WAD-FORMAT section 4, 03-PORTING-RULES section 9.
Port: r_data.c (R_InitData, R_InitTextures (with section 9 rule), R_InitFlats, R_InitSpriteLumps, R_InitColormaps, R_TextureNumForName, R_CheckTextureNumForName, R_FlatNumForName, R_PrecacheLevel = no-op), r_things.c R_InitSprites / R_InitSpriteDefs / R_InstallSpriteLump, r_sky.c R_InitSkyMap.
Steps:
- M4.1 Port the functions above into `r_data.js`, `r_things.js`, `r_sky.js`.
- M4.2 Create `game/viewer.html` + `game/src/viewer.js` (debug tool, allowed): query `?tex=NAME` draws that texture at (0,0) into the framebuffer, `?flat=NAME` draws a flat tiled, `?sprite=TROOA1` draws that sprite lump. Uses only framebuffer + I_FinishUpdate.
Checks:
- `node --test game/tests/*.test.mjs` passes `r_data.test.mjs` (07-TESTS section 2).
- Screenshots: `viewer.html?tex=<first texture from map01-facts.json wallTextures>`, `viewer.html?flat=<first flat>`, `viewer.html?sprite=POSSA1` saved as `game/shots/M04-*.png`. Each shows a real image, no garbage stripes.

## M5 — Map loading (p_setup)

Read: 02-WAD-FORMAT section 3, 05-MAP01.
Port: p_setup.c (P_LoadVertexes, P_LoadSectors, P_LoadSideDefs, P_LoadLineDefs, P_LoadSubsectors, P_LoadNodes, P_LoadSegs, P_LoadBlockMap, P_LoadReject (inline), P_GroupLines, P_SetupLevel without P_LoadThings spawning yet), r_main.c R_PointInSubsector, r_main.c R_PointOnSide, p_maputl.c P_PointOnLineSide, P_BoxOnLineSide.
Steps:
- M5.1 Port the functions. Keep `P_LoadThings` but only store mapthings in `S.mapthings` for now.
- M5.2 Expose `window.__doom = { mapStats() }` returning counts of vertexes, lines, sides, sectors, segs, subsectors, nodes, things.
Checks:
- `mapStats()` equals the `counts` in `game/tests/map01-facts.json` (07-TESTS section 3, test T5).
- `R_PointInSubsector(p1.x<<16, p1.y<<16).sector.index` equals `player1Start.sector` from the facts file.

## M6 — Renderer: walls

Read: 03-PORTING-RULES sections 8-10.
Port: r_main.c (R_Init, R_InitPointToAngle (not needed: use tables), R_InitTables, R_InitTextureMapping, R_InitLightTables, R_ExecuteSetViewSize with screenblocks 10, R_SetupFrame, R_RenderPlayerView, R_PointToAngle, R_PointToAngle2, R_PointToDist, R_ScaleFromGlobalAngle), r_bsp.c (all), r_segs.c (all), r_draw.c R_DrawColumn, r_plane.c R_ClearPlanes / R_FindPlane / R_CheckPlane (storage only, no drawing yet).
Steps:
- M6.1 Port the files. Set `screenblocks = 10`, `detailLevel = 0` (high detail). View window: 320x168, status bar area 32 px below (left black until M12).
- M6.2 Create a temporary camera in `main.js` behind `?cam=1`: put a fake player mobj at player 1 start (x, y, angle, z = floor + 41 * FRACUNIT) and call `R_RenderPlayerView` every frame.
Checks:
- Screenshot `game/shots/M06-walls.png` at player 1 start: textured walls with correct perspective; floors/ceilings still empty (index 0) — that is expected.
- No exception in console during 10 seconds.

## M7 — Renderer: floors, ceilings, sky

Port: r_plane.c (all: R_InitPlanes, R_MapPlane, R_MakeSpans, R_DrawPlanes), r_draw.c R_DrawSpan, r_sky.c (sky drawn in R_DrawPlanes with `skytexture`, `skytexturemid = 100*FRACUNIT`, colormap 0).
Checks:
- Screenshot `game/shots/M07-planes.png`: floors and ceilings textured with flats, sky visible where MAP01 has F_SKY1 (usesSky in facts).
- Visplane count printed in console with `?debug=1` stays below 1024.

## M8 — Renderer: sprites and masked walls

Port: r_things.c (R_ClearSprites, R_AddSprites, R_ProjectSprite, R_DrawVisSprite, R_SortVisSprites, R_DrawSprite, R_DrawMasked, R_DrawPlayerSprites, R_DrawMaskedColumn), r_segs.c R_RenderMaskedSegRange, r_draw.c R_DrawFuzzColumn, R_DrawTranslatedColumn.
Steps:
- M8.1 Port. For now spawn static "display mobjs" for every mapthing (type -> mobjinfo by doomednum, state = spawnstate, sprite/frame from states) so sprites show without AI.
Checks:
- Screenshot `game/shots/M08-sprites.png`: monsters and items standing at their positions, correct rotation (front-facing sprite when the monster faces the camera), correctly clipped behind walls.

## M9 — Lighting

Port: r_main.c R_InitLightTables, `scalelight`, `zlight`, `extralight`, `fixedcolormap`; r_segs/r_plane/r_things light selection (already ported code paths, now verify).
Checks:
- Screenshot `game/shots/M09-light.png`: distant walls darker than near walls, dark sectors darker (compare lightLevels in facts).
- `?debug=1&fullbright=1` sets `fixedcolormap = 0` (debug only).

## M10 — Player, input, movement, collision

Read: 03-PORTING-RULES section 7 (input, loop), 04-GAMEPLAY.
Port: p_mobj.c (P_SpawnMobj, P_RemoveMobj, P_SetMobjState, P_XYMovement, P_ZMovement, P_MobjThinker, P_SpawnPlayer, P_SpawnMapThing), p_tick.c (thinker list, P_Ticker), p_user.c (all), p_map.c (all), p_maputl.c (all), g_game.c G_BuildTiccmd / G_Ticker (GS_LEVEL only) / G_InitNew / G_DoLoadLevel / G_PlayerReborn, d_main.c D_PostEvent / D_ProcessEvents / D_Display (level view only), i_input.js, i_system.js.
Steps:
- M10.1 Replace the M6 temporary camera with the real player (consoleplayer 0, skill from menu later; for now `sk_medium` = 2).
- M10.2 Main loop per 03-PORTING-RULES section 7.
- M10.3 Expose the test API from 07-TESTS section 1.
Checks (07-TESTS section 3): T10a arrows turn, T10b forward moves, T10c walls block, T10d stairs up to 24 units are climbed, T10e speed: on a flat floor, holding forward for 35 tics moves 190..240 units without run and 380..470 units with run (model: thrust forwardmove*2048 per tic, friction 0xE800; walk terminal speed 8.33 units/tic, run 16.67), T10f view bob visible.
- Manual check by the user: real keyboard arrows and mouse in Chrome turn the view.

## M11 — Map specials: doors, lifts, floors, switches, lights, exit

Read: 05-MAP01 section 3.
Port: p_spec.c (all: P_InitPicAnims with animdefs, P_UpdateSpecials, P_CrossSpecialLine, P_ShootSpecialLine, P_PlayerInSpecialSector, P_SpawnSpecials, helpers getNextSector, P_FindLowestFloorSurrounding ...), p_doors.c, p_plats.c, p_floor.c, p_ceilng.c, p_lights.c, p_switch.c (P_InitSwitchList with `episode = 3` for commercial, P_ChangeSwitchTexture, P_UseSpecialLine), p_telept.c, p_map.c P_UseLines (if not done).
Checks:
- Every linedef special number in `linedefSpecials` of map01-facts.json has a `case` in P_CrossSpecialLine, P_UseSpecialLine or P_ShootSpecialLine (test T11a greps for it).
- T11b: a door opens when the player presses use in front of it (pick the first linedef with special 1, 26-28, 31-34, 117, 118 from the map), screenshot before/after.
- T11c: animated flats animate (NUKAGE1..3 or the animated textures present in MAP01).
- T11d: the exit (special 11, 51, 52 or 124) sets `gameaction = ga_completed`.

## M12 — Status bar, HUD messages, palette effects

Port: st_lib.c, st_stuff.c (all except cheats: cheats optional), hu_lib.c, hu_stuff.c (messages only, no chat).
Checks:
- Screenshot `game/shots/M12-statusbar.png`: STBAR with ammo, health %, armor %, face (STF*), arms panel (Doom II shows ARMS), keys.
- Picking up an item shows its message ("Picked up a clip." / dstrings) in the top-left HU font and flashes the yellow palette.

## M13 — Weapons and pickups

Port: p_pspr.c (all), p_inter.c (all), d_items.c (weaponinfo), p_map.c P_LineAttack / P_AimLineAttack / P_RadiusAttack (if not done), p_mobj.c P_SpawnPuff / P_SpawnBlood / P_SpawnMissile / P_SpawnPlayerMissile.
Checks:
- T13a: pistol fires on Ctrl and on left mouse, PISG frames animate, ammo goes down by 1 per shot.
- T13b: weapon switching with 1-7 (only owned weapons).
- T13c: walking over a map-placed clip (type 2007) adds 10 bullets on skill 3 (p_inter.c P_GiveAmmo: clipammo[am_clip] = 10; a clip dropped by a dead zombieman (MF_DROPPED) gives half = 5).

## M14 — Monsters

Port: p_enemy.c (all), p_sight.c (all), p_mobj.c rest (P_SpawnMapThing with skill flags and `MF_COUNTKILL` counters), p_inter.c P_DamageMobj / P_KillMobj.
Checks:
- T14a: on skill 3 the number of spawned monsters equals the facts count for skill 3 among monster types.
- T14b: a zombieman sees the player, walks (A_Chase), shoots (A_PosAttack), the player loses health.
- T14c: shooting a zombieman 3-6 times with the pistol kills it (spawnhealth 20, pistol 5-15), it plays its death frames and drops a clip.

## M15 — Sound effects

Read: 03-PORTING-RULES section 7 (i_sound).
Port: s_sound.c (S_Init, S_Start, S_StartSound, S_StartSoundAtVolume, S_StopSound, S_UpdateSounds, S_AdjustSoundParams, S_getChannel), sounds.c (generated in M2).
Checks:
- T15a: firing the pistol creates an AudioBufferSourceNode for `DSPISTOL` (test API `__doom.soundLog` lists the last 20 sfx names).
- T15b: a sound to the left of the player has pan < 0.

## M16 — Menus, title loop, intermission, game flow

Port: m_menu.c (main menu, new game -> skill menu (Doom II has no episode menu), options: sfx/music volume and mouse sensitivity only, Quit Game -> back to the title loop (a browser tab cannot quit). Load Game and Save Game stay visible in the menu but do nothing: selecting them shows the HU message `NOT AVAILABLE IN THIS PORT` drawn with the STCFN font), d_main.c D_PageTicker / D_DoAdvanceDemo (pages only: TITLEPIC, CREDIT; no demos), wi_stuff.c (commercial intermission: INTERPIC, stats, "entering" next map), g_game.c G_ExitLevel / G_DoCompleted / G_WorldDone / G_DoWorldDone / player death and G_DoReborn (single player: restart level).
Steps:
- M16.1 Port the files above.
- M16.2 URL parameters: `?warp=1&skill=N` (N = 0..4) skips the title and menu and starts MAP01 on skill N. Without `?warp` the game starts at the title loop. Before M16 the game always starts MAP01 on skill 2.
Checks:
- T16a: start -> TITLEPIC, Esc/Enter opens menu (M_DOOM logo, skull cursor), New Game -> skill -> MAP01 starts.
- T16b: exit switch -> intermission with kills/items/secrets % -> MAP02 loads (or back to title if the WAD has no MAP02).
- T16c: player death -> press use -> level restarts.

## M17 — Music (optional, do last)

Port: none (new code). MUS parser + Web Audio synthesis.
Steps: see `06-ASSETS.md` section 5.
Checks: MAP01 plays `D_RUNNIN` in a loop; volume follows the menu music slider; no clicks or errors.

## M18 — Final acceptance

Run every check in `07-TESTS.md` section 4 (final run). Write the result table into `PROGRESS.md`.
