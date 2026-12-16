# 14 — M11 split into small tasks

M11 (map specials) covers nine C files, about 5000 lines. Two full runs and two planning
runs ended in LOOP_DETECTED. Do these fifteen tasks instead, one per worker run, in order.
Each one has its own DONE marker.

## Rules for every small task

- Read PROGRESS.md only with `grep -nE "^## M11|^BLOCKED" PROGRESS.md`. Do not read the
  whole file.
- Do not read 00-BRIEF.md, 01-PLAN.md or other brief files. The facts below are enough. If
  you need a porting rule, grep brief/03-PORTING-RULES.md for that one heading and read
  only that section.
- C files are in references/DOOM/linuxdoom-1.10/. Read ONLY the line ranges your task
  lists (read_file with offset and limit), each range exactly once. Never read a whole C
  file unless the task says "whole file".
- Do not read whole JS files over 200 lines. Use grep_search to find what you need.
- Order of work: read the listed ranges, then by your 8th tool call at the latest start
  writing the code, then add ONE test, then run `node --test game/tests/*.test.mjs`.
- If you are about to repeat a tool call you already made (same file, same range, same
  grep), do not. Write what you have instead. Repeating calls is what killed the earlier
  runs.
- Sound calls: do not port them. Leave `// TODO sound: S_StartSound(...)` at the spot.
- Log the steps, the test command and its result in PROGRESS.md under a heading
  `## M11x — <title>`, and finish with the line `## M11x DONE` (x = your task letter).

## Facts already established (do not look them up again)

Existing JS in game/src:

- `S` (doomstat.js) holds globals written by more than one file: S.leveltime, S.gameskill,
  S.gamemap, S.gamestate, S.gameaction (ga_completed = 7 is exported by g_game.js),
  S.itemrespawnque / itemrespawntime / iquehead / iquetail. Add new shared globals to S
  the same way (with a one-line comment naming the C files that write them).
- p_tick.js: `P_AddThinker(t)`, `P_RemoveThinker(t)` (sets t.function = -1),
  `thinkerlist`. A thinker is a plain object; P_RunThinkers calls `t.function(t)`. A C
  `thinker.function.acp1 = (actionf_p1) T_VerticalDoor` becomes `t.function = T_VerticalDoor`.
  A removed thinker has `function === -1`. P_Ticker has a `// TODO M11` where
  P_UpdateSpecials() and P_RespawnSpecials() go.
- p_setup.js exports `sectors, numsectors, lines, numlines, sides, numsides`.
  - sector: floorheight, ceilingheight (fixed_t), floorpic, ceilingpic (flat numbers),
    lightlevel, special, tag, soundorg {x,y,z}, specialdata (null or a thinker),
    linecount, lines (array of line objects), thinglist, index.
  - line: v1, v2, dx, dy, flags, special, tag, sidenum [front, back] (-1 = none), bbox,
    frontsector, backsector, specialdata.
  - side: textureoffset, rowoffset, toptexture, bottomtexture, midtexture, sector.
  - C `&lines[i]` is `lines[i]`; C `line - lines` is `lines.indexOf(line)`.
  - p_setup.js exports ML_TWOSIDED, ML_SECRET etc.
- r_data.js exports `R_FlatNumForName, R_TextureNumForName, R_CheckTextureNumForName,
  flattranslation, texturetranslation, firstflat, numflats, numtextures`.
  flattranslation and texturetranslation are arrays indexed by number (C pointers).
- p_map.js exports `P_CheckPosition, P_TryMove, P_TeleportMove, P_ThingHeightClip,
  P_DamageMobj, tmfloorz, tmceilingz`, and a STUB `P_CrossSpecialLine(linenum, side,
  thing)` (about line 696, `// TODO M11`). The caller (P_TryMove) already passes the line
  index. P_UseLines, PTR_UseTraverse, P_ChangeSector and PIT_ChangeSector do NOT exist
  yet.
- p_maputl.js exports `P_PathTraverse, PT_ADDLINES, P_PointOnLineSide, P_LineOpening,
  openrange, opentop, openbottom, lowfloor, P_BlockThingsIterator, P_AproxDistance`.
- p_mobj.js exports `P_SpawnMobj, P_RemoveMobj, P_SetMobjState, MF_*` flags, `new_player_t`.
  The player object has `cards: [false,false,false]`, which is WRONG: C NUMCARDS is 6
  (it_bluecard, it_yellowcard, it_redcard, it_blueskull, it_yellowskull, it_redskull).
  Task M11e fixes it to 6 entries.
- gen/info.js exports MT_* constants (MT_TFOG = 39) and `mobjinfo`. gen/sounds.js has sfx_*.
- m_fixed.js: FRACBITS, FRACUNIT, FixedMul, FixedDiv. tables.js: ANG90 etc., FINEANGLES,
  ANGLETOFINESHIFT. m_random.js: P_Random.
- p_user.js has `// TODO M11: P_PlayerInSpecialSector` (about line 241) and
  `// TODO M11: P_UseLines` (about line 286).
- main.js calls R_Init() and then G_InitNew(3,1,1). C P_Init (p_setup.c 700-705) calls
  P_InitSwitchList() then P_InitPicAnims(). C P_SetupLevel calls P_SpawnSpecials() at its
  end (p_setup.c 682).
- Circular imports between p_spec.js and the other new files are fine (ES modules hoist
  function declarations), as long as nothing is CALLED at module load time.
- MAP01 uses these linedef specials (map01-facts.json): 11 (S1 exit), 19 (W1 floor lower),
  31 (D1 door open stay), 48 (scrolling wall), 63 (SR door), 90 (WR door), 97 (WR teleport),
  103 (S1 door), 117 (DR blazing door), 120 (WR blazing lift), 123 (SR blazing lift).
  Every case must be ported (all of C's cases, not only these).

New files: p_spec.js, p_lights.js, p_floor.js, p_doors.js, p_plats.js, p_ceilng.js,
p_switch.js, p_telept.js (one per C file, same function names). New tests go in
game/tests/p_spec.test.mjs (create it in M11a, append in later tasks).

## Tasks

### M11a — p_spec.js part 1: animations and helpers
Read p_spec.c lines 1-490. Port: anim_t / animdefs table, P_InitPicAnims, getSide,
getSector, twoSided, getNextSector, P_FindLowestFloorSurrounding,
P_FindHighestFloorSurrounding, P_FindNextHighestFloor, P_FindLowestCeilingSurrounding,
P_FindHighestCeilingSurrounding, P_FindSectorFromLineTag, P_FindMinSurroundingLight.
Export them all. Test: after loading MAP01 (copy the setup used by
game/tests/p_setup.test.mjs), P_FindSectorFromLineTag finds a sector for a tagged line.
DONE marker: M11a.

### M11b — p_lights.js
Read p_lights.c whole file (357 lines). Port all functions (T_FireFlicker,
P_SpawnFireFlicker, T_LightFlash, P_SpawnLightFlash, T_StrobeFlash, P_SpawnStrobeFlash,
EV_StartLightStrobing, EV_TurnTagLightsOff, EV_LightTurnOn, T_Glow, P_SpawnGlowingLight).
Test: P_SpawnGlowingLight on a sector, run its thinker 10 times, lightlevel changed.
DONE marker: M11b.

### M11c — plane mover + P_ChangeSector
Read p_floor.c lines 1-258 and p_map.c lines 1238-1339. Port T_MovePlane and T_MoveFloor
into p_floor.js. Port PIT_ChangeSector and P_ChangeSector into p_map.js (crushchange and
nofit are module lets in p_map.js). Test: T_MovePlane moving a floor up by 8 units
returns ok and changes floorheight. DONE marker: M11c.

### M11d — floors
Read p_floor.c lines 259-555. Port EV_DoFloor and EV_BuildStairs into p_floor.js.
Test: EV_DoFloor(line, lowerFloorToLowest) on a tagged MAP01 line creates a thinker in
sector.specialdata. DONE marker: M11d.

### M11e — doors part 1
Read p_doors.c lines 1-262. Port T_VerticalDoor and EV_DoLockedDoor into p_doors.js.
Also change `cards` in new_player_t (p_mobj.js) to 6 entries. Test: a door thinker
in state "opening" raises ceilingheight after a few calls. DONE marker: M11e.

### M11f — doors part 2
Read p_doors.c lines 263-565. Port EV_DoDoor, EV_VerticalDoor, P_SpawnDoorCloseIn30,
P_SpawnDoorRaiseIn5Mins. Skip the sliding doors (lines 566-764: not used by DOOM II).
Test: EV_VerticalDoor on the first MAP01 line with special 117 sets sector.specialdata.
DONE marker: M11f.

### M11g — plats
Read p_plats.c whole file (314 lines). Port into p_plats.js: activeplats (array of 30,
MAXPLATS), T_PlatRaise, EV_DoPlat, P_ActivateInStasis, EV_StopPlat, P_AddActivePlat,
P_RemoveActivePlat. Test: EV_DoPlat(line, blazeDWUS, 0) on the special-120 line's tag
starts a plat. DONE marker: M11g.

### M11h — ceilings
Read p_ceilng.c whole file (335 lines). Port into p_ceilng.js: activeceilings (array of
30), T_MoveCeiling, EV_DoCeiling, P_AddActiveCeiling, P_RemoveActiveCeiling,
P_ActivateInStasisCeiling, EV_CeilingCrushStop (find it in the same file). Test: one
EV_DoCeiling call on a sector creates a thinker. DONE marker: M11h.

### M11i — switches part 1
Read p_switch.c lines 1-274. Port into p_switch.js: the alphSwitchList table,
switchlist, numswitches, buttonlist (MAXBUTTONS 16), P_InitSwitchList (commercial:
episode = 3), P_StartButton, P_ChangeSwitchTexture. Test: after R_InitData,
P_InitSwitchList gives numswitches > 0. DONE marker: M11i.

### M11j — switches part 2
Read p_switch.c lines 275-654. Port P_UseSpecialLine (the whole switch, every case).
Test: grep-style test that the file has `case 11:`, `case 103:` and `case 123:`.
DONE marker: M11j.

### M11k — P_CrossSpecialLine part 1
Read p_spec.c lines 491-720. Write P_CrossSpecialLine(linenum, side, thing) in
p_spec.js with the cases in that range. Leave the function open with a
`// M11l continues here` comment where the range ends. DONE marker: M11k.

### M11l — P_CrossSpecialLine part 2
Read p_spec.c lines 721-957. Add the remaining cases. Then delete the stub in p_map.js
and make p_map.js import P_CrossSpecialLine from p_spec.js. Test: every key of
linedefSpecials in game/tests/map01-facts.json appears as `case N:` in game/src
(this is T11a). DONE marker: M11l.

### M11m — teleport, shoot lines, special sectors, donut
Read p_telept.c whole file (132 lines) and p_spec.c lines 958-1082 and 1163-1238. Port
EV_Teleport (p_telept.js), P_ShootSpecialLine, P_PlayerInSpecialSector, EV_DoDonut
(p_spec.js). Test: EV_Teleport with the special-97 line moves a mobj to the teleport
destination. DONE marker: M11m.

### M11n — wiring: update, spawn, use lines
Read p_spec.c lines 1083-1162 and 1239-1362, and p_map.c lines 1091-1160. Port
P_UpdateSpecials and P_SpawnSpecials (p_spec.js), and PTR_UseTraverse and P_UseLines
(p_map.js). Then wire them in:
- p_tick.js P_Ticker: call P_UpdateSpecials() (and P_RespawnSpecials() if it exists,
  otherwise leave the TODO).
- p_setup.js P_SetupLevel: call P_SpawnSpecials() at the end, as in C.
- main.js: call P_InitSwitchList() and then P_InitPicAnims() right after R_Init().
- p_user.js: replace the two `// TODO M11` notes with the real calls
  P_PlayerInSpecialSector(player) and P_UseLines(player).
Test: all existing tests still pass. DONE marker: M11n.

### M11o — browser checks T11a-T11d
Server: python3 http.server on 127.0.0.1:8100 serving the repo root (start it if
`curl -s -o /dev/null -w "%{http_code}" http://localhost:8100/game/index.html` is not
200). Use the test API window.__doom (pause, teleport, press, runTics, state). Do:
- T11a: run the M11l grep test again.
- T11b: teleport 40 units in front of the first door line (special 1, 26-28, 31-34, 117
  or 118), face it, press('Space', 1), runTics(70): the door sector's ceiling rose.
  Screenshots before and after into game/shots/.
- T11c: face an animated flat or texture, runTics(8) twice with a screenshot each: the
  images differ.
- T11d: teleport in front of the exit switch (special 11), press('Space', 1),
  runTics(2): S.gameaction was set to ga_completed (7). G_Ticker resets it to 0 at once
  (G_DoCompleted comes in M12/M16), so check it with a setter trap on S.gameaction or
  check that line.special became 0, not by reading S.gameaction afterwards.
Also press real keys once (not only the test API) to confirm that walking still works.
Write "## M11o DONE", then "## M11 DONE", and set the M11 status row to done.
DONE marker: M11o.
