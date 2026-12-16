# 18 — M14 split into small tasks

M14 (monsters) covers p_enemy.c (2008 lines, ~50 functions), wiring the already-written
p_sight.js, and the P_SpawnMapThing skill flags. Two full worker runs on the whole
milestone ended in LOOP_DETECTED without logging a single step. Do these eighteen tasks
instead, one per worker run, in order. Each one has its own DONE marker. Do NOT write
another split brief.

## Rules for every small task

- Read PROGRESS.md only with `grep -nE "^## M14|^BLOCKED" PROGRESS.md`. Do not read the
  whole file.
- Do not read 00-BRIEF.md, 01-PLAN.md or other brief files. The facts below are enough.
  If you need a porting rule, grep brief/03-PORTING-RULES.md for that one heading.
- C files are in references/DOOM/linuxdoom-1.10/. Read ONLY the line ranges your task
  lists (read_file with offset and limit), each range exactly once. To get one function
  use `node tools/c-func.mjs <Name>`.
- Do not read whole JS files over 200 lines. Use grep_search to find what you need.
- Order of work: read the listed ranges, then by your 8th tool call at the latest start
  writing the code, then add ONE test, then run `node --test game/tests/*.test.mjs`.
- If you are about to repeat a tool call you already made (same file, same range, same
  grep), do not. Write what you have instead. Repeating calls is what killed the earlier
  runs.
- After each edit that works (file saved and tests pass), append a line
  `- step: <what changed>` under your task heading in PROGRESS.md at once.
- Sound calls: do not port them. Leave `// TODO sound: S_StartSound(...)` at the spot.
- Log the steps, the test command and its result in PROGRESS.md under a heading
  `## M14x — <title>`, and finish with the line `## M14x DONE` (x = your task letter).
- New tests go in game/tests/p_enemy.test.mjs (create it in M14a, append in later tasks).
- Number rules (03-PORTING-RULES §2): angle_t arithmetic is wrapped `>>> 0`; int
  expressions end `| 0`; integer division is `(a/b)|0`. The one subtle case in M14 is
  A_Chase's `actor->angle &= (7<<29)`: write
  `actor.angle = (actor.angle & (7 << 29)) >>> 0;` (JS `&` coerces to int32; the `>>> 0`
  restores the uint32 angle).

## Facts already established (do not look them up again)

### Already done — do NOT redo

- **game/src/p_sight.js EXISTS and is COMPLETE** (263 lines, written by an aborted M14
  run, all tests pass, kept per user decision): P_DivlineSide, P_InterceptVector2,
  P_CrossSubsector, P_CrossBSPNode and P_CheckSight are all ported from p_sight.c.
  **No task rewrites it.** M14a only wires it into the runtime (see M14a). Its header
  comment (lines 1-7) claims an S-object indirection that was never implemented — M14a
  replaces that comment; do not add an S.P_CheckSight field.
- P_DamageMobj (p_inter.js, M13k), P_KillMobj (M13j), P_RadiusAttack (p_map.js, M13m),
  P_AimLineAttack (M13f), P_LineAttack (M13l), P_SpawnMissile / P_SpawnPlayerMissile /
  P_CheckMissileSpawn (M13h), P_SpawnPuff / P_SpawnBlood / P_ExplodeMissile (M13g),
  P_TryMove / P_CheckPosition / P_TeleportMove (p_map.js), P_UseSpecialLine (p_switch.js),
  EV_DoDoor (p_doors.js), EV_DoFloor (p_floor.js), G_ExitLevel (g_game.js) — all exist
  and pass tests. Import them; do not re-port.
- p_map.js has a P_CheckSight **stub** (`return true`, lines 779-785, marked TODO M14).
  M14a replaces it. PIT_RadiusAttack (p_map.js ~806) calls it.
- P_SpawnMapThing (p_mobj.js 967-1031) exists as the M10f basic version: no skill
  filter, no totalkills/totalitems. M14b upgrades it; do not rewrite from scratch.

### Existing JS in game/src (exports M14 uses)

- p_mobj.js: P_SpawnMobj(x,y,z,type), P_RemoveMobj, P_SetMobjState(mobj, stateNum),
  P_MobjThinker, MF_* flags (MF_SHOOTABLE, MF_JUSTHIT, MF_JUSTATTACKED, MF_AMBUSH,
  MF_SHADOW, MF_SKULLFLY, MF_SOLID, MF_CORPSE, MF_COUNTKILL, MF_COUNTITEM, MF_FLOAT,
  MF_INFLOAT, MF_NOSECTOR, MF_NOBLOCKMAP), ACTIONS (shared action-name map),
  resolveAction, new_mobj_t, PST_LIVE/PST_DEAD/PST_REBORN, ONFLOORZ/ONCEILINGZ,
  FLOATSPEED, MAXMOVE, it_bluecard..it_redskull. mobj fields: x, y, z, angle, sprite,
  frame, momx/momy/momz, type, info, tics, state, flags, health, movedir, movecount,
  target, reactiontime, threshold, lastlook, tracer, spawnpoint, subsector, floorz,
  ceilingz, radius, height, player. P_SpawnMobj copies mobjinfo flags onto mobj.flags.
- p_map.js: P_TryMove, P_CheckPosition, P_TeleportMove, P_AimLineAttack, P_LineAttack,
  P_RadiusAttack, MELEERANGE (64*FRACUNIT), floatok, tmfloorz, tmceilingz, attackrange,
  ceilingline, P_DamageMobj (S forwarder), P_CheckSight (stub until M14a). Module-local
  (M14e exports them): `const spechit` (line ~128), `let numspechit` (line ~129).
  numspechit is reset to 0 in P_CheckPosition (line ~199) and consumed in P_TryMove's
  success path (line ~470).
- p_maputl.js: P_AproxDistance, P_BlockThingsIterator, P_SetThingPosition,
  P_UnsetThingPosition, P_LineOpening, opentop/openbottom/openrange (live `export let`),
  trace, P_PathTraverse, PT_ADDLINES/PT_ADDTHINGS.
- p_tick.js: `thinkerlist = { head: { prev, next } }` (sentinel head). Traverse with
  `for (let th = thinkerlist.head.next; th !== thinkerlist.head; th = th.next)`.
  P_AddThinker / P_RemoveThinker (lazy: marks function = -1).
- p_setup.js: sectors, sides, lines, subsectors, nodes, segs, mapthings, numnodes,
  numsectors, bmaporgx, bmaporgy, MAPBLOCKSHIFT, MAXRADIUS (32*FRACUNIT), ML_TWOSIDED
  (4), ML_SOUNDBLOCK (64), rejectmatrix, ML_REJECT (9). sector fields: floorheight,
  ceilingheight, validcount, soundtraversed, soundtarget, linecount, lines, index.
  line fields: flags, sidenum, v1, v2, frontsector, backsector, tag, special.
- p_pspr.js: MISSILERANGE (32*64*FRACUNIT), A_ReFire (registered, M13d).
- p_switch.js: P_UseSpecialLine. p_doors.js: EV_DoDoor, doortype `open` = 3 (also
  normal=0, close30ThenOpen=1, close=2, blazeRaise=5, blazeOpen=6, blazeClose=7).
  p_floor.js: EV_DoFloor, lowerFloorToLowest=1, raiseToTexture=5.
- g_game.js: players, playeringame, consoleplayer, netgame, deathmatch, G_ExitLevel,
  G_PlayerReborn, MAXHEALTH, G_InitNew. NOT exported yet: `let fastparm = false`
  (line ~421, M14h exports it), `let gameepisode = 1` (line ~426, M14o exports it).
  G_DoLoadLevel runs the spawn loop `for (const mt of mapthings) P_SpawnMapThing(mt);`
  at line ~516.
- doomstat.js `S`: validcount, gameskill (default 2 = sk_medium), gamemap, gametic,
  linetarget, extralight, fixedcolormap. M14b adds S.totalkills / S.totalitems.
- tables.js: ANG45/ANG90/ANG180/ANG270, ANGLETOFINESHIFT (19), MAXPLAYERS (4),
  MTF_AMBUSH (8), sk_baby (0), sk_easy (1), sk_medium (2), sk_hard (3), sk_nightmare (4).
- gen/tables.js: finesine, finecosine (= finesine.subarray(2048)).
- gen/info.js: states[] ({sprite,frame,tics,action,nextstate}), S_* state constants
  (S_NULL, S_VILE_HEAL1, S_BRAINEXPLODE1, ...), MT_* mobjtype constants (MT_POSSESSED,
  MT_SHOTGUY, MT_CHAINGUY, MT_VILE, MT_UNDEAD, MT_CYBORG, MT_SPIDER, MT_SKULL, MT_KEEN,
  MT_TROOP, MT_SERGEANT, MT_SHADOWS, MT_PAIN, MT_HEAD, MT_FATSO, MT_KNIGHT, MT_BRUISER,
  MT_BABY, MT_WOLFSS, MT_ARACHPLAZ, MT_TROOPSHOT, MT_HEADSHOT, MT_BRUISERSHOT,
  MT_FATSHOT, MT_TRACER, MT_SMOKE, MT_FIRE, MT_SPAWNSHOT, MT_SPAWNFIRE, MT_BOSSTARGET,
  MT_ROCKET, MT_PLAYER, MT_CLIP, ...), mobjinfo[] (23 fields: doomednum, spawnstate,
  spawnhealth, seestate, seesound, reactiontime, attacksound, painstate, painchance,
  painsound, meleestate, missilestate, deathstate, xdeathstate, deathsound, speed,
  radius, height, mass, damage, activesound, flags, raisestate).
- gen/sounds.js: sfx_* constants (sfx_pistol, sfx_shotgn, sfx_posit1..3, sfx_bgsit1..2,
  sfx_claw, sfx_podth1..3, sfx_bgdth1..2, sfx_slop, sfx_vilatk, sfx_flamst, sfx_flame,
  sfx_barexp, sfx_manatk, sfx_skeswg, sfx_skepch, sfx_hoof, sfx_metal, sfx_bspwlk,
  sfx_dbopn, sfx_dbload, sfx_dbcls, sfx_bossit, sfx_bospn, sfx_bosdth, sfx_bospit,
  sfx_boscub, sfx_telept, sfx_pldeth, sfx_pdiehi, ...).
- m_random.js: P_Random. m_fixed.js: FRACUNIT, FixedMul, FixedDiv. r_main.js:
  R_PointToAngle2, NF_SUBSECTOR.
- testapi.js: window.__doom (pause, state, press(code,tics), runTics(n), teleport,
  mobjs(), faceLine(i), frameHash()). state().totalkills / state().totalitems are
  hardcoded 0 with `// TODO M12: counting` (lines 87-89); M14b wires them to S.

### C constants and enums (doomdef.h / p_enemy.c / p_local.h)

- dirtype_t (p_enemy.c 51-64): DI_EAST=0, DI_NORTHEAST=1, DI_NORTH=2, DI_NORTHWEST=3,
  DI_WEST=4, DI_SOUTHWEST=5, DI_SOUTH=6, DI_SOUTHEAST=7, DI_NODIR=8, NUMDIRS=9.
  opposite[] (70-74), diags[] (76-79). Port as JS consts + two arrays.
- p_enemy.c defines: MAXSPECIALCROSS=8 (~270), FATSPREAD=(ANG90/8) (~1349),
  SKULLSPEED=(20*FRACUNIT) (~1417). TRACEANGLE=0xc000000 (1019).
- p_enemy.c file-local globals (module lets in p_enemy.js): `soundtarget` (103),
  `corpsehit`/`vileobj`/`viletryx`/`viletryy` (1124-1127), `braintargets[32]`/
  `numbraintargets`/`braintargeton` (1809-1811).
- Skill bits (P_SpawnMapThing, p_mobj.c 739-751): `if (!netgame && (mthing->options & 16))
  return;` then `bit = 1` (sk_baby) / `bit = 4` (sk_nightmare) / `bit = 1<<(gameskill-1)`
  (else); `if (!(mthing->options & bit)) return;`. Map thing option bits: 1 = skill 1-2,
  2 = skill 3, 4 = skill 4-5, 16 = multiplayer only.
- The 53 unregistered state action names (all live in p_enemy.c — this is the complete
  M14 action list): A_BabyMetal, A_BossDeath, A_BrainAwake, A_BrainDie, A_BrainExplode,
  A_BrainPain, A_BrainScream, A_BrainSpit, A_BruisAttack, A_BspiAttack, A_CloseShotgun2,
  A_CPosAttack, A_CPosRefire, A_CyberAttack, A_Explode, A_FaceTarget, A_Fall,
  A_FatAttack1, A_FatAttack2, A_FatAttack3, A_FatRaise, A_Fire, A_FireCrackle,
  A_HeadAttack, A_Hoof, A_KeenDie, A_LoadShotgun2, A_Look, A_Metal, A_OpenShotgun2,
  A_Pain, A_PainAttack, A_PainDie, A_PlayerScream, A_PosAttack, A_SargAttack, A_Scream,
  A_SkelFist, A_SkelMissile, A_SkelWhoosh, A_SkullAttack, A_SpawnFly, A_SpawnSound,
  A_SpidRefire, A_SPosAttack, A_StartFire, A_Tracer, A_TroopAttack, A_VileAttack,
  A_VileChase, A_VileStart, A_VileTarget, A_XScream. Register every one you port:
  `ACTIONS.A_Chase = A_Chase;`. Mobj actions are acp1 `fn(mobj)`; the three shotgun
  psprite actions (A_OpenShotgun2, A_LoadShotgun2, A_CloseShotgun2) are acp2
  `fn(player, psp)`.

### Pointer decisions (follow these exactly)

- **p_enemy.js is a NEW file** (game/src/p_enemy.js), created in M14c. It is a leaf:
  nothing in src/ imports it except main.js (side-effect import, M14r) and tests. It
  imports DIRECTLY from p_sight.js, p_inter.js, p_map.js, p_maputl.js, p_tick.js,
  p_setup.js, p_pspr.js, p_switch.js, p_doors.js, p_floor.js, g_game.js, tables.js,
  gen/tables.js, gen/info.js, gen/sounds.js, m_random.js, m_fixed.js, r_main.js,
  doomstat.js. No import cycle is possible (no existing module imports p_enemy.js), so
  the M13k S-forwarder pattern is NOT needed here. Add a one-line comment saying so.
- **M14a wiring**: p_map.js deletes the P_CheckSight stub (lines 779-785) and adds
  `import { P_CheckSight } from './p_sight.js';` (next to the other imports) plus
  `export { P_CheckSight };` (re-export so any future importer of p_map.js still works;
  PIT_RadiusAttack uses the local binding). The cycle p_map -> p_sight -> p_setup ->
  p_spec -> p_floor -> p_map is safe: every module in it only declares functions/consts
  at top level and nothing is called at module load time (same argument as the existing
  p_map <-> p_spec <-> p_floor cycle, p_map.js line ~64). p_sight.js's top level is
  inert (imports + `let`/`const` literals + function declarations). Update the p_sight.js
  header comment to describe the direct import. No S field, no main.js change.
- **M14e**: p_map.js adds `export` to `const spechit` (~128) and `let numspechit` (~129).
  ES module live bindings make `import { numspechit }` reads current. Imports are
  READ-ONLY, so P_Move iterates with a local counter
  (`let n = numspechit; while (n-- > 0) { const ld = spechit[n]; ... }`) and does NOT
  write the global back. The stale global is always reset by P_CheckPosition
  (p_map.js ~199 `numspechit = 0`) before the next read — verified safe.
- **M14h**: g_game.js adds `export` to `let fastparm` (~421). **M14o**: g_game.js adds
  `export` to `let gameepisode` (~426).
- Thinker-list scans (A_KeenDie, A_PainShootSkull, A_BossDeath, A_BrainAwake): C
  `th = thinkercap.next; th != &thinkercap` becomes
  `for (let th = thinkerlist.head.next; th !== thinkerlist.head; th = th.next)`; C
  `th->function.acp1 == (actionf_p1)P_MobjThinker` becomes `th.function === P_MobjThinker`
  (import P_MobjThinker from p_mobj.js).
- C `line_t junk; junk.tag = 666; EV_DoDoor(&junk, open);` becomes
  `const junk = { tag: 666 }; EV_DoDoor(junk, open);` (open = 3 from p_doors.js).
- C `player->mo` is `player.mo`; `&players[i]` is `players[i]`; `playeringame[i]` is
  `playeringame[i]`. C `actor->info->X` is `actor.info.X`.
- A_VileTarget has a C bug: `P_SpawnMobj(actor->target->x, actor->target->x, ...)` (x
  twice, no y). Port it bug for bug and add `// C bug for bug: x passed twice`.

### Test bootstrap pattern (copy for every MAP01 test)

Every MAP01 test in p_enemy.test.mjs copies the M13m pattern (p_weap.test.mjs ~1131):
resolve the repo root from import.meta.url, find the WAD (wad/DOOM2.WAD, wad/doom2.wad,
wad/freedoom2.wad — first that existsSync), W_InitFile(buf), R_InitData(),
P_SetupLevel(0, 1, 1, 3). Player 1 start: SPAWN_X = SPAWN_Y = (-192 << 16) | 0. Find
open points with P_CheckPosition. Clean up with a fresh-node diff over thinkerlist
(snapshot the node Set before, remove every fresh node after). Each test bootstraps its
own WAD/level and cleans up, so file order does not affect correctness. P_SpawnPlayer
returns early when playeringame[type-1] is false, so tests that do not set playeringame
spawn no player mobjs.

## Tasks

### M14a — wire p_sight.js into the runtime
Do NOT rewrite p_sight.js (complete, see facts). Read p_sight.js lines 1-10 only (the
header comment). Then:
1. p_sight.js: replace the header comment (lines 1-7) so it says p_map.js imports
   P_CheckSight directly from here (no S indirection, no cycle — p_sight imports nothing
   from p_map).
2. p_map.js: delete the P_CheckSight stub (lines 779-785, including the TODO comment);
   add `import { P_CheckSight } from './p_sight.js';` with the other imports and
   `export { P_CheckSight };`. PIT_RadiusAttack (line ~806) now calls the real one.
3. Create game/tests/p_enemy.test.mjs. Test 'M14a: P_CheckSight real LOS + REJECT':
   - assert the p_map.js P_CheckSight export === the p_sight.js P_CheckSight export
     (wiring proof).
   - true case: bootstrap MAP01, spawn an origin mobj at the player 1 start and a target
     mobj at the nearest open point (~32-64 units); P_CheckSight(origin, target) === true
     and sightcounts[1] (exported from p_sight.js) incremented.
   - false case: scan rejectmatrix for the first set bit -> sector pair (s1, s2)
     (`pnum = s1*numsectors + s2; rejectmatrix[pnum>>3] & (1<<(pnum&7))`); grid-scan the
     map bounds (read them from game/tests/map01-facts.json `bounds`, step 16*FRACUNIT)
     for a point in each sector where R_PointInSubsector(x,y).sector.index === s AND
     P_CheckPosition(probe, x, y) succeeds; spawn mobjs there; P_CheckSight === false and
     sightcounts[0] incremented. If the first rejected pair has no valid point in either
     sector, continue to the next pair. Clean up with the fresh-node diff.
Run `node --test game/tests/*.test.mjs`. DONE marker: M14a.

### M14b — P_SpawnMapThing skill flags + totalkills/totalitems (T14a)
Read p_mobj.c lines 708-797 (P_SpawnMapThing). Then edit the EXISTING P_SpawnMapThing
(p_mobj.js 967-1031) — do not rewrite it:
1. At the `// TODO M14 (skill flags)` comment (~989-990) insert the C skill filter:
   `if (!netgame && (mthing.options & 16)) return;` then compute `bit` from
   S.gameskill (sk_baby -> 1, sk_nightmare -> 4, else `1 << (S.gameskill - 1)`) and
   `if (!(mthing.options & bit)) return;`. Keep the deathmatch/MF_NOTDMATCH and
   -nomonsters branches as comments (deathmatch is always false, nomonsters does not
   exist in this port).
2. Replace the `// TODO M12: totalkills / totalitems counting` comment (~1027) with
   `if (mobj.flags & MF_COUNTKILL) S.totalkills++;` and
   `if (mobj.flags & MF_COUNTITEM) S.totalitems++;`.
3. p_mobj.js imports: add `netgame` to the g_game.js import (~68-73) and `sk_baby` to
   the tables.js import (~17).
4. doomstat.js: add `totalkills: 0, totalitems: 0` to S (next to linetarget, ~188).
5. g_game.js: in G_DoLoadLevel, reset `S.totalkills = 0; S.totalitems = 0;` immediately
   before the spawn loop (~516). C resets them in P_SetupLevel (p_setup.c:594); note that
   in a comment.
6. testapi.js: wire state().totalkills / state().totalitems to S.totalkills /
   S.totalitems (lines 87-89, remove the TODO).
Test (append to p_enemy.test.mjs) 'M14b/T14a: skill 3 spawns exactly the skill-4-5
monsters': bootstrap MAP01; save S.gameskill, set it to 3 (sk_hard); compute the
expected count from mapthings (skip `options & 16`, keep `options & 4`, look up mobjinfo
by doomednum, count `info.flags & MF_COUNTKILL`); run the spawn loop
`for (const mt of mapthings) P_SpawnMapThing(mt);`; count mobjs in thinkerlist with
MF_COUNTKILL; assert equal to expected AND S.totalkills === expected; restore
S.gameskill; clean up with the fresh-node diff.
Run `node --test game/tests/*.test.mjs`. DONE marker: M14b.

### M14c — create p_enemy.js: dir tables + sound propagation
Read p_enemy.c lines 51-172 (dirtype_t enum 51-64, opposite[] 70-74, diags[] 76-79,
soundtarget 103, P_RecursiveSound 105-151, P_NoiseAlert 158-166). Create
game/src/p_enemy.js with a header comment (port of p_enemy.c; leaf module, direct
imports, no cycle). Port: the dirtype_t constants (DI_EAST..DI_NODIR, NUMDIRS), the
opposite[] and diags[] arrays, `let soundtarget = null`, P_RecursiveSound and
P_NoiseAlert. Imports: S (doomstat.js), sides/ML_TWOSIDED/ML_SOUNDBLOCK (p_setup.js),
P_LineOpening/openrange (p_maputl.js — openrange is a live export, read at call time).
sector fields used: validcount, soundtraversed, soundtarget, linecount, lines.
Test (append) 'M14c: P_NoiseAlert floods the sector with soundtarget': bootstrap MAP01;
spawn two mobjs at the player 1 start (a target and an emmiter); P_NoiseAlert(target,
emmiter); assert emmiter.subsector.sector.soundtarget === target and
emmiter.subsector.sector.soundtraversed === 1. Clean up.
Run `node --test game/tests/*.test.mjs`. DONE marker: M14c.

### M14d — P_CheckMeleeRange + P_CheckMissileRange
Read p_enemy.c lines 174-262. Port P_CheckMeleeRange (174-193) and P_CheckMissileRange
(197-262) into p_enemy.js. Imports: P_AproxDistance (p_maputl.js), MELEERANGE (p_map.js),
P_CheckSight (p_sight.js — direct, see pointer decisions), MF_JUSTHIT (p_mobj.js),
MT_VILE/MT_UNDEAD/MT_CYBORG/MT_SPIDER/MT_SKULL (gen/info.js), P_Random (m_random.js),
FRACUNIT (m_fixed.js). `actor.info.meleestate` / `actor.info.radius`.
Test (append) 'M14d: P_CheckMeleeRange / P_CheckMissileRange': bootstrap MAP01; spawn a
player mobj at the start and a MT_POSSESSED ~32 units away with clear LOS; set
poss.target = playerMobj; P_CheckMeleeRange(poss) === true (within MELEERANGE-20*FRACUNIT
+ radius, LOS ok). Then move the target far away (respawn at a distant open point or set
target to a mobj 500 units away in the same sector if LOS holds) and assert
P_CheckMissileRange returns a boolean without throwing (it is random — only assert it
does not throw and that with MF_JUSTHIT set it returns true and clears the flag).
Clean up. Run `node --test game/tests/*.test.mjs`. DONE marker: M14d.

### M14e — P_Move + P_TryWalk (+ export spechit/numspechit)
Read p_enemy.c lines 264-361 (xspeed/yspeed 264-265, MAXSPECIALCROSS ~270, P_Move
272-347, P_TryWalk 349-361). Port into p_enemy.js: the xspeed[8]/yspeed[8] arrays,
`const MAXSPECIALCROSS = 8` (comment only — the array lives in p_map.js), P_Move and
P_TryWalk. First: p_map.js adds `export` to `const spechit` (~128) and `let numspechit`
(~129). Imports: P_TryMove/floatok/tmfloorz (p_map.js), spechit/numspechit (p_map.js),
P_UseSpecialLine (p_switch.js), FLOATSPEED (p_mobj.js), P_Random (m_random.js), FRACUNIT
(m_fixed.js). P_Move uses the local-counter loop for spechit (see pointer decisions).
`actor.info.speed`, `actor.movedir`, `actor.flags & MF_FLOAT/MF_INFLOAT`, `actor.z`,
`actor.floorz`.
Test (append) 'M14e: P_Move / P_TryWalk move an actor in an open direction': bootstrap
MAP01; spawn a MT_POSSESSED at the player 1 start; find an open point ~32-64 units away
with P_CheckPosition; set poss.movedir to the direction index of that point (use the
xspeed/yspeed sign convention: DI_EAST=0 is +x, DI_NORTH=2 is +y, etc.); P_Move(poss)
=== true and poss.x/poss.y changed (or MF_FLOAT path); P_TryWalk(poss) === true and
poss.movecount was set (P_Random()&15). Clean up.
Run `node --test game/tests/*.test.mjs`. DONE marker: M14e.

### M14f — P_NewChaseDir
Read p_enemy.c lines 363-492. Port P_NewChaseDir into p_enemy.js. It uses opposite[]/
diags[] (M14c), P_TryWalk (M14e), P_Random. `actor.target`, `actor.movedir`,
`actor.movecount`. Number rules: deltax/deltay are fixed_t; the 10*FRACUNIT thresholds
are plain int compares.
Test (append) 'M14f: P_NewChaseDir picks a direction toward the target': bootstrap MAP01;
spawn a MT_POSSESSED at the player 1 start and a player mobj (or any mobj) ~64 units away
in an open direction; poss.target = thatMobj; poss.movedir = DI_NODIR; P_NewChaseDir(poss);
assert poss.movedir !== DI_NODIR (it found a walkable direction) — if the scan geometry
makes every direction blocked, assert it does not throw instead. Clean up.
Run `node --test game/tests/*.test.mjs`. DONE marker: M14f.

### M14g — P_LookForPlayers + A_KeenDie
Read p_enemy.c lines 494-602 (P_LookForPlayers 498-560, A_KeenDie 566-602). Port both
into p_enemy.js and register `ACTIONS.A_KeenDie = A_KeenDie;`. Imports: playeringame/
players (g_game.js), P_CheckSight (p_sight.js), R_PointToAngle2 (r_main.js), ANG90/
ANG270 (tables.js), P_AproxDistance (p_maputl.js), MELEERANGE (p_map.js), A_Fall (same
module — hoisted, defined in M14n), thinkerlist (p_tick.js), P_MobjThinker (p_mobj.js),
EV_DoDoor/open (p_doors.js). A_KeenDie's `junk.tag = 666` door scan: MAP01 has no tag-666
door, so EV_DoDoor returns without effect.
Test (append) 'M14g: P_LookForPlayers targets a live player; A_KeenDie runs': bootstrap
MAP01; ensure players[0] exists (call P_SpawnPlayer on a type-1 mapthing, or set
players[0] = new_player_t() with players[0].mo = a spawned mobj and playeringame[0] =
true); spawn a MT_POSSESSED at the start; poss.lastlook = 0; P_LookForPlayers(poss, true)
=== true and poss.target === players[0].mo. Then spawn a MT_KEEN at an open point and
call A_KeenDie(keen) directly — assert it does not throw and keen.flags lost MF_SOLID
(A_Fall). Restore playeringame[0]/players[0]; clean up.
Run `node --test game/tests/*.test.mjs`. DONE marker: M14g.

### M14h — A_Look + A_Chase + A_FaceTarget (+ export fastparm)
Read p_enemy.c lines 604-800 (A_Look 604-670, A_Chase 672-780, A_FaceTarget 782-800).
Port all three into p_enemy.js; register `ACTIONS.A_Look`, `ACTIONS.A_Chase`,
`ACTIONS.A_FaceTarget`. First: g_game.js adds `export` to `let fastparm` (~421).
Imports: P_LookForPlayers/P_NewChaseDir/P_Move/P_CheckMeleeRange/P_CheckMissileRange
(same module), P_CheckSight (p_sight.js), P_SetMobjState (p_mobj.js), MF_JUSTATTACKED/
MF_AMBUSH/MF_SHADOW/MF_SHOOTABLE (p_mobj.js), R_PointToAngle2 (r_main.js), ANG90 (tables.
js), sk_nightmare (tables.js), netgame (g_game.js), fastparm (g_game.js), P_Random
(m_random.js), sfx_posit1/sfx_posit2/sfx_posit3/sfx_bgsit1/sfx_bgsit2 (gen/sounds.js —
seesound switch; leave the S_StartSound calls as `// TODO sound:`), MT_SPIDER/MT_CYBORG
(gen/info.js), sector.soundtarget (p_setup.js sector field). A_Chase's
`actor.angle &= (7<<29)` needs `>>> 0` (see rules). A_Look's seesound switch and
A_Chase's attacksound/activesound are sound-only — TODO markers.
Test (append) 'M14h: A_Look acquires the player, A_Chase runs, A_FaceTarget aims':
bootstrap MAP01; set up players[0] with a live mo (as M14g) and playeringame[0] = true;
spawn a MT_POSSESSED at the start; A_Look(poss) -> poss.target === players[0].mo and
poss.state === states[mobjinfo[MT_POSSESSED].seestate] (the seestate action may run —
fine); then A_FaceTarget(poss) -> poss.angle points at the target (R_PointToAngle2 of
the two positions); then A_Chase(poss) does not throw. Restore playeringame; clean up.
Run `node --test game/tests/*.test.mjs`. DONE marker: M14h.

### M14i — basic hitscan/missile attacks (T14b node check)
Read p_enemy.c lines 802-912 (A_PosAttack 802-820, A_SPosAttack 821-844, A_CPosAttack
845-864, A_CPosRefire 865-881, A_SpidRefire 882-897, A_BspiAttack 898-912). Port all
six into p_enemy.js; register all six in ACTIONS. Imports: P_AimLineAttack/P_LineAttack
(p_map.js), MISSILERANGE (p_pspr.js), P_Random (m_random.js), P_SpawnMissile (p_mobj.js),
MT_ARACHPLAZ (gen/info.js), P_CheckSight (p_sight.js), P_SetMobjState (p_mobj.js),
A_FaceTarget (same module). sfx_pistol/sfx_shotgn are sound-only — TODO markers.
Test (append) 'M14i/T14b: a zombieman sees, chases and shoots the player': bootstrap
MAP01; set up players[0] with a live mo (health 100) and playeringame[0] = true; spawn a
MT_POSSESSED ~64 units away with clear LOS; poss.target = players[0].mo; A_PosAttack(poss)
-> players[0].mo.health < 100 (the hitscan landed; damage is (P_Random()%5+1)*3 = 3-15,
may miss if LOS broke — assert health dropped OR retry once). Also assert
ACTIONS.A_PosAttack/A_SPosAttack/A_CPosAttack/A_CPosRefire/A_SpidRefire/A_BspiAttack are
all functions. Restore playeringame; clean up.
Run `node --test game/tests/*.test.mjs`. DONE marker: M14i.

### M14j — melee/missile monster attacks
Read p_enemy.c lines 913-1001 (A_TroopAttack 913-934, A_SargAttack 935-949, A_HeadAttack
950-968, A_CyberAttack 969-978, A_BruisAttack 979-1001). Port all five into p_enemy.js;
register all five. Imports: P_CheckMeleeRange (same module), P_DamageMobj (p_inter.js —
direct import, leaf module, no cycle), P_SpawnMissile (p_mobj.js), MT_TROOPSHOT/
MT_HEADSHOT/MT_ROCKET/MT_BRUISERSHOT (gen/info.js), P_Random, FRACUNIT. sfx_claw is
sound-only — TODO marker.
Test (append) 'M14j: monster attacks registered; A_TroopAttack damages in melee':
bootstrap MAP01; assert the five ACTIONS are functions; spawn a MT_TROOP and a player
mobj ~32 units apart (melee range); troop.target = playerMobj; A_TroopAttack(troop) ->
playerMobj.health < 100 (melee damage (P_Random()%8+1)*3) OR a MT_TROOPSHOT spawned if
out of melee range (assert one of the two). Clean up.
Run `node --test game/tests/*.test.mjs`. DONE marker: M14j.

### M14k — skeleton missile + tracer
Read p_enemy.c lines 1002-1122 (A_SkelMissile 1002-1017, TRACEANGLE 1019, A_Tracer
1021-1091, A_SkelWhoosh 1093-1099, A_SkelFist 1101-1122). Port all four into p_enemy.js
plus `let TRACEANGLE = 0xc000000`; register A_SkelMissile, A_Tracer, A_SkelWhoosh,
A_SkelFist. Imports: P_SpawnMissile/P_SpawnPuff/P_SpawnMobj (p_mobj.js), MT_TRACER/
MT_SMOKE (gen/info.js), R_PointToAngle2 (r_main.js), ANGLETOFINESHIFT (tables.js),
finecosine/finesine (gen/tables.js), FixedMul (m_fixed.js), P_AproxDistance (p_maputl.js),
P_CheckMeleeRange (same module), P_DamageMobj (p_inter.js), S (doomstat.js — gametic),
P_Random. sfx_skeswg/sfx_skepch are sound-only — TODO markers. A_Tracer's
`gametic & 3` gate: the test sets S.gametic = 4 so the gate passes.
Test (append) 'M14k: A_Tracer steers a tracer missile; skeleton actions registered':
bootstrap MAP01; assert the four ACTIONS are functions; spawn a tracer via
P_SpawnMissile(someSource, someTarget, MT_TRACER) (or P_SpawnMobj MT_TRACER), set
tracer.tracer = someTarget, S.gametic = 4 (save/restore); A_Tracer(tracer) -> a MT_SMOKE
or MT_PUFF appeared (fresh-node diff) and tracer.momx/momy are non-zero. Clean up.
Run `node --test game/tests/*.test.mjs`. DONE marker: M14k.

### M14l — archvile: PIT_VileCheck + chase/fire/target/attack
Read p_enemy.c lines 1124-1350 (globals 1124-1127, PIT_VileCheck 1129-1165, A_VileChase
1167-1231, A_VileStart 1233-1241, A_StartFire 1245-1249, A_FireCrackle 1251-1255,
A_Fire 1257-1283, A_VileTarget 1285-1308, A_VileAttack 1310-1349). Port all into
p_enemy.js plus the module lets corpsehit/vileobj/viletryx/viletryy; register
A_VileChase, A_VileStart, A_StartFire, A_FireCrackle, A_Fire, A_VileTarget, A_VileAttack
(A_Fire IS referenced by states — register it). Imports: xspeed/yspeed (same module,
M14e), bmaporgx/bmaporgy/MAXRADIUS/MAPBLOCKSHIFT (p_setup.js), P_BlockThingsIterator
(p_maputl.js), P_CheckPosition (p_map.js), P_SetThingPosition/P_UnsetThingPosition
(p_maputl.js), P_SpawnMobj (p_mobj.js), MT_VILE/MT_FIRE (gen/info.js), S_VILE_HEAL1
(gen/info.js), mobjinfo (gen/info.js), P_SetMobjState (p_mobj.js), P_CheckSight
(p_sight.js), P_DamageMobj (p_inter.js), P_RadiusAttack (p_map.js), ANGLETOFINESHIFT
(tables.js), finecosine/finesine (gen/tables.js), FixedMul (m_fixed.js), A_Chase/A_FaceTarget
(same module), P_Random. sfx_vilatk/sfx_flamst/sfx_flame/sfx_barexp/sfx_slop are
sound-only — TODO markers. A_VileTarget's C bug (x passed twice) — port bug for bug.
Test (append) 'M14l: A_VileChase raises a corpse': bootstrap MAP01; spawn a MT_VILE at
the start and a MT_POSSESSED ~32 units east; kill the poss with P_DamageMobj(poss, null,
null, 1000) (MF_CORPSE), then set poss.tics = -1 (lying still); set vile.movedir = 0
(DI_EAST, toward the corpse); A_VileChase(vile) -> vile.state === states[S_VILE_HEAL1]
and poss.health === mobjinfo[MT_POSSESSED].spawnhealth and poss.flags ===
mobjinfo[MT_POSSESSED].flags. Clean up.
Run `node --test game/tests/*.test.mjs`. DONE marker: M14l.

### M14m — mancubus fatshots + lost soul skulls
Read p_enemy.c lines 1351-1533 (FATSPREAD ~1349, A_FatRaise 1351-1356, A_FatAttack1
1358-1373, A_FatAttack2 1375-1390, A_FatAttack3 1392-1417, SKULLSPEED ~1417,
A_SkullAttack 1419-1447, A_PainShootSkull 1449-1510, A_PainAttack 1512-1520, A_PainDie
1522-1533). Port all into p_enemy.js plus `const FATSPREAD = (ANG90/8)|0` and
`const SKULLSPEED = 20*FRACUNIT`; register A_FatRaise, A_FatAttack1, A_FatAttack2,
A_FatAttack3, A_SkullAttack, A_PainAttack, A_PainDie. Imports: P_SpawnMissile (p_mobj.js),
MT_FATSHOT/MT_SKULL (gen/info.js), thinkerlist (p_tick.js), P_MobjThinker (p_mobj.js),
P_TryMove (p_map.js), P_DamageMobj (p_inter.js), A_SkullAttack/A_FaceTarget (same
module), ANG90/ANG180/ANG270 (tables.js), ANGLETOFINESHIFT (tables.js), finecosine/
finesine (gen/tables.js), FixedMul (m_fixed.js), P_AproxDistance (p_maputl.js),
MF_SKULLFLY (p_mobj.js), P_Random, FRACUNIT. sfx_manatk is sound-only — TODO marker.
A_PainShootSkull's thinker scan counts MT_SKULL (cap 20).
Test (append) 'M14m: A_PainAttack spawns a lost soul; fat attacks registered': bootstrap
MAP01; assert the seven ACTIONS are functions; spawn a MT_PAIN at the start and a player
mobj ~64 units away with clear LOS; pain.target = playerMobj; A_PainAttack(pain) -> a
MT_SKULL appeared (fresh-node diff) and skull.flags & MF_SKULLFLY (A_SkullAttack set it).
Clean up. Run `node --test game/tests/*.test.mjs`. DONE marker: M14m.

### M14n — scream/pain/fall/explode
Read p_enemy.c lines 1535-1607 (A_Scream 1535-1570, A_XScream 1572-1575, A_Pain
1577-1583, A_Fall 1585-1596, A_Explode 1598-1607). Port all five into p_enemy.js;
register all five. Imports: P_Random (m_random.js), sfx_podth1..3/sfx_bgdth1..2/sfx_slop
(gen/sounds.js — deathsound switch; sound-only, TODO markers), MT_SPIDER/MT_CYBORG
(gen/info.js), MF_SOLID (p_mobj.js), P_RadiusAttack (p_map.js). A_Scream's deathsound
switch (sfx_podth1..3 -> +P_Random()%3, sfx_bgdth1..2 -> +P_Random()%2) is sound-only —
port the switch but leave the S_StartSound as TODO.
Test (append) 'M14n: A_Fall clears MF_SOLID; A_Explode radius-damages': bootstrap MAP01;
spawn a MT_POSSESSED, set MF_SOLID, A_Fall(poss) -> MF_SOLID cleared; spawn a barrel-like
mobj and a MT_POSSESSED ~32 units away, A_Explode on the first -> the poss took damage or
died (P_RadiusAttack 128). Clean up.
Run `node --test game/tests/*.test.mjs`. DONE marker: M14n.

### M14o — A_BossDeath (+ export gameepisode)
Read p_enemy.c lines 1609-1757 (A_BossDeath). Port into p_enemy.js; register
`ACTIONS.A_BossDeath`. First: g_game.js adds `export` to `let gameepisode` (~426).
Imports: gameepisode/S.gamemap (g_game.js / doomstat.js), gamemode (local
`const commercial = 2`, same convention as p_inter.js), playeringame/players/MAXPLAYERS
(g_game.js / tables.js), thinkerlist (p_tick.js), P_MobjThinker (p_mobj.js), MT_FATSO/
MT_BABY/MT_BRUISER/MT_CYBORG/MT_SPIDER (gen/info.js), EV_DoFloor/lowerFloorToLowest/
raiseToTexture (p_floor.js), EV_DoDoor/blazeOpen (p_doors.js), G_ExitLevel (g_game.js).
The commercial branch (gamemap == 7) is the live path for this Doom II port; the
non-commercial episode switch is dead code — port it verbatim anyway (gameepisode is now
imported).
Test (append) 'M14o: A_BossDeath returns early off the boss map': bootstrap MAP01; save
S.gamemap; set S.gamemap = 1; spawn a MT_FATSO; A_BossDeath(fatso) -> returns without
throwing and S.gamestate is unchanged (no G_ExitLevel, because gamemap != 7); restore
S.gamemap. Clean up. Run `node --test game/tests/*.test.mjs`. DONE marker: M14o.

### M14p — hoof/metal/baby + double-barrel shotgun psprite actions
Read p_enemy.c lines 1759-1808 (A_Hoof 1759-1763, A_Metal 1765-1769, A_BabyMetal
1771-1775, A_OpenShotgun2 1777-1783, A_LoadShotgun2 1785-1791, A_CloseShotgun2
1798-1807; the A_ReFire forward decl 1793-1796 is already ported in p_pspr.js). Port
all six into p_enemy.js; register all six. A_Hoof/A_Metal/A_BabyMetal are acp1 and call
A_Chase (same module). A_OpenShotgun2/A_LoadShotgun2/A_CloseShotgun2 are acp2
(player, psp); A_CloseShotgun2 calls A_ReFire (import from p_pspr.js). Imports:
sfx_hoof/sfx_metal/sfx_bspwlk/sfx_dbopn/sfx_dbload/sfx_dbcls (gen/sounds.js — all
sound-only, TODO markers), A_ReFire (p_pspr.js), A_Chase (same module).
Test (append) 'M14p: hoof/metal/baby call A_Chase; shotgun2 actions registered':
bootstrap MAP01; assert the six ACTIONS are functions; spawn a MT_BRUISER at the start
(playeringame all false, so A_Chase -> P_LookForPlayers false -> spawnstate); A_Hoof(bruiser)
-> no throw and bruiser.state === states[mobjinfo[MT_BRUISER].spawnstate]. A_CloseShotgun2:
call with a minimal player mock and assert it reaches A_ReFire without throwing (A_ReFire
with no ammo returns early). Clean up.
Run `node --test game/tests/*.test.mjs`. DONE marker: M14p.

### M14q — brain / spawn fly / player scream
Read p_enemy.c lines 1809-2008 (braintargets globals 1809-1811, A_BrainAwake 1813-1841,
A_BrainPain 1843-1847, A_BrainScream 1849-1873, A_BrainExplode 1875-1894, A_BrainDie
1896-1899, A_BrainSpit 1901-1925, A_SpawnSound 1930-1934, A_SpawnFly 1936-1992,
A_PlayerScream 1994-2008). Port all nine into p_enemy.js plus the module lets
braintargets/numbraintargets/braintargeton; register all nine. Imports: thinkerlist
(p_tick.js), P_MobjThinker (p_mobj.js), MT_BOSSTARGET/MT_SPAWNFIRE/MT_ROCKET/
MT_SPAWNSHOT/MT_TROOP/MT_SERGEANT/MT_SHADOWS/MT_PAIN/MT_HEAD/MT_VILE/MT_UNDEAD/MT_BABY/
MT_FATSO/MT_KNIGHT/MT_BRUISER (gen/info.js), P_SpawnMobj/P_SetMobjState/P_SpawnMissile/
P_RemoveMobj (p_mobj.js), S_BRAINEXPLODE1 (gen/info.js), P_LookForPlayers (same module),
P_TeleportMove (p_map.js), G_ExitLevel (g_game.js), gameskill/sk_easy (doomstat.js /
tables.js), P_Random, FRACUNIT. sfx_bossit/sfx_bospn/sfx_bosdth/sfx_bospit/sfx_boscub/
sfx_telept/sfx_pldeth/sfx_pdiehi are sound-only — TODO markers. A_BrainSpit's
`static int easy` becomes a module let. A_BrainDie calls G_ExitLevel (side effect — the
test does not call it).
Test (append) 'M14q: A_BrainAwake collects targets; A_BrainSpit spawns a cube': bootstrap
MAP01; spawn a MT_BOSSTARGET at an open point and a brain-like mobj (MT_BOSSBRAIN if
present, else any mobj); A_BrainAwake(brain) -> no throw; A_BrainSpit(brain) -> a
MT_SPAWNSHOT appeared (fresh-node diff) with target === the bosstarget. Assert the nine
ACTIONS are functions. Clean up. Run `node --test game/tests/*.test.mjs`. DONE marker: M14q.

### M14r — main.js wiring + T14b/T14c browser checks + M14 DONE
1. main.js: add a side-effect import `import './p_enemy.js';` after the p_inter.js
   import (~line 32) so every A_* action is registered at browser startup (nothing else
   in the runtime graph imports p_enemy.js).
2. Server: python3 http.server on 127.0.0.1:8100 serving the repo root (start it if
   `curl -s -o /dev/null -w "%{http_code}" http://localhost:8100/game/index.html` is not
   200). Use the test API window.__doom (pause, state, press, runTics, teleport, mobjs,
   faceLine). The browser game starts MAP01 on skill 2 (S.gameskill default), so
   skill-2 monsters spawn (M14b filter).
3. T14b: find a spawned zombieman (mobjs() filtered by type MT_POSSESSED) near the
   player; teleport/face it; runTics until it sees the player (A_Look -> A_Chase): the
   zombieman's position changes (it walks) and/or the player's health drops (A_PosAttack).
   Screenshot game/shots/M14-chase.png.
4. T14c: aim at a zombieman and fire the pistol (press('ControlLeft',1) + runTics) 3-6
   times: its health drops (spawnhealth 20, pistol 5-15), it dies (MF_CORPSE via
   P_KillMobj), plays death frames, and drops a clip (a MT_CLIP with MF_DROPPED appears
   in mobjs()). Screenshot game/shots/M14-kill.png.
5. Write `## M14r DONE`, then `## M14 DONE` in PROGRESS.md, and set the status-table row
   "M14 monsters" to done.
DONE marker: M14r.