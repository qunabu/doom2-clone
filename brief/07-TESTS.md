# 07 — Tests and checks

Two kinds of checks:
1. Node unit tests: `node --test game/tests/*.test.mjs` (files `game/tests/*.test.mjs`). They import the game modules directly; modules that touch `document` or `window` must not be imported by unit tests.
2. Browser checks: through the chrome-devtools MCP tools on `http://localhost:8100/game/index.html`. Use `evaluate_script` with the test API below and `take_screenshot` (save as `game/shots/<test id>.png`).

## 1. Test API (create in M10.3; parts before M10 as noted)

`game/src/testapi.js` sets `window.__doom`:

| member | returns / does |
|---|---|
| `ready` | `true` after the WAD and the level are loaded |
| `mapStats()` | `{ things, linedefs, sidedefs, vertexes, segs, ssectors, nodes, sectors }` (M5) |
| `state()` | `{ gamestate, gametic, map: 'MAP01', player: { x, y, z, angleDeg, health, armor, ammo: [b,s,c,r], readyweapon, sector, momx, momy }, kills, totalkills, items, totalitems }`; x/y/z in map units (`>> 16`), angleDeg = `angle / 2**32 * 360` |
| `press(code, tics)` | puts a keydown event for the browser `event.code` into the SAME queue i_input.js uses (`D_PostEvent`), runs `tics` game tics synchronously, then posts keyup. Returns `state()` |
| `runTics(n)` | runs n game tics synchronously (no input) and returns `state()` |
| `teleport(x, y, angleDeg)` | moves the player like p_telept.c (P_TeleportMove), sets the angle. For tests only |
| `soundLog` | array of the last 20 started sfx names (M15) |
| `mobjs(typeName)` | list of `{ type, x, y, health, state }` for living mobjs, `typeName` like `'MT_POSSESSED'` or `null` for all |
| `pause(on)` | stops/starts the requestAnimationFrame tic loop so that `runTics` is deterministic |

Rule: tests call `pause(true)` first, then `press`/`runTics`, so that real time does not add tics.

## 2. Unit tests (node)

| id | file | asserts |
|---|---|---|
| T1 | w_wad.test.mjs | see 01-PLAN M1.4 |
| T2a | fixed.test.mjs | the 4 values in 03-PORTING-RULES section 3; plus `FixedMul(-5 << 16, -(3 << 16)) === 15 << 16` and `FixedMul(0x7fffffff, 1 << 16) === 0x7fffffff` |
| T2b | tables.test.mjs | `finesine.length === 10240`, `finetangent.length === 4096`, `tantoangle.length === 2049`, `finesine[0] === 25`, `finesine[2047] === 65535` and `finesine[2048] === 65535` (the table is symmetric around 2047.5), `finecosine[0] === finesine[2048]`, `tantoangle[2048] === 0x20000000` |
| T2c | info.test.mjs | `mobjinfo` entry with `doomednum === 3004` has `spawnhealth === 20`, `radius === 20 * 65536`, `height === 56 * 65536`; entry 3001 has `spawnhealth === 60`; MT_PLAYER radius `16 * 65536`; `states.length` equals NUMSTATES from info.h |
| T2d | random.test.mjs | after `M_ClearRandom()`, the first 5 `P_Random()` values equal `rndtable[1..5]` (m_random.c increments the index before reading) |
| T4 | r_data.test.mjs | every name in `map01-facts.json` `wallTextures` gives `R_TextureNumForName(name) > 0`, every `flats` name gives `R_FlatNumForName(name) >= 0`; `R_TextureNumForName('-') === 0` |

Note for T2b: write the expected numbers by reading tables.c, not from memory. If the brief and tables.c disagree, tables.c wins; write a NOTE in PROGRESS.md.

## 3. Browser checks

Before each: navigate to the game URL (add `?warp=1&skill=3` once M16 exists, so the game starts MAP01 directly on skill 3 without the menu), wait until `__doom.ready === true`, call `__doom.pause(true)`.

| id | milestone | how | pass when |
|---|---|---|---|
| T5 | M5 | `__doom.mapStats()` | equals `counts` in map01-facts.json (things, linedefs, sidedefs, vertexes, segs, ssectors, nodes, sectors) |
| T5c | M5 | for each `thingTypes[].type`, find mobjinfo by doomednum | all found (types 1-4, 11 = player/deathmatch starts are not in mobjinfo: skip those) |
| T5d | M5 | see T4 run in the browser | no error |
| T10z | M10 | `state()` right after load | `player.x/y` = `player1Start.x/y`, `angleDeg` = `player1Start.angle` (±1), `z` = `player1Start.floor` |
| T10a | M10 | `press('ArrowLeft', 10)` | `angleDeg` increased by 20..40 degrees (slow turn first 6 tics: 320, then 640 units of `<<16`) |
| T10a2 | M10 | `press('ArrowRight', 10)` | `angleDeg` decreased by the same amount |
| T10b | M10 | `press('ArrowUp', 35)` from start | player moved > 100 units, unless blocked; screenshot shows the view moved |
| T10c | M10 | teleport facing the nearest one-sided wall at 64 units, `press('ArrowUp', 70)` | distance to the wall stays >= 16 (radius) |
| T10d | M10 | find a 2-sided line with floor step 1..24 between sectors, teleport in front, walk | `z` ends at the higher floor |
| T10e | M10 | teleport into the largest flat sector, `press('ArrowUp', 35)` | moved 190..240; with `ShiftLeft` held also: 380..470 |
| T10f | M10 | screenshots at tic 0 and tic 8 while walking | weapon sprite position differs (bob) |
| T11a | M11 | node script: for each `linedefSpecials` key n, `grep -rn "case $n:" game/src` | every n found |
| T11b | M11 | teleport 40 units in front of a door linedef (special 1/26-28/31-34/117/118 with a tag-less sector behind), face it, `press('Space', 1)`, `runTics(70)` | ceiling of the door sector rose; screenshots before/after |
| T11c | M11 | `runTics(8)` twice with screenshots facing an animated flat/texture | the image changed |
| T11d | M11 | teleport in front of the exit switch, `press('Space', 1)`, `runTics(2)` | `gameaction` was `ga_completed` (or gamestate became intermission) |
| T12 | M12 | screenshot | status bar shows 100% health, 50 bullets (start ammo), face |
| T13a | M13 | `press('ControlLeft', 20)` | bullets went from 50 to a value 47..49; soundLog includes `pistol` (after M15) |
| T13b | M13 | `press('Digit3', 1)` without shotgun | readyweapon stays pistol |
| T13c | M13 | teleport onto a clip (type 2007) | bullets +10 (skill 3) |
| T14a | M14 | `mobjs(null)` count of monsters | equals the sum of `skill3` over monster doomednums in map01-facts.json (monsters = mobjinfo entries with the MF_COUNTKILL flag) |
| T14b | M14 | teleport 300 units in front of a zombieman, `runTics(350)` | player health < 100 |
| T14c | M14 | face a zombieman, fire until it dies (max 10 shots) | its mobj is in a death state; a clip mobj spawned near it |
| T15a | M15 | fire once | soundLog has `pistol` |
| T15b | M15 | start a sound from a mobj to the player's left | the StereoPannerNode pan < 0 |
| T16a | M16 | load without `?warp`, screenshot, `press('Escape',1)`, screenshot, `press('Enter',1)` x2 | TITLEPIC, then menu with M_DOOM, then skill menu, then the level |
| T16b | M16 | trigger exit as in T11d, `runTics(200)` | screenshot shows intermission with CWILV00 and percentages |
| T16c | M16 | set player health 1 through `__doom`, run into an enemy or `teleport` into a 20% damage sector, wait for death, `press('Space',1)` | level restarted, health 100 |
| TR | all | `grep -rnE "fillRect|strokeRect|fillText|strokeText|\\.arc\\(|lineTo|createLinearGradient|createRadialGradient|Math\\.random" game/src` | no matches in any file (no exceptions) |
| TF | all | `list_console_messages` after 60 s of play | no errors |

## 4. Final run (M18)

1. `node --test game/tests/*.test.mjs` -> all pass.
2. Every browser check from section 3 in order -> all pass, screenshots in `game/shots/`.
3. TR and TF pass.
4. Manual checklist for the user (write it into PROGRESS.md, the user ticks it):
   - [ ] Real arrow keys turn left/right; mouse turns after clicking the canvas.
   - [ ] The game looks like Doom II at 320x200 scaled: pixelated, correct colors, status bar at the bottom.
   - [ ] Doors open with Space/E, the pistol fires with Ctrl/left mouse, sounds play.
   - [ ] MAP01 can be finished from start to exit switch on skill 3.
