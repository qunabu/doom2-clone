# 04 — Gameplay reference (where each number lives in the C source)

You do NOT invent gameplay values. Every value comes from the C file in the right column. The middle column is for checking your port: if your port gives a different number, your port is wrong.

## 1. Time and units

| what | value | source |
|---|---|---|
| tics per second | 35 | doomdef.h TICRATE |
| map unit | 1 unit = 1 pixel of a 1:1 texture; fixed point `<< 16` | m_fixed.h |
| player radius | 16 units | info.c mobjinfo[MT_PLAYER].radius |
| player height | 56 units | info.c mobjinfo[MT_PLAYER].height |
| eye height | 41 units | p_local.h VIEWHEIGHT |
| max step up | 24 units | p_map.c P_TryMove (`tmfloorz - thing->z > 24*FRACUNIT`) |
| gravity | 1 unit/tic² | p_local.h GRAVITY = FRACUNIT |
| friction | 0xE800 / 0x10000 = 0.90625 per tic | p_mobj.c FRICTION |
| max speed | 30 units/tic | p_local.h MAXMOVE |
| use range | 64 units | p_local.h USERANGE |
| melee range | 64 units | p_local.h MELEERANGE |
| missile range | 2048 units | p_local.h MISSILERANGE |
| view bob max | 16 units (0x100000) | p_user.c MAXBOB |

## 2. Player input -> ticcmd (g_game.c G_BuildTiccmd)

| what | value |
|---|---|
| forwardmove | walk 0x19 (25), run 0x32 (50) |
| sidemove | walk 0x18 (24), run 0x28 (40) |
| angleturn (keyboard) | walk 640, run 1280, first 6 tics of a turn: 320 (slowturntics = 6) |
| thrust | p_user.c P_MovePlayer: `P_Thrust(player, angle, cmd->forwardmove * 2048)` |
| mouse | `mousex = data2 * (mouseSensitivity + 5) / 10`, `cmd->angleturn -= mousex * 0x8`; default mouseSensitivity = 5 |
| run | Shift held, or `joybspeed` (ignore) |
| always-run | not in vanilla: do not add |

Resulting speeds (check in test T10e): walk terminal 8.33 units/tic, run terminal 16.67 units/tic, distance in the first 35 tics: walk ~214, run ~427 units.

## 3. Weapons (d_items.c weaponinfo, p_pspr.c actions, info.c states)

| slot | weapon | ammo | damage per bullet/pellet | source |
|---|---|---|---|---|
| 1 | fist | none | `(P_Random()%10+1)<<1`, x10 with berserk | A_Punch |
| 1 | chainsaw | none | `2*(P_Random()%10+1)` | A_Saw |
| 2 | pistol | bullets 1 | `5*(P_Random()%3+1)` | A_FirePistol, P_GunShot |
| 3 | shotgun | shells 1 | 7 pellets x `5*(P_Random()%3+1)` | A_FireShotgun |
| 3 | super shotgun | shells 2 | 20 pellets, spread | A_FireShotgun2 |
| 4 | chaingun | bullets 1 per shot | as pistol | A_FireCGun |
| 5 | rocket launcher | rockets 1 | 20*(rnd%8+1) direct + 128 radius | A_FireMissile, A_Explode |
| 6 | plasma | cells 1 | 5*(rnd%8+1) | A_FirePlasma |
| 7 | BFG9000 | cells 40 | see A_BFGSpray | A_FireBFG |

Start of level (G_PlayerReborn / P_SetupPsprites): health 100, pistol + fist, 50 bullets, ready weapon pistol.
Max ammo (no backpack): bullets 200, shells 50, rockets 50, cells 300 (d_items / p_inter.c maxammo).
Firing timing comes ONLY from the `states` tics of S_PISTOL*, S_SGUN*, ... Do not set timers by hand.

## 4. Monsters likely in MAP01 (exact list: `thingTypes` in game/tests/map01-facts.json)

| doomednum | monster | spawnhealth | speed | attack | source |
|---|---|---|---|---|---|
| 3004 | Zombieman (MT_POSSESSED) | 20 | 8 | hitscan, A_PosAttack | info.c, p_enemy.c |
| 9 | Shotgun guy (MT_SHOTGUY) | 30 | 8 | 3 pellets, A_SPosAttack | |
| 3001 | Imp (MT_TROOP) | 60 | 8 | fireball MT_TROOPSHOT / claw, A_TroopAttack | |
| 3002 | Demon (MT_SERGEANT) | 150 | 10 | bite, A_SargAttack | |

The full table is in info.c mobjinfo. Your generated `src/gen/info.js` must give these exact numbers (test T2c).

## 5. Things flags on spawn (p_mobj.c P_SpawnMapThing)

- Skill filter: `sk_baby`/`sk_easy` (0,1) need option bit 1; `sk_medium` (2) bit 2; `sk_hard`/`sk_nightmare` (3,4) bit 4. Thing with bit 16 is skipped in single player.
- Bit 8 = `MF_AMBUSH` (monster waits until it sees the player, ignores sound).
- Spawn angle: `ANG45 * (mthing.angle / 45)` (integer division).
- Spawn z: `ONFLOORZ` unless `MF_SPAWNCEILING` (ONCEILINGZ).
- Monster with `MF_COUNTKILL` increments `totalkills`; item with `MF_COUNTITEM` increments `totalitems`; sector special 9 increments `totalsecret`.

## 6. Damage floors and sector specials (p_spec.c P_PlayerInSpecialSector, P_SpawnSpecials, p_lights.c)

| special | effect |
|---|---|
| 1 | light blinks randomly (P_SpawnLightFlash) |
| 2 / 3 | strobe fast / slow |
| 4 | strobe fast + 20% damage every 32 tics |
| 5 | 10% damage (10 HP every 32 tics, when `!(leveltime & 0x1f)`) |
| 7 | 5% damage (5 HP) |
| 8 | glowing light |
| 9 | secret (counted when the player stands in it) |
| 10 | door closes after 30 s |
| 11 | 20% damage, god mode off, exit level when health <= 10 |
| 12 / 13 | sync strobe slow / fast |
| 14 | door opens after 5 min |
| 16 | 20% damage |
| 17 | fire flicker |

Radiation suit (`pw_ironfeet`) prevents damage from 5, 7, 16 and (mostly) 4.

## 7. Random numbers

Everything that the C code randomizes with `P_Random()` uses the same 256-value table in the same order. Never use `Math.random()` in game logic. `M_Random()` is used only for non-gameplay effects (menus, sound pitch variation, melt wipe).

## 8. Skill levels (g_game.c, doomdef.h skill_t)

0 "I'm too young to die", 1 "Hey, not too rough", 2 "Hurt me plenty" (default), 3 "Ultra-Violence", 4 "Nightmare!". Skill 0 and 4 give double ammo (p_inter.c P_GiveAmmo). Skill 0 halves damage taken (p_inter.c P_DamageMobj).
