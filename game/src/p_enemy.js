// port of p_enemy.c — monster AI (M14).
//
// LEAF module: nothing in game/src/ imports this file except main.js (side-
// effect import, M14r) and tests, so no import cycle is possible and the
// M13k S-forwarder pattern is NOT needed here. All imports are direct.
//
// M14c: dirtype_t enum + opposite[]/diags[] LUT, soundtarget global,
// P_RecursiveSound and P_NoiseAlert (p_enemy.c 51-166).
// M14d: P_CheckMeleeRange and P_CheckMissileRange (p_enemy.c 174-262).
// M14i: A_PosAttack, A_SPosAttack, A_CPosAttack, A_CPosRefire, A_SpidRefire,
// A_BspiAttack — basic hitscan/missile attacks (p_enemy.c 802-912).
// M14j: A_TroopAttack, A_SargAttack, A_HeadAttack, A_CyberAttack,
// A_BruisAttack — melee/missile monster attacks (p_enemy.c 913-1001).
// M14k: A_SkelMissile, A_Tracer, A_SkelWhoosh, A_SkelFist — skeleton missile
// + tracer steering (p_enemy.c 1002-1122).
// M14p: A_Hoof, A_Metal, A_BabyMetal + the double-barrel shotgun psprite
// actions A_OpenShotgun2, A_LoadShotgun2, A_CloseShotgun2 (p_enemy.c
// 1759-1807).
import { S } from './doomstat.js';
import { sides, ML_TWOSIDED, ML_SOUNDBLOCK, bmaporgx, bmaporgy, MAXRADIUS, MAPBLOCKSHIFT } from './p_setup.js';
import { P_LineOpening, openrange, P_AproxDistance, P_BlockThingsIterator, P_SetThingPosition, P_UnsetThingPosition } from './p_maputl.js';
import { MELEERANGE, P_TryMove, floatok, tmfloorz, spechit, numspechit, P_AimLineAttack, P_LineAttack, P_CheckPosition, P_RadiusAttack, P_TeleportMove } from './p_map.js';
import { P_CheckSight } from './p_sight.js';
import { MF_JUSTHIT, MF_FLOAT, MF_INFLOAT, FLOATSPEED, P_MobjThinker, MF_SOLID, ACTIONS, P_SetMobjState, MF_JUSTATTACKED, MF_AMBUSH, MF_SHADOW, MF_SHOOTABLE, P_SpawnMissile, P_SpawnPuff, P_SpawnMobj, MF_CORPSE, MF_SKULLFLY, P_RemoveMobj } from './p_mobj.js';
import { MT_VILE, MT_UNDEAD, MT_CYBORG, MT_SPIDER, MT_SKULL, MT_FATSHOT, MT_ARACHPLAZ, MT_TROOPSHOT, MT_HEADSHOT, MT_ROCKET, MT_BRUISERSHOT, MT_TRACER, MT_SMOKE, MT_FIRE, S_VILE_HEAL1, S_NULL, mobjinfo, MT_FATSO, MT_BABY, MT_BRUISER, MT_BOSSTARGET, MT_SPAWNFIRE, MT_SPAWNSHOT, MT_TROOP, MT_SERGEANT, MT_SHADOWS, MT_PAIN, MT_HEAD, MT_KNIGHT, S_BRAINEXPLODE1 } from './gen/info.js';
import { P_Random } from './m_random.js';
import { FRACUNIT, FixedMul } from './m_fixed.js';
import { P_UseSpecialLine } from './p_switch.js';
// M14g: P_LookForPlayers / A_KeenDie (p_enemy.js stays a leaf — nothing in
// src/ imports it except main.js (M14r) and tests, so no import cycle).
import { players, playeringame, netgame, fastparm, G_ExitLevel, gameepisode } from './g_game.js';
import { EV_DoDoor, open, blazeOpen } from './p_doors.js';
// M14o: A_BossDeath's victory floor/door specials.
import { EV_DoFloor, lowerFloorToLowest, raiseToTexture } from './p_floor.js';
import { thinkerlist } from './p_tick.js';
import { R_PointToAngle2 } from './r_main.js';
import { ANG90, ANG180, ANG270, sk_nightmare, sk_easy, ANGLETOFINESHIFT, MAXPLAYERS } from './tables.js';
import { sfx_posit1, sfx_posit2, sfx_posit3, sfx_bgsit1, sfx_bgsit2, sfx_pistol, sfx_shotgn, sfx_claw, sfx_skeswg, sfx_skepch, sfx_vilatk, sfx_flamst, sfx_flame, sfx_barexp, sfx_slop, sfx_manatk, sfx_podth1, sfx_podth2, sfx_podth3, sfx_bgdth1, sfx_bgdth2, sfx_hoof, sfx_metal, sfx_bspwlk, sfx_dbopn, sfx_dbload, sfx_dbcls, sfx_bossit, sfx_bospn, sfx_bosdth, sfx_bospit, sfx_boscub, sfx_telept, sfx_pldeth, sfx_pdiehi } from './gen/sounds.js';
// M14j: P_DamageMobj for the melee attacks — direct import (p_inter.js is a
// leaf w.r.t. p_enemy.js; no cycle).
import { P_DamageMobj } from './p_inter.js';
// M14i: MISSILERANGE for the hitscan attacks.
import { MISSILERANGE, A_ReFire } from './p_pspr.js';
// M14k: finecosine/finesine for A_Tracer's direction recomputation.
import { finecosine, finesine } from './gen/tables.js';
// M15: monster sounds — direct import (p_enemy.js is a leaf: nothing in src/
// imports it except main.js, and s_sound.js does not import p_enemy.js, so
// no cycle).
import { S_StartSound } from './s_sound.js';

// port of p_enemy.c dirtype_t enum (51-64).
export const DI_EAST = 0;
export const DI_NORTHEAST = 1;
export const DI_NORTH = 2;
export const DI_NORTHWEST = 3;
export const DI_WEST = 4;
export const DI_SOUTHWEST = 5;
export const DI_SOUTH = 6;
export const DI_SOUTHEAST = 7;
export const DI_NODIR = 8;
export const NUMDIRS = 9;

// port of p_enemy.c opposite[] (70-74).
export const opposite = [
  DI_WEST, DI_SOUTHWEST, DI_SOUTH, DI_SOUTHEAST,
  DI_EAST, DI_NORTHEAST, DI_NORTH, DI_NORTHWEST, DI_NODIR
];

// port of p_enemy.c diags[] (76-79).
export const diags = [
  DI_NORTHWEST, DI_NORTHEAST, DI_SOUTHWEST, DI_SOUTHEAST
];

// port of p_enemy.c soundtarget (103).
let soundtarget = null;

// port of p_enemy.c P_RecursiveSound (105-151).
// Called by P_NoiseAlert. Recursively traverse adjacent sectors,
// sound blocking lines cut off traversal.
function P_RecursiveSound(sec, soundblocks) {
  // wake up all monsters in this sector
  if (sec.validcount === S.validcount
      && sec.soundtraversed <= soundblocks + 1) {
    return; // already flooded
  }

  sec.validcount = S.validcount;
  sec.soundtraversed = soundblocks + 1;
  sec.soundtarget = soundtarget;

  for (let i = 0; i < sec.linecount; i++) {
    const check = sec.lines[i];
    if (!(check.flags & ML_TWOSIDED)) continue;

    P_LineOpening(check);

    // openrange is a live `export let` in p_maputl.js — read at call time.
    if (openrange <= 0) continue; // closed door

    let other;
    if (sides[check.sidenum[0]].sector === sec) {
      other = sides[check.sidenum[1]].sector;
    } else {
      other = sides[check.sidenum[0]].sector;
    }

    if (check.flags & ML_SOUNDBLOCK) {
      if (!soundblocks) P_RecursiveSound(other, 1);
    } else {
      P_RecursiveSound(other, soundblocks);
    }
  }
}

// port of p_enemy.c P_NoiseAlert (158-166).
// If a monster yells at a player, it will alert other monsters to the player.
export function P_NoiseAlert(target, emmiter) {
  soundtarget = target;
  S.validcount++;
  P_RecursiveSound(emmiter.subsector.sector, 0);
}

// port of p_enemy.c P_CheckMeleeRange (174-193).
// Returns true if the actor's target is close enough to hit with a melee
// attack AND in line of sight.
export function P_CheckMeleeRange(actor) {
  if (!actor.target)
    return false;

  const pl = actor.target;
  const dist = P_AproxDistance(pl.x - actor.x, pl.y - actor.y);

  if (dist >= ((MELEERANGE - 20 * FRACUNIT + pl.info.radius) | 0))
    return false;

  if (!P_CheckSight(actor, actor.target))
    return false;

  return true;
}

// port of p_enemy.c P_CheckMissileRange (197-262).
// Returns true if the actor should fire a missile at its target. Random:
// the distance-based probability gate uses P_Random.
export function P_CheckMissileRange(actor) {
  let dist;

  if (!P_CheckSight(actor, actor.target))
    return false;

  if (actor.flags & MF_JUSTHIT) {
    // the target just hit the enemy, so fight back!
    actor.flags &= ~MF_JUSTHIT;
    return true;
  }

  if (actor.reactiontime)
    return false; // do not attack yet

  // OPTIMIZE: get this from a global checksight
  dist = (P_AproxDistance(actor.x - actor.target.x,
    actor.y - actor.target.y) - 64 * FRACUNIT) | 0;

  if (!actor.info.meleestate)
    dist -= 128 * FRACUNIT; // no melee attack, so fire more

  dist >>= 16;

  if (actor.type === MT_VILE) {
    if (dist > 14 * 64)
      return false; // too far away
  }

  if (actor.type === MT_UNDEAD) {
    if (dist < 196)
      return false; // close for fist attack
    dist >>= 1;
  }

  if (actor.type === MT_CYBORG
    || actor.type === MT_SPIDER
    || actor.type === MT_SKULL) {
    dist >>= 1;
  }

  if (dist > 200)
    dist = 200;

  if (actor.type === MT_CYBORG && dist > 160)
    dist = 160;

  if (P_Random() < dist)
    return false;

  return true;
}

// port of p_enemy.c xspeed[]/yspeed[] (264-265).
export const xspeed = [FRACUNIT, 47000, 0, -47000, -FRACUNIT, -47000, 0, 47000];
export const yspeed = [0, 47000, FRACUNIT, 47000, 0, -47000, -FRACUNIT, -47000];

// p_enemy.c ~270: #define MAXSPECIALCROSS 8 — comment only; the spechit[]
// array itself lives in p_map.js (exported and imported above).
const MAXSPECIALCROSS = 8;

// port of p_enemy.c P_Move (272-347).
// Moves the actor one step in its movedir direction. If the move is blocked,
// tries to open any special lines that were hit (P_UseSpecialLine). The
// spechit[]/numspechit globals are reset by P_CheckPosition before every
// P_TryMove; ES module imports are read-only, so the loop below uses a local
// counter and never writes the global back.
export function P_Move(actor) {
  let tryx;
  let tryy;
  let try_ok;
  let good;

  if (actor.movedir === DI_NODIR)
    return false;

  if ((actor.movedir >>> 0) >= 8)
    throw new Error('Weird actor->movedir!'); // C: I_Error

  tryx = (actor.x + FixedMul(actor.info.speed, xspeed[actor.movedir])) | 0;
  tryy = (actor.y + FixedMul(actor.info.speed, yspeed[actor.movedir])) | 0;

  try_ok = P_TryMove(actor, tryx, tryy);

  if (!try_ok) {
    // open any specials
    if ((actor.flags & MF_FLOAT) && floatok) {
      // must adjust height
      if (actor.z < tmfloorz)
        actor.z += FLOATSPEED;
      else
        actor.z -= FLOATSPEED;

      actor.flags |= MF_INFLOAT;
      return true;
    }

    if (!numspechit)
      return false;

    actor.movedir = DI_NODIR;
    good = false;
    let n = numspechit;
    while (n-- > 0) {
      const ld = spechit[n];
      // if the special is not a door that can be opened, return false
      if (P_UseSpecialLine(actor, ld, 0))
        good = true;
    }
    return good;
  } else {
    actor.flags &= ~MF_INFLOAT;
  }

  if (!(actor.flags & MF_FLOAT))
    actor.z = actor.floorz;
  return true;
}

// port of p_enemy.c P_TryWalk (349-361).
// Attempts to move the actor in its current movedir direction. Returns false
// if blocked by a wall or actor; returns true and sets movecount if the move
// is clear or blocked only by a door (which P_Move opens).
export function P_TryWalk(actor) {
  if (!P_Move(actor)) {
    return false;
  }

  actor.movecount = P_Random() & 15;
  return true;
}

// port of p_enemy.c P_NewChaseDir (363-492).
// Picks a new movedir for the actor to chase its target. Tries the direct
// diagonal route first, then the two axis directions, then the old direction,
// then a (randomly ordered) sweep of all eight directions, then the turnaround.
// Falls back to DI_NODIR when nothing is walkable.
export function P_NewChaseDir(actor) {
  if (!actor.target) {
    throw new Error('P_NewChaseDir: called with no target'); // C: I_Error
  }

  const d = [0, 0, 0]; // C: dirtype_t d[3]; only d[1]/d[2] are ever used

  const olddir = actor.movedir;
  const turnaround = opposite[olddir];

  const deltax = actor.target.x - actor.x;
  const deltay = actor.target.y - actor.y;

  if (deltax > 10 * FRACUNIT) d[1] = DI_EAST;
  else if (deltax < -10 * FRACUNIT) d[1] = DI_WEST;
  else d[1] = DI_NODIR;

  if (deltay < -10 * FRACUNIT) d[2] = DI_SOUTH;
  else if (deltay > 10 * FRACUNIT) d[2] = DI_NORTH;
  else d[2] = DI_NODIR;

  // try direct route
  if (d[1] !== DI_NODIR && d[2] !== DI_NODIR) {
    actor.movedir = diags[((deltay < 0) << 1) + (deltax > 0)];
    if (actor.movedir !== turnaround && P_TryWalk(actor)) return;
  }

  // try other directions
  if (P_Random() > 200 || Math.abs(deltay) > Math.abs(deltax)) {
    const tdir = d[1];
    d[1] = d[2];
    d[2] = tdir;
  }

  if (d[1] === turnaround) d[1] = DI_NODIR;
  if (d[2] === turnaround) d[2] = DI_NODIR;

  if (d[1] !== DI_NODIR) {
    actor.movedir = d[1];
    if (P_TryWalk(actor)) {
      // either moved forward or attacked
      return;
    }
  }

  if (d[2] !== DI_NODIR) {
    actor.movedir = d[2];
    if (P_TryWalk(actor)) return;
  }

  // there is no direct path to the player, so pick another direction.
  if (olddir !== DI_NODIR) {
    actor.movedir = olddir;
    if (P_TryWalk(actor)) return;
  }

  // randomly determine direction of search
  if (P_Random() & 1) {
    for (let tdir = DI_EAST; tdir <= DI_SOUTHEAST; tdir++) {
      if (tdir !== turnaround) {
        actor.movedir = tdir;
        if (P_TryWalk(actor)) return;
      }
    }
  } else {
    for (let tdir = DI_SOUTHEAST; tdir !== (DI_EAST - 1); tdir--) {
      if (tdir !== turnaround) {
        actor.movedir = tdir;
        if (P_TryWalk(actor)) return;
      }
    }
  }

  if (turnaround !== DI_NODIR) {
    actor.movedir = turnaround;
    if (P_TryWalk(actor)) return;
  }

  actor.movedir = DI_NODIR; // can not move
}

// port of p_enemy.c P_LookForPlayers (498-560).
// If allaround is false, only look 180 degrees in front.
// Returns true if a player is targeted.
export function P_LookForPlayers(actor, allaround) {
  // C: sector = actor->subsector->sector; — assigned but never read in C.
  let c = 0;
  const stop = (actor.lastlook - 1) & 3;

  // C: for (;;) { body } actor->lastlook = (actor->lastlook+1)&3 — the
  // increment runs at the end of every iteration, including `continue`.
  for (;;) {
    if (!playeringame[actor.lastlook]) {
      actor.lastlook = (actor.lastlook + 1) & 3;
      continue;
    }

    if (c++ === 2 || actor.lastlook === stop) {
      // done looking
      return false;
    }

    const player = players[actor.lastlook];

    if (player.health <= 0) {
      // dead
      actor.lastlook = (actor.lastlook + 1) & 3;
      continue;
    }

    if (!P_CheckSight(actor, player.mo)) {
      // out of sight
      actor.lastlook = (actor.lastlook + 1) & 3;
      continue;
    }

    if (!allaround) {
      // angle_t subtraction wraps unsigned
      const an = ((R_PointToAngle2(actor.x, actor.y, player.mo.x, player.mo.y) - actor.angle) >>> 0);

      if (an > ANG90 && an < ANG270) {
        const dist = P_AproxDistance(player.mo.x - actor.x, player.mo.y - actor.y);
        // if real close, react anyway
        if (dist > MELEERANGE) {
          // behind back
          actor.lastlook = (actor.lastlook + 1) & 3;
          continue;
        }
      }
    }

    actor.target = player.mo;
    return true;
  }
}

// port of p_enemy.c A_Fall (1585-1596).
// Ported early (M14g) because A_KeenDie calls it; M14n ports the remaining
// scream/pain/explode actions and finds this one already done.
export function A_Fall(actor) {
  // actor is on ground, it can be walked over
  actor.flags &= ~MF_SOLID;
  // So change this if corpse objects are meant to be obstacles.
}

ACTIONS.A_Fall = A_Fall;

// port of p_enemy.c A_KeenDie (566-602).
// DOOM II special, map 32. Uses special tag 666.
export function A_KeenDie(mo) {
  A_Fall(mo);

  // scan the remaining thinkers to see if all Keens are dead
  for (let th = thinkerlist.head.next; th !== thinkerlist.head; th = th.next) {
    if (th.function !== P_MobjThinker) continue;

    // C: mo2 = (mobj_t *)th — the mobj IS the thinker node
    const mo2 = th;
    if (mo2 !== mo && mo2.type === mo.type && mo2.health > 0) {
      // other Keen not dead
      return;
    }
  }

  // C: line_t junk; junk.tag = 666; EV_DoDoor(&junk, open);
  const junk = { tag: 666 };
  EV_DoDoor(junk, open);
}

ACTIONS.A_KeenDie = A_KeenDie;

// port of p_enemy.c A_Look (604-670).
export function A_Look(actor) {
  actor.threshold = 0; // any shot will wake up
  const targ = actor.subsector.sector.soundtarget;

  // C uses `goto seeyou`; restructured with a flag (same control flow).
  let seeyou = false;
  if (targ && (targ.flags & MF_SHOOTABLE)) {
    actor.target = targ;
    if (actor.flags & MF_AMBUSH) {
      if (P_CheckSight(actor, actor.target)) seeyou = true;
    } else {
      seeyou = true;
    }
  }
  if (!seeyou && !P_LookForPlayers(actor, false)) return;

  // go into chase state
  if (actor.info.seesound) {
    let sound;
    switch (actor.info.seesound) {
      case sfx_posit1:
      case sfx_posit2:
      case sfx_posit3:
        sound = sfx_posit1 + (P_Random() % 3);
        break;
      case sfx_bgsit1:
      case sfx_bgsit2:
        sound = sfx_bgsit1 + (P_Random() % 2);
        break;
      default:
        sound = actor.info.seesound;
        break;
    }
    // C: full volume for spider/cyber, else attached to the actor.
    const fullVolume = actor.type === MT_SPIDER || actor.type === MT_CYBORG;
    S_StartSound(fullVolume ? null : actor, sound);
  }

  P_SetMobjState(actor, actor.info.seestate);
}

ACTIONS.A_Look = A_Look;

// port of p_enemy.c A_Chase (672-780).
// Actor has a melee attack, so it tries to close as fast as possible.
export function A_Chase(actor) {
  if (actor.reactiontime) actor.reactiontime--;

  // modify target threshold
  if (actor.threshold) {
    if (!actor.target || actor.target.health <= 0) {
      actor.threshold = 0;
    } else {
      actor.threshold--;
    }
  }

  // turn towards movement direction if not there yet
  if (actor.movedir < 8) {
    // C: actor->angle &= (7<<29); JS & coerces to int32, >>> 0 restores uint32.
    actor.angle = (actor.angle & (7 << 29)) >>> 0;
    // C: int delta = actor->angle - (actor->movedir << 29);
    const delta = (actor.angle - ((actor.movedir << 29) >>> 0)) | 0;
    if (delta > 0) {
      actor.angle = (actor.angle - (ANG90 / 2)) >>> 0;
    } else if (delta < 0) {
      actor.angle = (actor.angle + (ANG90 / 2)) >>> 0;
    }
  }

  if (!actor.target || !(actor.target.flags & MF_SHOOTABLE)) {
    // look for a new target
    if (P_LookForPlayers(actor, true)) return; // got a new target

    P_SetMobjState(actor, actor.info.spawnstate);
    return;
  }

  // do not attack twice in a row
  if (actor.flags & MF_JUSTATTACKED) {
    actor.flags &= ~MF_JUSTATTACKED;
    if (S.gameskill !== sk_nightmare && !fastparm) P_NewChaseDir(actor);
    return;
  }

  // check for melee attack
  if (actor.info.meleestate && P_CheckMeleeRange(actor)) {
    if (actor.info.attacksound) {
      S_StartSound(actor, actor.info.attacksound);
    }

    P_SetMobjState(actor, actor.info.meleestate);
    return;
  }

  // check for missile attack
  if (actor.info.missilestate) {
    // C: if (gameskill < sk_nightmare && !fastparm && actor->movecount) goto nomissile;
    // C: if (!P_CheckMissileRange(actor)) goto nomissile;
    const skipMissile = (S.gameskill < sk_nightmare && !fastparm && actor.movecount)
      || !P_CheckMissileRange(actor);
    if (!skipMissile) {
      P_SetMobjState(actor, actor.info.missilestate);
      actor.flags |= MF_JUSTATTACKED;
      return;
    }
    // else: fall through to nomissile
  }

  // nomissile:
  // possibly choose another target
  if (netgame && !actor.threshold && !P_CheckSight(actor, actor.target)) {
    if (P_LookForPlayers(actor, true)) return; // got a new target
  }

  // chase towards player
  if (--actor.movecount < 0 || !P_Move(actor)) {
    P_NewChaseDir(actor);
  }

  // make active sound
  if (actor.info.activesound && P_Random() < 3) {
    S_StartSound(actor, actor.info.activesound);
  }
}

ACTIONS.A_Chase = A_Chase;

// port of p_enemy.c A_FaceTarget (782-800).
export function A_FaceTarget(actor) {
  if (!actor.target) return;

  actor.flags &= ~MF_AMBUSH;

  actor.angle = R_PointToAngle2(actor.x, actor.y, actor.target.x, actor.target.y);

  if (actor.target.flags & MF_SHADOW) {
    // C: actor->angle += (P_Random()-P_Random())<<21;
    actor.angle = (actor.angle + ((P_Random() - P_Random()) << 21)) >>> 0;
  }
}

ACTIONS.A_FaceTarget = A_FaceTarget;

// port of p_enemy.c A_PosAttack (802-820).
export function A_PosAttack(actor) {
  if (!actor.target) return;

  A_FaceTarget(actor);
  let angle = actor.angle;
  const slope = P_AimLineAttack(actor, angle, MISSILERANGE);

  S_StartSound(actor, sfx_pistol);
  // C: angle += (P_Random()-P_Random())<<20;
  angle = (angle + ((P_Random() - P_Random()) << 20)) >>> 0;
  const damage = ((P_Random() % 5) + 1) * 3;
  P_LineAttack(actor, angle, MISSILERANGE, slope, damage);
}

ACTIONS.A_PosAttack = A_PosAttack;

// port of p_enemy.c A_SPosAttack (821-844).
export function A_SPosAttack(actor) {
  if (!actor.target) return;

  S_StartSound(actor, sfx_shotgn);
  A_FaceTarget(actor);
  const bangle = actor.angle;
  const slope = P_AimLineAttack(actor, bangle, MISSILERANGE);

  for (let i = 0; i < 3; i++) {
    // C: angle = bangle + ((P_Random()-P_Random())<<20);
    const angle = (bangle + ((P_Random() - P_Random()) << 20)) >>> 0;
    const damage = ((P_Random() % 5) + 1) * 3;
    P_LineAttack(actor, angle, MISSILERANGE, slope, damage);
  }
}

ACTIONS.A_SPosAttack = A_SPosAttack;

// port of p_enemy.c A_CPosAttack (845-864).
export function A_CPosAttack(actor) {
  if (!actor.target) return;

  S_StartSound(actor, sfx_shotgn);
  A_FaceTarget(actor);
  const bangle = actor.angle;
  const slope = P_AimLineAttack(actor, bangle, MISSILERANGE);

  // C: angle = bangle + ((P_Random()-P_Random())<<20);
  const angle = (bangle + ((P_Random() - P_Random()) << 20)) >>> 0;
  const damage = ((P_Random() % 5) + 1) * 3;
  P_LineAttack(actor, angle, MISSILERANGE, slope, damage);
}

ACTIONS.A_CPosAttack = A_CPosAttack;

// port of p_enemy.c A_CPosRefire (865-881).
export function A_CPosRefire(actor) {
  // keep firing unless target got out of sight
  A_FaceTarget(actor);

  if (P_Random() < 40) return;

  if (!actor.target
    || actor.target.health <= 0
    || !P_CheckSight(actor, actor.target)) {
    P_SetMobjState(actor, actor.info.seestate);
  }
}

ACTIONS.A_CPosRefire = A_CPosRefire;

// port of p_enemy.c A_SpidRefire (882-897).
export function A_SpidRefire(actor) {
  // keep firing unless target got out of sight
  A_FaceTarget(actor);

  if (P_Random() < 10) return;

  if (!actor.target
    || actor.target.health <= 0
    || !P_CheckSight(actor, actor.target)) {
    P_SetMobjState(actor, actor.info.seestate);
  }
}

ACTIONS.A_SpidRefire = A_SpidRefire;

// port of p_enemy.c A_BspiAttack (898-912).
export function A_BspiAttack(actor) {
  if (!actor.target) return;

  A_FaceTarget(actor);

  // launch a missile
  P_SpawnMissile(actor, actor.target, MT_ARACHPLAZ);
}

ACTIONS.A_BspiAttack = A_BspiAttack;

// port of p_enemy.c A_TroopAttack (913-934).
export function A_TroopAttack(actor) {
  if (!actor.target) return;

  A_FaceTarget(actor);
  if (P_CheckMeleeRange(actor)) {
    S_StartSound(actor, sfx_claw);
    const damage = ((P_Random() % 8) + 1) * 3;
    P_DamageMobj(actor.target, actor, actor, damage);
    return;
  }

  // launch a missile
  P_SpawnMissile(actor, actor.target, MT_TROOPSHOT);
}

ACTIONS.A_TroopAttack = A_TroopAttack;

// port of p_enemy.c A_SargAttack (935-949).
export function A_SargAttack(actor) {
  if (!actor.target) return;

  A_FaceTarget(actor);
  if (P_CheckMeleeRange(actor)) {
    const damage = ((P_Random() % 10) + 1) * 4;
    P_DamageMobj(actor.target, actor, actor, damage);
  }
}

ACTIONS.A_SargAttack = A_SargAttack;

// port of p_enemy.c A_HeadAttack (950-968).
export function A_HeadAttack(actor) {
  if (!actor.target) return;

  A_FaceTarget(actor);
  if (P_CheckMeleeRange(actor)) {
    const damage = ((P_Random() % 6) + 1) * 10;
    P_DamageMobj(actor.target, actor, actor, damage);
    return;
  }

  // launch a missile
  P_SpawnMissile(actor, actor.target, MT_HEADSHOT);
}

ACTIONS.A_HeadAttack = A_HeadAttack;

// port of p_enemy.c A_CyberAttack (969-978).
export function A_CyberAttack(actor) {
  if (!actor.target) return;

  A_FaceTarget(actor);
  P_SpawnMissile(actor, actor.target, MT_ROCKET);
}

ACTIONS.A_CyberAttack = A_CyberAttack;

// port of p_enemy.c A_BruisAttack (979-1001).
export function A_BruisAttack(actor) {
  if (!actor.target) return;

  if (P_CheckMeleeRange(actor)) {
    S_StartSound(actor, sfx_claw);
    const damage = ((P_Random() % 8) + 1) * 10;
    P_DamageMobj(actor.target, actor, actor, damage);
    return;
  }

  // launch a missile
  P_SpawnMissile(actor, actor.target, MT_BRUISERSHOT);
}

ACTIONS.A_BruisAttack = A_BruisAttack;

// port of p_enemy.c A_SkelMissile (1002-1017).
export function A_SkelMissile(actor) {
  if (!actor.target) return;

  A_FaceTarget(actor);
  actor.z += 16 * FRACUNIT; // so missile spawns higher
  const mo = P_SpawnMissile(actor, actor.target, MT_TRACER);
  actor.z -= 16 * FRACUNIT; // back to normal

  mo.x += mo.momx;
  mo.y += mo.momy;
  mo.tracer = actor.target;
}

ACTIONS.A_SkelMissile = A_SkelMissile;

// port of p_enemy.c TRACEANGLE (1019).
let TRACEANGLE = 0xc000000;

// port of p_enemy.c A_Tracer (1021-1091).
export function A_Tracer(actor) {
  if (S.gametic & 3) return;

  // spawn a puff of smoke behind the rocket
  P_SpawnPuff(actor.x, actor.y, actor.z);

  const th = P_SpawnMobj(actor.x - actor.momx, actor.y - actor.momy, actor.z, MT_SMOKE);

  th.momz = FRACUNIT;
  th.tics -= P_Random() & 3;
  if (th.tics < 1) th.tics = 1;

  // adjust direction
  const dest = actor.tracer;

  if (!dest || dest.health <= 0) return;

  // change angle — angle_t wraps mod 2^32, so the C unsigned compares
  // `exact - actor->angle > 0x80000000` become `(exact - actor.angle) >>> 0`.
  let exact = R_PointToAngle2(actor.x, actor.y, dest.x, dest.y);

  if (exact !== actor.angle) {
    if (((exact - actor.angle) >>> 0) > 0x80000000) {
      actor.angle = (actor.angle - TRACEANGLE) >>> 0;
      if (((exact - actor.angle) >>> 0) < 0x80000000) actor.angle = exact;
    } else {
      actor.angle = (actor.angle + TRACEANGLE) >>> 0;
      if (((exact - actor.angle) >>> 0) > 0x80000000) actor.angle = exact;
    }
  }

  exact = actor.angle >>> ANGLETOFINESHIFT;
  actor.momx = FixedMul(actor.info.speed, finecosine[exact]);
  actor.momy = FixedMul(actor.info.speed, finesine[exact]);

  // change slope — C divides fixed_t (int) by fixed_t (int): integer division.
  let dist = P_AproxDistance(dest.x - actor.x, dest.y - actor.y);

  dist = (dist / actor.info.speed) | 0;

  if (dist < 1) dist = 1;
  const slope = ((dest.z + 40 * FRACUNIT - actor.z) / dist) | 0;

  if (slope < actor.momz) actor.momz -= FRACUNIT / 8;
  else actor.momz += FRACUNIT / 8;
}

ACTIONS.A_Tracer = A_Tracer;

// port of p_enemy.c A_SkelWhoosh (1093-1099).
export function A_SkelWhoosh(actor) {
  if (!actor.target) return;
  A_FaceTarget(actor);
  S_StartSound(actor, sfx_skeswg);
}

ACTIONS.A_SkelWhoosh = A_SkelWhoosh;

// port of p_enemy.c A_SkelFist (1101-1122).
export function A_SkelFist(actor) {
  if (!actor.target) return;

  A_FaceTarget(actor);

  if (P_CheckMeleeRange(actor)) {
    const damage = ((P_Random() % 10) + 1) * 6;
    S_StartSound(actor, sfx_skepch);
    P_DamageMobj(actor.target, actor, actor, damage);
  }
}

ACTIONS.A_SkelFist = A_SkelFist;

// --- M14l: archvile (p_enemy.c 1124-1349) ---

// port of p_enemy.c file-local globals (1124-1127).
let corpsehit = null;
let vileobj = null;
let viletryx = 0;
let viletryy = 0;

// port of p_enemy.c PIT_VileCheck (1129-1165).
// Block-iterator callback: returns false (stop iterating) when `thing` is a
// corpse the archvile can raise, true (keep checking) otherwise.
export function PIT_VileCheck(thing) {
  if (!(thing.flags & MF_CORPSE)) return true; // not a monster

  if (thing.tics !== -1) return true; // not lying still yet

  if (thing.info.raisestate === S_NULL) return true; // no raise state

  const maxdist = (thing.info.radius + mobjinfo[MT_VILE].radius) | 0;

  if (
    Math.abs(thing.x - viletryx) > maxdist ||
    Math.abs(thing.y - viletryy) > maxdist
  )
    return true; // not actually touching

  corpsehit = thing;
  corpsehit.momx = corpsehit.momy = 0;
  corpsehit.height <<= 2;
  const check = P_CheckPosition(corpsehit, corpsehit.x, corpsehit.y);
  corpsehit.height >>= 2;

  if (!check) return true; // doesn't fit here

  return false; // got one, so stop checking
}

// port of p_enemy.c A_VileChase (1167-1231).
// Check for resurrecting a body: scan the blockmap around the point in front
// of the archvile for a raisable corpse; if found, face it, enter the heal
// state and raise it. Otherwise fall back to the normal chase.
export function A_VileChase(actor) {
  if (actor.movedir !== DI_NODIR) {
    // check for corpses to raise. C: actor->x + actor->info->speed*xspeed[...]
    // — raw int multiply; MT_VILE's speed is a raw 15 (info.c), so the
    // product (15 * FRACUNIT) fits int32 and does not wrap.
    viletryx = (actor.x + actor.info.speed * xspeed[actor.movedir]) | 0;
    viletryy = (actor.y + actor.info.speed * yspeed[actor.movedir]) | 0;

    const xl = ((viletryx - bmaporgx - MAXRADIUS * 2) | 0) >> MAPBLOCKSHIFT;
    const xh = ((viletryx - bmaporgx + MAXRADIUS * 2) | 0) >> MAPBLOCKSHIFT;
    const yl = ((viletryy - bmaporgy - MAXRADIUS * 2) | 0) >> MAPBLOCKSHIFT;
    const yh = ((viletryy - bmaporgy + MAXRADIUS * 2) | 0) >> MAPBLOCKSHIFT;

    vileobj = actor;
    for (let bx = xl; bx <= xh; bx++) {
      for (let by = yl; by <= yh; by++) {
        // Call PIT_VileCheck to check whether object is a corpse
        // that can be raised.
        if (!P_BlockThingsIterator(bx, by, PIT_VileCheck)) {
          // got one!
          const temp = actor.target;
          actor.target = corpsehit;
          A_FaceTarget(actor);
          actor.target = temp;

          P_SetMobjState(actor, S_VILE_HEAL1);
          S_StartSound(corpsehit, sfx_slop);
          const info = corpsehit.info;

          P_SetMobjState(corpsehit, info.raisestate);
          corpsehit.height <<= 2;
          corpsehit.flags = info.flags;
          corpsehit.health = info.spawnhealth;
          corpsehit.target = null;

          return;
        }
      }
    }
  }

  // Return to normal attack.
  A_Chase(actor);
}

ACTIONS.A_VileChase = A_VileChase;

// port of p_enemy.c A_VileStart (1233-1241).
export function A_VileStart(actor) {
  S_StartSound(actor, sfx_vilatk);
}

ACTIONS.A_VileStart = A_VileStart;

// port of p_enemy.c A_StartFire (1245-1249).
export function A_StartFire(actor) {
  S_StartSound(actor, sfx_flamst);
  A_Fire(actor);
}

ACTIONS.A_StartFire = A_StartFire;

// port of p_enemy.c A_FireCrackle (1251-1255).
export function A_FireCrackle(actor) {
  S_StartSound(actor, sfx_flame);
  A_Fire(actor);
}

ACTIONS.A_FireCrackle = A_FireCrackle;

// port of p_enemy.c A_Fire (1257-1283).
// Keep the fire in front of the player unless the vile lost sight.
export function A_Fire(actor) {
  const dest = actor.tracer;
  if (!dest) return;

  // don't move it if the vile lost sight
  if (!P_CheckSight(actor.target, dest)) return;

  // angle_t is unsigned: C's `>>` is a logical shift, JS needs `>>>`.
  const an = dest.angle >>> ANGLETOFINESHIFT;

  P_UnsetThingPosition(actor);
  actor.x = (dest.x + FixedMul(24 * FRACUNIT, finecosine[an])) | 0;
  actor.y = (dest.y + FixedMul(24 * FRACUNIT, finesine[an])) | 0;
  actor.z = dest.z;
  P_SetThingPosition(actor);
}

ACTIONS.A_Fire = A_Fire;

// port of p_enemy.c A_VileTarget (1285-1308).
// Spawn the hellfire.
export function A_VileTarget(actor) {
  if (!actor.target) return;

  A_FaceTarget(actor);

  // C bug for bug: x passed twice (no y) — p_enemy.c 1299-1301.
  const fog = P_SpawnMobj(actor.target.x, actor.target.x, actor.target.z, MT_FIRE);

  actor.tracer = fog;
  fog.target = actor;
  fog.tracer = actor.target;
  A_Fire(fog);
}

ACTIONS.A_VileTarget = A_VileTarget;

// port of p_enemy.c A_VileAttack (1310-1349).
export function A_VileAttack(actor) {
  if (!actor.target) return;

  A_FaceTarget(actor);

  if (!P_CheckSight(actor, actor.target)) return;

  S_StartSound(actor, sfx_barexp);
  P_DamageMobj(actor.target, actor, actor, 20);
  // C: 1000*FRACUNIT/mass — integer division.
  actor.target.momz = (1000 * FRACUNIT / actor.target.info.mass) | 0;

  // angle_t is unsigned: C's `>>` is a logical shift, JS needs `>>>`.
  const an = actor.angle >>> ANGLETOFINESHIFT;

  const fire = actor.tracer;
  if (!fire) return;

  // move the fire between the vile and the player
  fire.x = (actor.target.x - FixedMul(24 * FRACUNIT, finecosine[an])) | 0;
  fire.y = (actor.target.y - FixedMul(24 * FRACUNIT, finesine[an])) | 0;
  P_RadiusAttack(fire, actor, 70);
}

ACTIONS.A_VileAttack = A_VileAttack;

// --- M14m: mancubus fatshots + lost soul skulls (p_enemy.c 1349-1533) ---

// port of p_enemy.c FATSPREAD (1349).
const FATSPREAD = (ANG90 / 8) | 0;

// port of p_enemy.c A_FatRaise (1351-1356).
export function A_FatRaise(actor) {
  A_FaceTarget(actor);
  S_StartSound(actor, sfx_manatk);
}

ACTIONS.A_FatRaise = A_FatRaise;

// port of p_enemy.c A_FatAttack1 (1358-1373).
export function A_FatAttack1(actor) {
  A_FaceTarget(actor);
  // Change direction to ...
  actor.angle = (actor.angle + FATSPREAD) >>> 0;
  P_SpawnMissile(actor, actor.target, MT_FATSHOT);

  const mo = P_SpawnMissile(actor, actor.target, MT_FATSHOT);
  mo.angle = (mo.angle + FATSPREAD) >>> 0;
  const an = mo.angle >>> ANGLETOFINESHIFT;
  mo.momx = FixedMul(mo.info.speed, finecosine[an]);
  mo.momy = FixedMul(mo.info.speed, finesine[an]);
}

ACTIONS.A_FatAttack1 = A_FatAttack1;

// port of p_enemy.c A_FatAttack2 (1375-1390).
export function A_FatAttack2(actor) {
  A_FaceTarget(actor);
  // Now here choose opposite deviation.
  actor.angle = (actor.angle - FATSPREAD) >>> 0;
  P_SpawnMissile(actor, actor.target, MT_FATSHOT);

  const mo = P_SpawnMissile(actor, actor.target, MT_FATSHOT);
  mo.angle = (mo.angle - FATSPREAD * 2) >>> 0;
  const an = mo.angle >>> ANGLETOFINESHIFT;
  mo.momx = FixedMul(mo.info.speed, finecosine[an]);
  mo.momy = FixedMul(mo.info.speed, finesine[an]);
}

ACTIONS.A_FatAttack2 = A_FatAttack2;

// port of p_enemy.c A_FatAttack3 (1392-1417).
export function A_FatAttack3(actor) {
  A_FaceTarget(actor);

  let mo = P_SpawnMissile(actor, actor.target, MT_FATSHOT);
  mo.angle = (mo.angle - ((FATSPREAD / 2) | 0)) >>> 0;
  let an = mo.angle >>> ANGLETOFINESHIFT;
  mo.momx = FixedMul(mo.info.speed, finecosine[an]);
  mo.momy = FixedMul(mo.info.speed, finesine[an]);

  mo = P_SpawnMissile(actor, actor.target, MT_FATSHOT);
  mo.angle = (mo.angle + ((FATSPREAD / 2) | 0)) >>> 0;
  an = mo.angle >>> ANGLETOFINESHIFT;
  mo.momx = FixedMul(mo.info.speed, finecosine[an]);
  mo.momy = FixedMul(mo.info.speed, finesine[an]);
}

ACTIONS.A_FatAttack3 = A_FatAttack3;

// port of p_enemy.c SKULLSPEED (1417).
const SKULLSPEED = 20 * FRACUNIT;

// port of p_enemy.c A_SkullAttack (1419-1447).
// Fly at the player like a missile.
export function A_SkullAttack(actor) {
  if (!actor.target) return;

  const dest = actor.target;
  actor.flags |= MF_SKULLFLY;

  S_StartSound(actor, actor.info.attacksound);
  A_FaceTarget(actor);
  const an = actor.angle >>> ANGLETOFINESHIFT;
  actor.momx = FixedMul(SKULLSPEED, finecosine[an]);
  actor.momy = FixedMul(SKULLSPEED, finesine[an]);
  let dist = P_AproxDistance(dest.x - actor.x, dest.y - actor.y);
  // C: dist = dist / SKULLSPEED — integer division.
  dist = (dist / SKULLSPEED) | 0;

  if (dist < 1) dist = 1;
  // C: actor->momz = (dest->z+(dest->height>>1) - actor->z) / dist — integer division.
  actor.momz = ((dest.z + (dest.height >> 1) - actor.z) / dist) | 0;
}

ACTIONS.A_SkullAttack = A_SkullAttack;

// port of p_enemy.c A_PainShootSkull (1449-1510).
// Spawn a lost soul and launch it at the target.
export function A_PainShootSkull(actor, angle) {
  // count total number of skull currently on the level
  let count = 0;
  for (let th = thinkerlist.head.next; th !== thinkerlist.head; th = th.next) {
    if (th.function !== P_MobjThinker) continue;
    // C: ((mobj_t *)currentthinker)->type — the mobj IS the thinker node
    if (th.type === MT_SKULL) count++;
  }

  // if there are allready 20 skulls on the level, don't spit another one
  if (count > 20) return;

  // okay, there's place for another one
  const an = angle >>> ANGLETOFINESHIFT;

  // C: prestep = 4*FRACUNIT + 3*(actor->info->radius + mobjinfo[MT_SKULL].radius)/2
  const prestep =
    (4 * FRACUNIT + ((3 * (actor.info.radius + mobjinfo[MT_SKULL].radius)) / 2 | 0)) | 0;

  const x = (actor.x + FixedMul(prestep, finecosine[an])) | 0;
  const y = (actor.y + FixedMul(prestep, finesine[an])) | 0;
  const z = (actor.z + 8 * FRACUNIT) | 0;

  const newmobj = P_SpawnMobj(x, y, z, MT_SKULL);

  // Check for movements.
  if (!P_TryMove(newmobj, newmobj.x, newmobj.y)) {
    // kill it immediately
    P_DamageMobj(newmobj, actor, actor, 10000);
    return;
  }

  newmobj.target = actor.target;
  A_SkullAttack(newmobj);
}

// port of p_enemy.c A_PainAttack (1512-1520).
// Spawn a lost soul and launch it at the target.
export function A_PainAttack(actor) {
  if (!actor.target) return;

  A_FaceTarget(actor);
  A_PainShootSkull(actor, actor.angle);
}

ACTIONS.A_PainAttack = A_PainAttack;

// port of p_enemy.c A_PainDie (1522-1533).
export function A_PainDie(actor) {
  A_Fall(actor);
  A_PainShootSkull(actor, (actor.angle + ANG90) >>> 0);
  A_PainShootSkull(actor, (actor.angle + ANG180) >>> 0);
  A_PainShootSkull(actor, (actor.angle + ANG270) >>> 0);
}

ACTIONS.A_PainDie = A_PainDie;

// ---------------------------------------------------------------------------
// M14n — scream / pain / fall / explode (p_enemy.c 1535-1607)
// A_Fall (1585-1596) was already ported in M14g (see above).
// ---------------------------------------------------------------------------

// port of p_enemy.c A_Scream (1535-1570).
// The deathsound switch is sound-only; the sound computation is kept (it
// consumes P_Random, so the random sequence stays deterministic).
export function A_Scream(actor) {
  let sound;

  switch (actor.info.deathsound) {
    case 0:
      return;

    case sfx_podth1:
    case sfx_podth2:
    case sfx_podth3:
      sound = sfx_podth1 + (P_Random() % 3);
      break;

    case sfx_bgdth1:
    case sfx_bgdth2:
      sound = sfx_bgdth1 + (P_Random() % 2);
      break;

    default:
      sound = actor.info.deathsound;
      break;
  }

  // Check for bosses.
  if (actor.type === MT_SPIDER || actor.type === MT_CYBORG) {
    // full volume
    S_StartSound(null, sound);
  } else {
    S_StartSound(actor, sound);
  }
}

ACTIONS.A_Scream = A_Scream;

// port of p_enemy.c A_XScream (1572-1575). Sound-only.
export function A_XScream(actor) {
  S_StartSound(actor, sfx_slop);
}

ACTIONS.A_XScream = A_XScream;

// port of p_enemy.c A_Pain (1577-1583). Sound-only.
export function A_Pain(actor) {
  if (actor.info.painsound) {
    S_StartSound(actor, actor.info.painsound);
  }
}

ACTIONS.A_Pain = A_Pain;

// port of p_enemy.c A_Explode (1598-1607).
export function A_Explode(thingy) {
  P_RadiusAttack(thingy, thingy.target, 128);
}

ACTIONS.A_Explode = A_Explode;

// --- M14o: A_BossDeath (p_enemy.c 1609-1757) ---

// doomdef.h gamemode_t — local const, same convention as p_inter.js.
const commercial = 2;

// port of p_enemy.c A_BossDeath (1609-1757).
// Boss death (Doom II map 31 cyberdemon arena / map 32 icon of sin). The
// commercial branch (gamemap == 7) is the live path for this Doom II port;
// the non-commercial episode switch is dead code but ported verbatim
// (gameepisode is imported from g_game.js).
export function A_BossDeath(mo) {
  if (S.gamemode === commercial) {
    if (S.gamemap != 7) return;

    if (mo.type != MT_FATSO && mo.type != MT_BABY) return;
  } else {
    switch (gameepisode) {
      case 1:
        if (S.gamemap != 8) return;

        if (mo.type != MT_BRUISER) return;
        break;

      case 2:
        if (S.gamemap != 8) return;

        if (mo.type != MT_CYBORG) return;
        break;

      case 3:
        if (S.gamemap != 8) return;

        if (mo.type != MT_SPIDER) return;

        break;

      case 4:
        switch (S.gamemap) {
          case 6:
            if (mo.type != MT_CYBORG) return;
            break;

          case 8:
            if (mo.type != MT_SPIDER) return;
            break;

          default:
            return;
            break;
        }
        break;

      default:
        if (S.gamemap != 8) return;
        break;
    }
  }

  // make sure there is a player alive for victory
  let i;
  for (i = 0; i < MAXPLAYERS; i++)
    if (playeringame[i] && players[i].health > 0) break;

  if (i == MAXPLAYERS) return; // no one left alive, so do not end game

  // scan the remaining thinkers to see if all bosses are dead
  for (let th = thinkerlist.head.next; th !== thinkerlist.head; th = th.next) {
    if (th.function !== P_MobjThinker) continue;

    // C: mo2 = (mobj_t *)th — the mobj IS the thinker node
    const mo2 = th;
    if (mo2 !== mo && mo2.type === mo.type && mo2.health > 0) {
      // other boss not dead
      return;
    }
  }

  // victory!
  if (S.gamemode === commercial) {
    if (S.gamemap == 7) {
      if (mo.type == MT_FATSO) {
        // C: line_t junk; junk.tag = 666; EV_DoFloor(&junk,lowerFloorToLowest);
        const junk = { tag: 666 };
        EV_DoFloor(junk, lowerFloorToLowest);
        return;
      }

      if (mo.type == MT_BABY) {
        // C: line_t junk; junk.tag = 667; EV_DoFloor(&junk,raiseToTexture);
        const junk = { tag: 667 };
        EV_DoFloor(junk, raiseToTexture);
        return;
      }
    }
  } else {
    switch (gameepisode) {
      case 1: {
        const junk = { tag: 666 };
        EV_DoFloor(junk, lowerFloorToLowest);
        return;
        break;
      }

      case 4:
        switch (S.gamemap) {
          case 6: {
            const junk = { tag: 666 };
            EV_DoDoor(junk, blazeOpen);
            return;
            break;
          }

          case 8: {
            const junk = { tag: 666 };
            EV_DoFloor(junk, lowerFloorToLowest);
            return;
            break;
          }
        }
    }
  }

  G_ExitLevel();
}

ACTIONS.A_BossDeath = A_BossDeath;

// port of p_enemy.c A_Hoof (1759-1763).
// acp1: footstep sound, then chase.
export function A_Hoof(mo) {
  S_StartSound(mo, sfx_hoof);
  A_Chase(mo);
}

ACTIONS.A_Hoof = A_Hoof;

// port of p_enemy.c A_Metal (1765-1769).
// acp1: metal footstep sound (Cyber demon / Hell knight), then chase.
export function A_Metal(mo) {
  S_StartSound(mo, sfx_metal);
  A_Chase(mo);
}

ACTIONS.A_Metal = A_Metal;

// port of p_enemy.c A_BabyMetal (1771-1775).
// acp1: Spider Mastermind / Arch-vile footstep sound, then chase.
export function A_BabyMetal(mo) {
  S_StartSound(mo, sfx_bspwlk);
  A_Chase(mo);
}

ACTIONS.A_BabyMetal = A_BabyMetal;

// port of p_enemy.c A_OpenShotgun2 (1777-1783).
// acp2 psprite action: fn(player, psp) — double-barrel shotgun open.
export function A_OpenShotgun2(player, psp) {
  S_StartSound(player.mo, sfx_dbopn);
}

ACTIONS.A_OpenShotgun2 = A_OpenShotgun2;

// port of p_enemy.c A_LoadShotgun2 (1785-1791).
// acp2 psprite action: fn(player, psp) — double-barrel shotgun load.
export function A_LoadShotgun2(player, psp) {
  S_StartSound(player.mo, sfx_dbload);
}

ACTIONS.A_LoadShotgun2 = A_LoadShotgun2;

// port of p_enemy.c A_CloseShotgun2 (1798-1807).
// acp2 psprite action: fn(player, psp) — double-barrel shotgun close, then
// re-fire. The C forward declaration of A_ReFire (1793-1796) is already
// ported in p_pspr.js; p_enemy.js is a leaf module, so the import is direct
// (no cycle).
export function A_CloseShotgun2(player, psp) {
  S_StartSound(player.mo, sfx_dbcls);
  A_ReFire(player, psp);
}

ACTIONS.A_CloseShotgun2 = A_CloseShotgun2;

// ---------------------------------------------------------------------------
// M14q: brain / spawn fly / player scream (p_enemy.c 1809-2008).
// ---------------------------------------------------------------------------

// port of p_enemy.c braintargets globals (1809-1811).
const braintargets = new Array(32).fill(null);
let numbraintargets = 0;
let braintargeton = 0;

// port of p_enemy.c A_BrainAwake (1813-1841).
// acp1: the brain scans the thinker list for every MT_BOSSTARGET spot and
// records them; A_BrainSpit later fires a cube at each one in turn.
export function A_BrainAwake(mo) {
  // find all the target spots
  numbraintargets = 0;
  braintargeton = 0;

  for (let th = thinkerlist.head.next; th !== thinkerlist.head; th = th.next) {
    if (th.function !== P_MobjThinker) continue; // not a mobj

    // C: m = (mobj_t *)thinker — the mobj IS the thinker node
    const m = th;

    if (m.type === MT_BOSSTARGET) {
      braintargets[numbraintargets] = m;
      numbraintargets++;
    }
  }

  S_StartSound(null, sfx_bossit);
}

ACTIONS.A_BrainAwake = A_BrainAwake;

// port of p_enemy.c A_BrainPain (1843-1847).
// acp1: brain pain sound (sound-only).
export function A_BrainPain(mo) {
  S_StartSound(null, sfx_bospn);
}

ACTIONS.A_BrainPain = A_BrainPain;

// port of p_enemy.c A_BrainScream (1849-1873).
// acp1: the dying brain sprays exploding rockets over a wide area.
export function A_BrainScream(mo) {
  const xEnd = (mo.x + 320 * FRACUNIT) | 0;
  for (let x = (mo.x - 196 * FRACUNIT) | 0; x < xEnd; x = (x + FRACUNIT * 8) | 0) {
    const y = (mo.y - 320 * FRACUNIT) | 0;
    // C quirk: the base 128 is a raw int, not 128*FRACUNIT — ported as-is.
    const z = (128 + P_Random() * 2 * FRACUNIT) | 0;
    const th = P_SpawnMobj(x, y, z, MT_ROCKET);
    th.momz = (P_Random() * 512) | 0;

    P_SetMobjState(th, S_BRAINEXPLODE1);

    th.tics -= P_Random() & 7;
    if (th.tics < 1) th.tics = 1;
  }

  S_StartSound(null, sfx_bosdth);
}

ACTIONS.A_BrainScream = A_BrainScream;

// port of p_enemy.c A_BrainExplode (1875-1894).
// acp1: a single exploding rocket at a jittered x offset.
export function A_BrainExplode(mo) {
  const x = (mo.x + (P_Random() - P_Random()) * 2048) | 0;
  const y = mo.y;
  // C quirk: the base 128 is a raw int, not 128*FRACUNIT — ported as-is.
  const z = (128 + P_Random() * 2 * FRACUNIT) | 0;
  const th = P_SpawnMobj(x, y, z, MT_ROCKET);
  th.momz = (P_Random() * 512) | 0;

  P_SetMobjState(th, S_BRAINEXPLODE1);

  th.tics -= P_Random() & 7;
  if (th.tics < 1) th.tics = 1;
}

ACTIONS.A_BrainExplode = A_BrainExplode;

// port of p_enemy.c A_BrainDie (1896-1899).
// acp1: the brain's death exits the level. Side effect — tests do not call it.
export function A_BrainDie(mo) {
  G_ExitLevel();
}

ACTIONS.A_BrainDie = A_BrainDie;

// C `static int easy` (A_BrainSpit) becomes a module let.
let brainSpitEasy = 0;

// port of p_enemy.c A_BrainSpit (1901-1925).
// acp1: fire a cube (MT_SPAWNSHOT) at the current brain target.
export function A_BrainSpit(mo) {
  brainSpitEasy ^= 1;
  if (S.gameskill <= sk_easy && (!brainSpitEasy)) return;

  // shoot a cube at current target
  const targ = braintargets[braintargeton];
  braintargeton = (braintargeton + 1) % numbraintargets;

  // spawn brain missile
  const newmobj = P_SpawnMissile(mo, targ, MT_SPAWNSHOT);
  newmobj.target = targ;
  // C: ((targ->y - mo->y)/newmobj->momy) / newmobj->state->tics — two integer
  // divisions. mobj.state is a state object in this port, so ->state->tics is
  // .state.tics.
  newmobj.reactiontime = ((((targ.y - mo.y) / newmobj.momy) | 0) / newmobj.state.tics) | 0;

  S_StartSound(null, sfx_bospit);
}

ACTIONS.A_BrainSpit = A_BrainSpit;

// port of p_enemy.c A_SpawnSound (1930-1934).
// acp1: travelling cube sound, then continue the fly. The C forward
// declaration of A_SpawnFly is covered by JS function hoisting.
export function A_SpawnSound(mo) {
  S_StartSound(mo, sfx_boscub);
  A_SpawnFly(mo);
}

ACTIONS.A_SpawnSound = A_SpawnSound;

// port of p_enemy.c A_SpawnFly (1936-1992).
// acp1: when the cube's reactiontime hits 0, spawn teleport fog, pick a
// random monster, drop it on the target, and remove the cube.
export function A_SpawnFly(mo) {
  let newmobj;
  let fog;
  let targ;
  let r;
  let type;

  if (--mo.reactiontime) return; // still flying

  targ = mo.target;

  // First spawn teleport fog.
  fog = P_SpawnMobj(targ.x, targ.y, targ.z, MT_SPAWNFIRE);
  S_StartSound(fog, sfx_telept);

  // Randomly select monster to spawn.
  r = P_Random();

  // Probability distribution (kind of :), decreasing likelihood.
  if (r < 50) type = MT_TROOP;
  else if (r < 90) type = MT_SERGEANT;
  else if (r < 120) type = MT_SHADOWS;
  else if (r < 130) type = MT_PAIN;
  else if (r < 160) type = MT_HEAD;
  else if (r < 162) type = MT_VILE;
  else if (r < 172) type = MT_UNDEAD;
  else if (r < 192) type = MT_BABY;
  else if (r < 222) type = MT_FATSO;
  else if (r < 246) type = MT_KNIGHT;
  else type = MT_BRUISER;

  newmobj = P_SpawnMobj(targ.x, targ.y, targ.z, type);
  if (P_LookForPlayers(newmobj, true)) P_SetMobjState(newmobj, newmobj.info.seestate);

  // telefrag anything in this spot
  P_TeleportMove(newmobj, newmobj.x, newmobj.y);

  // remove self (i.e., cube).
  P_RemoveMobj(mo);
}

ACTIONS.A_SpawnFly = A_SpawnFly;

// port of p_enemy.c A_PlayerScream (1994-2008).
// acp1: player death scream; a higher-pitched sound when gibbing badly.
export function A_PlayerScream(mo) {
  // Default death sound.
  let sound = sfx_pldeth;

  if (S.gamemode === commercial && mo.health < -50) {
    // IF THE PLAYER DIES
    // LESS THAN -50% WITHOUT GIBBING
    sound = sfx_pdiehi;
  }

  S_StartSound(mo, sound);
}

ACTIONS.A_PlayerScream = A_PlayerScream;