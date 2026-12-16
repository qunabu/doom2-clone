# 17 — M13 split into small tasks

M13 (weapons and pickups) covers p_pspr.c (879 lines), p_inter.c (918 lines), three
p_map.c functions and six p_mobj.c functions — about 2400 lines. Two full worker runs
ended in LOOP_DETECTED without logging a single step. Do these eighteen tasks instead,
one per worker run, in order. Each one has its own DONE marker. Do NOT write another
split brief.

## Rules for every small task

- Read PROGRESS.md only with `grep -nE "^## M13|^BLOCKED" PROGRESS.md`. Do not read the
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
  `## M13x — <title>`, and finish with the line `## M13x DONE` (x = your task letter).
- New tests go in game/tests/p_weap.test.mjs (create it in M13a, append in later tasks).

## Facts already established (do not look them up again)

### Already done — do not redo

- game/src/d_items.js exists: `weaponinfo` (9 entries, indexed by weapontype_t 0..8, each
  `{ammo, upstate, downstate, readystate, flashstate}`), `am_noammo=-1, am_clip=0,
  am_shell=1, am_misl=2, am_cell=3, NUMAMMO=4`. st_stuff.js already imports from it.
  PROGRESS.md already logs this as "Step M13a". Do NOT create or edit d_items.js.

### Existing JS in game/src

- p_mobj.js: `P_SpawnMobj, P_RemoveMobj, P_SetMobjState(mobj, stateNum), MF_* flags`
  (MF_SPECIAL, MF_SHOOTABLE, MF_NOGRAVITY, MF_DROPOFF, MF_FLOAT, MF_SKULLFLY, MF_CORPSE,
  MF_MISSILE, MF_DROPPED, MF_COUNTKILL, MF_SOLID, MF_NOBLOOD ...), `ONFLOORZ,
  ONCEILINGZ, new_player_t(), ACTIONS (exported empty object), resolveAction`.
  - `P_SetMobjState(mobj, stateNum)` takes a state NUMBER, stores `mobj.state =
    states[stateNum]` (the object), and calls the action as `fn(mobj)` (acp1, mobj only).
  - `ACTIONS` maps action NAME (string) -> function. Register every A_* you port:
    `ACTIONS.A_WeaponReady = A_WeaponReady;`. resolveAction warns once per missing name.
  - `new_player_t()` already has: weaponowned[9], readyweapon, pendingweapon, refire,
    damagecount, armorpoints, armortype, ammo[4], maxammo[4], backpack, attacker,
    frags[4], cards[6], powers[6], health, killcount, itemcount, secretcount, message.
    It does NOT yet have `psprites` — task M13a adds it.
  - Stubs to replace: `P_ExplodeMissile` (about line 636, `// TODO M13`). Line about 774
    has `// C: P_SetupPsprites (p); — TODO M13`.
- p_map.js: stubs `P_DamageMobj` (about line 697), `P_LineAttack` (about line 704),
  `P_TouchSpecialThing` (about line 714, `// TODO M11`). PIT_CheckThing already calls
  P_TouchSpecialThing (about line 331) and P_DamageMobj (lines 145, 282, 320, 761).
  p_map.js also exports P_CheckPosition, P_TryMove, P_TeleportMove, tmfloorz, tmceilingz.
- p_maputl.js: `P_AproxDistance, P_PointOnLineSide, P_BoxOnLineSide, P_PathTraverse,
  PT_ADDLINES, PT_ADDTHINGS, P_BlockThingsIterator`.
- p_user.js: BT_CHANGE handling is ported but the wp_* constants are WRONG (see below).
  Two `// TODO M13: P_MovePsprites` call sites (about lines 174 and 301).
- g_game.js: `BT_ATTACK=1, BT_CHANGE=4, BT_WEAPONSHIFT=3`; the number-key loop is already
  ported (about line 314, `for (i=0; i<NUMWEAPONS-1; i++) gamekeydown['1'+i]`).
- testapi.js: `window.__doom` has pause, state, press(code,tics), runTics(n),
  teleport(x,y,angleDeg), mobjs(), faceLine(i), frameHash(). state().player has health,
  ammo, weaponowned, readyweapon, etc.
- gen/info.js: `states[]` ({sprite,frame,tics,action,nextstate,...}), `S_*` state constants
  (S_NULL=0, S_PUNCHUP, S_PISTOLUP, S_PISTOL, S_PISTOFFLASH, ...), `MT_*` mobjtype
  constants (MT_CLIP, MT_ROCKET=33, MT_PLASMA=34, MT_BFG=35, MT_PUFF=37, MT_BLOOD=38,
  MT_POSSESSED, MT_SHOTGUY, MT_CHAINGUY, ...), `mobjinfo[]`.
- m_random.js: `P_Random, M_Random`. m_fixed.js: `FRACUNIT, FixedMul, FixedDiv`.
- doomstat.js `S`: add new shared globals here. `bulletslope`/`swingx`/`swingy` are NOT
  shared — they are p_pspr.c file-local (see pointer decisions).

### C constants and enums (doomdef.h / p_pspr.h / p_local.h)

- weapontype_t (doomdef.h 180-196): wp_fist=0, wp_pistol=1, wp_shotgun=2, wp_chaingun=3,
  wp_missile=4, wp_plasma=5, wp_bfg=6, wp_chainsaw=7, wp_supershotgun=8, NUMWEAPONS=9,
  wp_nochange=9.
- p_pspr.h: `ps_weapon=0, ps_flash=1, NUMPSPRITES=2`. `pspdef_t = {state, tics, sx, sy}`
  (state is a state_t*; in JS store the states[] object). player_t field is
  `psprites[NUMPSPRITES]` (d_player.h 161).
- p_pspr.c defines (lines 44-52): LOWERSPEED=FRACUNIT*6, RAISESPEED=FRACUNIT*6,
  WEAPONBOTTOM=128*FRACUNIT, WEAPONTOP=32*FRACUNIT, BFGCELLS=40.
- p_pspr.c file-local globals: `fixed_t swingx, swingy` (lines 109-110, used by
  P_CalcSwing) and `fixed_t bulletslope` (line 598, used by P_BulletSlope/P_GunShot).
  Keep these as module-level `let` in p_pspr.js.
- p_map.c global used by the attack functions: `mobj_t *linetarget` (set by
  P_AimLineAttack, read by P_BulletSlope). Put it in S as S.linetarget (see below).
- MISSILERANGE = 32*64*FRACUNIT (p_local.h). Use it in P_GunShot / P_SpawnPlayerMissile.

### Pointer decisions (follow these exactly)

- `pspdef_t.state` (C state_t*) becomes the states[] OBJECT: `psp.state = states[stnum]`.
  P_SetPsprite takes a statenum_t (state NUMBER) and resolves `states[stnum]` itself.
- Psprite actions are acp2: `fn(player, psp)`. P_SetPsprite calls
  `const fn = resolveAction(st.action); if (fn) fn(player, psp);`. Mobj actions (A_Chase,
  A_BFGSpray, ...) are acp1: `fn(mobj)`, called by P_SetMobjState. Register both in the
  same ACTIONS map; the caller decides the arity.
- `linetarget` (p_map.c) goes in S as `S.linetarget` so p_pspr.js (P_BulletSlope) and
  p_map.js (P_AimLineAttack / P_LineAttack) share it. Add it to doomstat.js S.
- `bulletslope`, `swingx`, `swingy` are p_pspr.c file-local: module `let` in p_pspr.js.
- C `player->psprites[position]` is `player.psprites[position]` (array of 2 objects).

### Known bug to fix in M13q

p_user.js lines 60-65 have WRONG wp_* constants: wp_chainsaw=3 (should be 7),
wp_supershotgun=4 (should be 8), wp_plasma=7 (should be 5), wp_bfg=8 (should be 6).
Task M13q corrects them to the doomdef.h values above.

## Tasks

### M13a — p_pspr.js: P_SetPsprite, P_CalcSwing, psprites field
Read p_pspr.c lines 40-128. Create game/src/p_pspr.js. Port the defines (LOWERSPEED,
RAISESPEED, WEAPONBOTTOM, WEAPONTOP, BFGCELLS), ps_weapon/ps_flash/NUMPSPRITES,
P_SetPsprite (58-102) and P_CalcSwing (112-128) with its swingx/swingy module lets.
Add `psprites: [ {state:null,tics:0,sx:0,sy:0}, {state:null,tics:0,sx:0,sy:0} ]` to
new_player_t (p_mobj.js). P_SetPsprite resolves the state action through resolveAction
and calls `fn(player, psp)`.
Test: P_SetPsprite(player, ps_weapon, S_PISTOLUP) sets player.psprites[0].state to the
S_PISTOLUP state object and psp.tics to its tics. DONE marker: M13a.

### M13b — p_pspr.js: weapon state machine
Read p_pspr.c lines 138-270. Port P_BringUpWeapon (138-154), P_CheckAmmo (161-240),
P_FireWeapon (246-257), P_DropWeapon (265-270) into p_pspr.js. P_CheckAmmo uses
weaponinfo and the am_* constants from d_items.js.
Test: with readyweapon=wp_pistol and ammo[am_clip]=0, P_CheckAmmo returns false.
DONE marker: M13b.

### M13c — p_pspr.js: P_SetupPsprites, P_MovePsprites
Read p_pspr.c lines 831-877. Port P_SetupPsprites (831-842) and P_MovePsprites
(851-877) into p_pspr.js. P_SetupPsprites calls P_BringUpWeapon.
Test: P_SetupPsprites(player) with readyweapon=wp_pistol sets psprites[ps_weapon].state
to the pistol upstate (weaponinfo[wp_pistol].upstate). DONE marker: M13c.

### M13d — p_pspr.js: A_WeaponReady, A_ReFire, A_CheckReload
Read p_pspr.c lines 281-375. Port A_WeaponReady (281-334), A_ReFire (343-362),
A_CheckReload (365-375). Register all three in ACTIONS. A_WeaponReady reads
player.cmd.buttons (BT_ATTACK / BT_USE) and calls P_FireWeapon / P_DropWeapon.
Test: ACTIONS.A_WeaponReady is a function; A_CheckReload with ammo[am_clip]=0 and
readyweapon=wp_pistol leaves the player on a weapon that still has ammo.
DONE marker: M13d.

### M13e — p_pspr.js: A_Lower, A_Raise, A_GunFlash
Read p_pspr.c lines 384-455. Port A_Lower (384-416), A_Raise (422-441), A_GunFlash
(448-455). Register all three in ACTIONS. They move psprites[ps_weapon].sy between
WEAPONTOP and WEAPONBOTTOM by RAISESPEED/LOWERSPEED.
Test: A_Lower on a psprite at sy=WEAPONTOP decreases sy toward WEAPONBOTTOM.
DONE marker: M13e.

### M13f — p_map.js: P_AimLineAttack
Read p_map.c lines 1023-1054. Port P_AimLineAttack into p_map.js. It sets S.linetarget
(see pointer decisions). It raycasts with P_PathTraverse / the blockmap iterator from
p_maputl.js. Add S.linetarget to doomstat.js.
Test: spawn a MT_POSSESSED in front of the player, P_AimLineAttack toward it sets
S.linetarget to that mobj. DONE marker: M13f.

### M13g — p_mobj.js: P_ExplodeMissile, P_SpawnPuff, P_SpawnBlood
Read p_mobj.c lines 88-107 and 805-860. Replace the P_ExplodeMissile stub (about line
636). Add P_SpawnPuff (812-835) and P_SpawnBlood (839-860). They use P_SpawnMobj,
P_SetMobjState, MT_PUFF / MT_BLOOD, P_Random.
Test: P_SpawnPuff at a point creates a mobj with type MT_PUFF. DONE marker: M13g.

### M13h — p_mobj.js: P_CheckMissileSpawn, P_SpawnMissile, P_SpawnPlayerMissile
Read p_mobj.c lines 862-988. Port P_CheckMissileSpawn (862-884), P_SpawnMissile
(886-930), P_SpawnPlayerMissile (931-988). P_SpawnPlayerMissile calls P_AimLineAttack
(from M13f) and uses MISSILERANGE.
Test: P_SpawnMissile(source, dest, MT_ROCKET) creates a mobj with type MT_ROCKET and
MF_MISSILE. DONE marker: M13h.

### M13i — p_inter.js: give functions
Read p_inter.c lines 66-331. Create game/src/p_inter.js. Port P_GiveAmmo (74-160),
P_GiveWeapon (168-220), P_GiveBody (229-242), P_GiveArmor (252-266), P_GiveCard
(274-283), P_GivePower (290-331). P_GiveAmmo uses the skill-scaled clipammo table and
the backpack doubling. P_GiveWeapon uses weaponinfo and sets weaponowned / pendingweapon.
Test (T13c): on skill 3 (S.gameskill=3), P_GiveAmmo(player, MT_CLIP) adds 10 to
player.ammo[am_clip]. DONE marker: M13i.

### M13j — p_inter.js: P_KillMobj
Read p_inter.c lines 663-758. Port P_KillMobj into p_inter.js. It calls P_DropWeapon
(p_pspr.js, from M13b), P_SpawnMobj, P_SetMobjState, P_Random, and drops MT_CLIP /
MT_SHOTGUN / MT_CHAINGUN with MF_DROPPED. Leave `// TODO M16: AM_Stop` where C calls
AM_Stop (automap is not ported).
Test: P_KillMobj(null, zombieman) sets MF_CORPSE on the target and spawns a MT_CLIP with
MF_DROPPED nearby. DONE marker: M13j.

### M13k — p_inter.js: P_DamageMobj
Read p_inter.c lines 760-917. Port P_DamageMobj into p_inter.js. It calls P_KillMobj
(M13j), P_SpawnBlood (M13g), P_Random, and P_DamageMobj's own pain/death logic. Then
delete the P_DamageMobj stub in p_map.js and import the real one from p_inter.js.
Test: P_DamageMobj(target, inflictor, source, 1000) on a mobj with health < 1000 calls
P_KillMobj (target gets MF_CORPSE). DONE marker: M13k.

### M13l — p_map.js: P_LineAttack
Read p_map.c lines 1063-1198. Port P_LineAttack into p_map.js. It raycasts, sets
S.linetarget, and calls P_DamageMobj (M13k) on hit. Then delete the P_LineAttack stub in
p_map.js and keep the real one.
Test: P_LineAttack at a MT_POSSESSED a few units away reduces its health (or kills it).
DONE marker: M13l.

### M13m — p_map.js: P_RadiusAttack
Read p_map.c lines 1206-1338. Port P_RadiusAttack into p_map.js. It has no M13 caller
(only p_enemy.c in M14), but port it for completeness. It calls P_DamageMobj.
Test: P_RadiusAttack(origin, ignore, 128) damages a MT_POSSESSED within the radius.
DONE marker: M13m.

### M13n — p_pspr.js: bullet/aim and pistol/shotgun fire actions
Read p_pspr.c lines 598-754. Port P_BulletSlope (601-619), P_GunShot (625-640),
A_FirePistol (646-662), A_FireShotgun (668-688), A_FireShotgun2 (695-726), A_FireCGun
(732-754). Register the A_* in ACTIONS. P_BulletSlope uses S.linetarget (M13f) and
P_AimLineAttack; P_GunShot uses P_LineAttack (M13l) and MISSILERANGE. Keep bulletslope
as a module let.
Test (T13a): with readyweapon=wp_pistol and ammo[am_clip]=50, A_FirePistol fires (a
puff/line attack happens) and ammo[am_clip] drops by 1. DONE marker: M13n.

### M13o — p_pspr.js: melee, missile, BFG and light actions
Read p_pspr.c lines 467-589 and 761-823. Port A_Punch (467-495), A_Saw (501-543),
A_FireMissile (550-557), A_FireBFG (563-570), A_FirePlasma (577-589), A_Light0 (761-764),
A_Light1 (766-769), A_Light2 (771-774), A_BFGSpray (781-811), A_BFGsound (817-823).
Register all in ACTIONS. A_BFGSpray is acp1 (mobj) and calls P_RadiusAttack (M13m); the
others are acp2 (player, psp). A_FireMissile/A_FirePlasma/A_FireBFG use P_SpawnPlayerMissile
(M13h). A_Saw uses P_CalcSwing (M13a).
Test: ACTIONS has A_Punch, A_Saw, A_FireMissile, A_FireBFG, A_FirePlasma, A_BFGSpray.
DONE marker: M13o.

### M13p — p_inter.js: P_TouchSpecialThing part 1
Read p_inter.c lines 333-500. Port the start of P_TouchSpecialThing into p_inter.js:
the MF_SPECIAL check, the toucher-is-player check, and the first group of cases (health
boosters, armor, weapons, ammo). End the function with a
`// M13q continues P_TouchSpecialThing here` comment where the range ends; the function
must still return normally.
Test: P_TouchSpecialThing on a MT_CLIP mobj adds ammo to the player (the clip case is in
this first half). DONE marker: M13p.

### M13q — P_TouchSpecialThing part 2 + wiring
Read p_inter.c lines 501-661. Add the remaining P_TouchSpecialThing cases (powerups,
armor helmets, MEGASPHERE, computers, etc.). Then delete the P_TouchSpecialThing stub in
p_map.js and import the real one. Wiring:
- p_user.js: fix the wp_* constants (see Known bug) and replace the two
  `// TODO M13: P_MovePsprites` notes with `P_MovePsprites(player)`.
- p_mobj.js: replace the `// C: P_SetupPsprites (p); — TODO M13` note with a real
  `P_SetupPsprites(p)` call (import from p_pspr.js).
Test: all existing tests still pass; P_TouchSpecialThing on a MT_ARMOR mobj sets
armorpoints. DONE marker: M13q.

### M13q-fix — finish M13q (code is already written, one test is broken)
M13q's 4th worker run already wrote the code but logged nothing. Do NOT rewrite it.
Facts (checked 2026-12-15 06:40):
- Already done in src: the p_inter.c 501-661 cases in p_inter.js (`S.P_TouchSpecialThing =
  P_TouchSpecialThing;` near line 568); PIT_CheckThing calls it through S; p_user.js lines
  ~183 and ~310 call `S.P_MovePsprites(player)`; p_mobj.js ~951 calls `S.P_SetupPsprites(p)`.
  The S indirection avoids an import cycle (like M13k). Keep it.
- The only failing test: `node game/tests/p_weap.test.mjs` → test "M13p: P_TouchSpecialThing first
  half — stim/armor pickups and guards" (file line ~1411). Error: `TypeError: Cannot read
  properties of undefined (reading 'sector')` at P_UnsetThingPosition (p_maputl.js:237) ←
  P_RemoveMobj (p_mobj.js:396) ← P_TouchSpecialThing (p_inter.js:894). The code is correct C
  behaviour now (a picked-up item is removed); the test's special mobj literals
  `{ z: 0, sprite: SPR_STIM, flags: 0 }` have no subsector.
Steps (one edit each, log a `- step:` line in PROGRESS.md after each):
1. Fix the TEST, not src: give every special mobj literal in that test the fields
   P_RemoveMobj needs, e.g. `flags: MF_NOSECTOR | MF_NOBLOCKMAP` plus whatever else P_RemoveMobj
   (p_mobj.js ~375-410) reads (spawnpoint, thinker fields). Read P_RemoveMobj first. Run the file.
2. Add a test: P_TouchSpecialThing on an MT_ARMOR (SPR_ARM1) mobj sets armorpoints, and one on
   SPR_CLIP adds ammo (the M13p note says M13q must add it).
3. Run all tests: `for f in game/tests/*.test.mjs; do node $f >/dev/null 2>&1 || echo FAIL $f; done`
   from the project root (tools.test.mjs fails if run from game/ — that is expected).
4. Write `## M13q DONE` in PROGRESS.md with the test count.
DONE marker: M13q.

### M13r — browser checks T13a/T13b/T13c and M13 DONE
Server: python3 http.server on 127.0.0.1:8100 serving the repo root (start it if
`curl -s -o /dev/null -w "%{http_code}" http://localhost:8100/game/index.html` is not
200). Use the test API window.__doom (pause, teleport, press, runTics, state, mobjs). Do:
- T13a: at MAP01 start, press('ControlLeft', 1) then runTics(12): the pistol fires
  (a puff mobj appears via mobjs(), or ammo[am_clip] drops by 1). Screenshot
  game/shots/M13-fire.png.
- T13b: weapon switching — press('Digit3', 1) (shotgun, not owned) then runTics(2):
  readyweapon stays wp_pistol. Give the player weaponowned[wp_shotgun]=true and
  pendingweapon, runTics, then press('Digit3',1) again: readyweapon becomes wp_shotgun.
- T13c: teleport onto a map-placed clip (type 2007) or call P_GiveAmmo(MT_CLIP) from the
  page on skill 3: ammo[am_clip] increases by 10.
Also press real keys once (not only the test API) to confirm walking still works.
Write "## M13r DONE", then "## M13 DONE", and set the M13 status row to done.
DONE marker: M13r.