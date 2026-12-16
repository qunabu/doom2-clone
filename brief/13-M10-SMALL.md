# 13 — M10 split into small tasks

M10 (player, input, movement, collision) spans eight C files and was too large for one
worker: the first run made no progress and wrote nothing. Do these eleven tasks instead,
one per worker, in order. Each has its own DONE marker. They form a dependency chain — do
them in order.

## Rules for every small task

- Read PROGRESS.md only with `grep -nE "^## M10|^### M10|^BLOCKED" PROGRESS.md`; do not read
  the whole file.
- Do not read 00-BRIEF.md or other brief files. The facts below are enough. If you need a
  porting rule, read only that section of brief/03-PORTING-RULES.md (grep for its heading).
- Do not read whole C files. Read ONLY the line ranges given for your task (read_file with
  offset and limit), each exactly once. All C files are in references/DOOM/linuxdoom-1.10/.
- Do not read whole JS files over 200 lines. Use grep_search to find the export you need.
- Read every line range your task lists, THEN write all of your task's functions, THEN run
  `node --test game/tests/*.test.mjs`. Do not read any file not listed. If you notice you
  are about to repeat a tool call you already made, stop and write what you have.
- Log the steps, the test command and its output in PROGRESS.md under "## M10", and finish
  with "## <marker> DONE" (for example "## M10c DONE").
- When M10k is done, also write the line "## M10 DONE" and set the M10 status row to done.

## Facts already established (do not look them up again)

Existing JS (from M0-M9):

- `S` in game/src/doomstat.js holds globals written by more than one file (renderer state:
  viewx/viewy/viewz/viewangle, dc_* column state, walllights, etc.). Add the M10 game globals
  here as needed (gamestate, gametic, gameaction, etc.) following the same conventions.
- r_main.js exports R_SetupFrame(player), R_RenderPlayerView(player), R_Init,
  R_ExecuteSetViewSize, R_PointInSubsector, viewwidth/viewheight/centerx/centery, and the
  colfunc family. R_SetupFrame reads player.mo.x/mo.y/mo.angle, player.viewz,
  player.extralight, player.fixedcolormap and writes S.viewx/viewy/viewz/viewangle.
- p_setup.js: P_SetupLevel(ep, map, playermask, skill) loads MAP01 geometry and fills
  mapthings[] of `{ x, y, angle, type, options }` (raw int16; x/y map units, angle degrees).
  It does NOT spawn anything. new_sector_t() has `thinglist: null`. Exports numvertexes,
  numlines, numsides, numsectors, numsegs, numsubsectors, numnodes, mapthings.
- p_display.js: P_SpawnDisplayMobjs() (M8 stopgap) spawns static display mobjs into
  sector.thinglist. M10 replaces this with real mobjs (task M10f); p_display.js and its test
  T8a stay in place and keep passing (the test calls P_SpawnDisplayMobjs directly).
- gen/info.js: `mobjinfo` array of `{ doomednum, spawnstate, spawnhealth, seestate, ...,
  flags, raisestate }` and `states` array of `{ sprite, frame, tics, action, nextstate,
  misc1, misc2 }`. `action` is the action function NAME as a string (e.g. "A_Chase") or null.
  MT_* and S_* constants are in the same file.
- m_fixed.js: FRACUNIT, FixedMul, FixedDiv, etc. m_random.js: P_Random, M_Random.
- testapi.js: initTestApi() sets window.__doom.mapStats() only. M10k adds the rest.
- main.js: loads the WAD, calls R_InitData + P_SetupLevel + initTestApi, then either the
  `?cam=1` temporary camera (fake player at player 1 start, R_RenderPlayerView each frame)
  or the title screen. M10j replaces the temporary camera with the real player + main loop.

C struct locations (read these ranges once):

- mobj_t: p_mobj.h lines 207-286.
- player_t: d_player.h lines 83-166.
- thinker_t: d_think.h lines 64-70.
- ticcmd_t: d_ticcmd.h (the struct ending at line 44).
- state_t: already generated as `states` in gen/info.js (do not re-port).

Dependency graph (what each movement function calls — port the callee or stub it):

- P_XYMovement (p_mobj.c:114) calls P_TryMove, P_SlideMove, P_ZMovement, P_SetMobjState,
  P_RemoveMobj, P_ExplodeMissile.
- P_ZMovement (p_mobj.c:246) calls P_AproxDistance, P_NightmareRespawn, P_ExplodeMissile.
- P_TryMove (p_map.c:451) calls P_CheckPosition.
- P_SlideMove (p_map.c:695) calls P_HitSlideLine, P_LineAttack, P_PathTraverse, P_TryMove.
- P_CheckPosition (p_map.c:375) calls P_BlockLinesIterator, P_BlockThingsIterator.
- PIT_CheckThing (p_map.c:252) calls P_BlockLinesIterator, P_BlockThingsIterator,
  P_CheckPosition, P_CrossSpecialLine, P_DamageMobj, P_PointOnLineSide, P_Random,
  P_SetMobjState, P_SetThingPosition, P_ThingHeightClip, P_TouchSpecialThing, P_TryMove,
  P_UnsetThingPosition.
- P_PlayerThink (p_user.c:236) calls P_CalcHeight, P_DeathThink, P_MovePlayer,
  P_MovePsprites, P_PlayerInSpecialSector, P_UseLines.

Deferred — create these as empty exported stubs marked "// TODO M11" or "// TODO M13" and
do NOT port them in M10: P_ExplodeMissile, P_DamageMobj, P_MovePsprites (M13);
P_CrossSpecialLine, P_TouchSpecialThing, P_PlayerInSpecialSector, P_UseSpecialLine,
P_UseLines (M11). P_LineAttack (M13) is only reached by P_SlideMove on a missile hit — stub it.

Pointer / state decisions (follow these exactly):

- mobj_t and player_t are plain objects created by factory functions (new_mobj_t,
  new_player_t). Cross-file mobj pointers are object references (JS), not offsets.
- thinkers: a linked list via `prev`/`next` object references; P_Ticker iterates it.
- players[] lives in g_game.js as a module-level array, exported. consoleplayer is an index.
- state.action is a STRING in states[]. P_MobjThinker / P_SetMobjState must resolve it:
  build `const ACTIONS = {}` (empty for M10) and resolve lazily; a missing action is skipped
  with `console.warn` once per name (plan M2.6). Do not crash on a string action.
- The main loop and input follow brief/03-PORTING-RULES.md section 7 exactly: i_input.js key
  map and event_t shape, i_system.js I_StartLoop accumulator (TIC_MS = 1000/35, max 8 tics),
  and the per-tic order D_ProcessEvents -> G_BuildTiccmd -> M_Ticker -> G_Ticker -> gametic++.
- The test API follows brief/07-TESTS.md section 1 (state/press/runTics/teleport/mobjs/pause/
  ready). Tests call pause(true) first, then press/runTics.

## Task M10a — mobj core (marker: M10a)

Create game/src/p_mobj.js. Port from p_mobj.h lines 207-286 the mobj_t fields as a
new_mobj_t() factory, and from p_mobj.c: P_SetMobjState (54-89), P_NightmareRespawn
(357-414), P_SpawnMobj (478-545), P_RemoveMobj (546-577).
Test (game/tests/p_mobj.test.mjs): P_SpawnMobj at a fixed x/y/z returns a mobj with the
right type/info; P_SetMobjState(mo, spawnstate) sets mo.state; P_RemoveMobj removes it from
the sector thinglist and the thinkers.

## Task M10b — thinkers (marker: M10b)

Create game/src/p_tick.js. Port from p_tick.c: P_InitThinkers (53-64), P_AddThinker (65-79),
P_RemoveThinker (80-91), P_AllocateThinker (92-100), P_RunThinkers (101-129), P_Ticker
(130-158). thinker_t is d_think.h lines 64-70.
Test (add to game/tests/p_mobj.test.mjs): P_AddThinker then P_RunThinkers calls the thinker's
function once; P_RemoveThinker during iteration is safe.

## Task M10c — map utilities (marker: M10c)

Extend game/src/p_maputl.js (it already has P_PointOnLineSide, P_BoxOnLineSide from M5).
Port from p_maputl.c: P_AproxDistance (49-64), P_MakeDivline (211-229), P_InterceptVector
(231-299), P_LineOpening (300-346), P_UnsetThingPosition (347-395), P_SetThingPosition
(396-471), P_BlockLinesIterator (472-512), P_BlockThingsIterator (513-561),
PIT_AddLineIntercepts (562-615), PIT_AddThingIntercepts (616-682), P_TraverseIntercepts
(683-742), P_PathTraverse (743-883).
Test (game/tests/p_maputl.test.mjs): after loading MAP01, P_AproxDistance(0, 3*FRACUNIT,
4*FRACUNIT, 0) === 5*FRACUNIT; P_PathTraverse over a small box returns true for a line it
crosses; P_SetThingPosition/P_UnsetThingPosition update the sector thinglist.

## Task M10d — collision (marker: M10d)

Create game/src/p_map.js. Port from p_map.c: PIT_StompThing (81-188), PIT_CheckLine
(189-251), PIT_CheckThing (252-529), P_CheckPosition (375-462), P_ThingHeightClip
(530-583), P_HitSlideLine (584-635), PTR_SlideTraverse (636-694), P_SlideMove (695-815),
P_TryMove (451-529 — note it overlaps the P_CheckPosition range; read 375-529 once).
Create the deferred stubs listed above (P_ExplodeMissile, P_DamageMobj, P_LineAttack in
p_mobj.js or p_map.js; P_CrossSpecialLine, P_TouchSpecialThing in p_spec.js stub file or
p_map.js — put each stub where its caller imports it).
Test (game/tests/p_map.test.mjs): after loading MAP01 and spawning a player mobj at player 1
start, P_TryMove into a solid wall returns false; P_TryMove into open space returns true.

## Task M10e — movement (marker: M10e)

Add to game/src/p_mobj.js. Port from p_mobj.c: P_XYMovement (114-245), P_ZMovement
(246-356), P_MobjThinker (415-545). Build the empty ACTIONS map and lazy action resolution
with warn-once (see facts). P_MobjThinker calls the state action if present.
Test (add to game/tests/p_mobj.test.mjs): a mobj with momx/momy set, after P_XYMovement +
P_ZMovement, has moved; P_MobjThinker on a mobj in a looping state advances its state.

## Task M10f — player spawn (marker: M10f)

Add to game/src/p_mobj.js. Port from p_mobj.h lines 83-166 the player_t fields as a
new_player_t() factory (only the fields M10 needs: tics, viewpoint, viewheight,
deltaheight, viewpointheight, fixedcolormap, colormaps, thinglist, mo, playerstate, refire,
attackdown, usedown, cmd, damagecount, bonuscount, drawplayer, message, lastmessage, cheats,
killcount, itemcount, secretcount, damagearea, damageasset, extralight, bob, readyweapon,
pendingweapon, owner). Port from p_mobj.c: P_SpawnPlayer (642-707), P_SpawnMapThing
(708-867, basic version: spawn a mobj for every mapthing whose type has a mobjinfo, handle
player starts via P_SpawnPlayer; NO skill flags — those are M14).
In main.js, replace the P_SpawnDisplayMobjs() call (in the ?cam=1 branch) with a loop that
calls P_SpawnMapThing(mt) for each mapthing. Keep p_display.js untouched.
Test (add to game/tests/p_mobj.test.mjs): after P_SetupLevel + P_SpawnMapThing for all
mapthings, a player mobj exists at the player 1 start and monster/item mobjs exist for the
mapthing types that have mobjinfo.

## Task M10g — player think (marker: M10g)

Create game/src/p_user.js. Port from p_user.c: P_CalcHeight (77-147), P_MovePlayer (148-181),
P_DeathThink (182-235), P_PlayerThink (236-386). Stub P_MovePsprites (M13),
P_PlayerInSpecialSector and P_UseLines (M11) at their call sites or as imports.
Test (game/tests/p_user.test.mjs): P_CalcHeight on a player standing on a flat floor sets
viewheight/viewpoint to eye height; P_PlayerThink with a forward ticcmd moves the player.

## Task M10h — input and ticcmd (marker: M10h)

Create game/src/i_input.js and game/src/i_system.js exactly per brief/03-PORTING-RULES.md
section 7 (read lines 118-165). Create game/src/g_game.js with G_BuildTiccmd from g_game.c
lines 237-444 (it reads the event queue and the key state; forwardmove/angledelta from the
arrow keys, run from ShiftLeft). Add the game globals to S (gamestate, gametic, gameaction,
etc.) as G_BuildTiccmd and the loop need them.
Test (game/tests/g_game.test.mjs): after posting a KEY_UPARROW event, G_BuildTiccmd produces
a cmd with forwardmove > 0; a KEY_RIGHTARROW event produces angledelta > 0.

## Task M10i — game flow (marker: M10i)

Add to game/src/g_game.js. Port from g_game.c: G_DoLoadLevel (445-503), G_InitNew
(1324-1344), G_Ticker (605-760, GS_LEVEL only: call P_Ticker, handle gameaction ga_
nothings for M10), G_PlayerReborn (800-896). G_InitNew sets gamestate = GS_LEVEL and calls
G_DoLoadLevel.
Test (add to game/tests/g_game.test.mjs): G_InitNew(skill, 0, 0) loads MAP01 and sets
gamestate to GS_LEVEL with a live player.

## Task M10j — event loop, main loop, real player (marker: M10j)

Create game/src/d_main.js. Port from d_main.c: D_PostEvent (150-160), D_ProcessEvents
(161-192), D_Display (193-353, level view only: call R_RenderPlayerView(players[consoleplayer].mo-as-player);
skip the wipe / page drawing). Wire the main loop per 03-PORTING-RULES section 7: i_system.js
I_StartLoop with runOneTic = D_ProcessEvents -> G_BuildTiccmd -> M_Ticker -> G_Ticker ->
gametic++ and display = D_Display.
In main.js, replace the ?cam=1 temporary camera: after G_InitNew, start the real loop with
the real player (consoleplayer 0). Remove the fake-player camera code. Keep ?debug=1.
Extend testapi.js (07-TESTS section 1): add ready, state(), press(code, tics), runTics(n),
teleport(x, y, angleDeg), mobjs(typeName), pause(on). state() reads players[consoleplayer].
Test: the page loads MAP01, __doom.ready is true, state().player.x/y equals player1Start,
and no console exception for 10 seconds.

## Task M10k — T10 browser checks (marker: M10)

Run the M10 checks from brief/07-TESTS.md section 3 (read lines 38-73): T10z (state after
load), T10a/T10a2 (arrows turn), T10b (forward moves), T10c (walls block), T10d (stairs
climbed), T10e (speed 190-240 walk / 380-470 run), T10f (view bob). Serve the repo root over
HTTP if nothing listens on port 8100 (`python3 -m http.server 8100`, background). Use
chrome-devtools MCP: navigate to the game URL, wait for __doom.ready, call __doom.pause(true),
then drive press/runTics/teleport and read state(). Write the results into PROGRESS.md.
When all T10 checks pass, write "## M10 DONE" and set the M10 status row to done.