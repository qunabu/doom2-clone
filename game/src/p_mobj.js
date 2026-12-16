// p_mobj.js — mobj core (M10a).
// Port of the mobj_t struct (references/DOOM/linuxdoom-1.10/p_mobj.h lines
// 207-286) as the new_mobj_t() factory, and of p_mobj.c:
//   P_SetMobjState      (54-89)
//   P_NightmareRespawn  (357-414)
//   P_SpawnMobj         (478-545)
//   P_RemoveMobj        (546-577)
//
// mobj_t is a plain object from new_mobj_t(); cross-file mobj pointers are
// JS object references. The mobj object itself is its thinker node (C embeds
// thinker_t at the head of mobj_t and casts (thinker_t*)mobj).
// state.action is a STRING (action function name) in gen/info.js states[];
// nothing here may crash on it (M10e builds the ACTIONS map).

import { MININT, MAXINT, FRACUNIT, FixedMul } from './m_fixed.js';
// M13h: ANGLETOFINESHIFT for the missile angle -> finecosine/finesine index.
import { ANG45, MAXPLAYERS, MTF_AMBUSH, sk_baby, sk_nightmare, ANGLETOFINESHIFT } from './tables.js';
import { P_Random } from './m_random.js';
// M13h: finecosine / finesine for the missile momentum (p_mobj.c 886-988).
import { finecosine, finesine } from './gen/tables.js';
// M13h: R_PointToAngle2 for P_SpawnMissile's source -> dest angle.
import { R_PointInSubsector, R_PointToAngle2 } from './r_main.js';
import {
  mobjinfo,
  states,
  S_NULL,
  MT_TFOG,
  MT_INV,
  MT_INS,
  MT_PLAYER,
  MF_TRANSSHIFT,
  S_PLAY,
  S_PLAY_RUN1,
  // M13g: P_SpawnPuff / P_SpawnBlood (p_mobj.c 812-860).
  MT_PUFF,
  MT_BLOOD,
  S_PUFF3,
  S_BLOOD2,
  S_BLOOD3,
} from './gen/info.js';
import { S } from './doomstat.js';
// M10b: the thinker list (thinkerlist, P_AddThinker, P_RemoveThinker, ...) is
// ported in p_tick.js; P_SpawnMobj / P_RemoveMobj below use these.
import { P_AddThinker, P_RemoveThinker } from './p_tick.js';
// M10c: the full P_SetThingPosition / P_UnsetThingPosition (p_maputl.c
// 347-471, blockmap + subsector links) live in p_maputl.js; P_SpawnMobj /
// P_RemoveMobj below call them. The p_mobj <-> p_maputl import cycle is safe:
// neither module touches the other's bindings at module top level.
import { P_SetThingPosition, P_UnsetThingPosition, P_AproxDistance } from './p_maputl.js';
// M10e: P_XYMovement calls P_TryMove / P_SlideMove (p_map.c) and reads the
// ceilingline global (p_map.js) for the sky hack; P_ZMovement reads
// skyflatnum (r_sky.js). The p_mobj <-> p_map import cycle is safe for the
// same reason as M10c: neither module touches the other's bindings at module
// top level (p_map.js only uses MF_* flags / P_RemoveMobj inside function
// bodies, and nothing here is evaluated at load time).
// M13g: P_SpawnPuff reads the attackrange global (extern in C, p_mobj.c:808)
// and compares it against MELEERANGE (p_local.h); both live in p_map.js.
// M13h: P_SpawnPlayerMissile calls P_AimLineAttack (M13f), which sets
// S.linetarget (doomstat.js) that the port below reads.
import { P_TryMove, P_SlideMove, ceilingline, attackrange, MELEERANGE, P_AimLineAttack } from './p_map.js';
import { skyflatnum } from './r_sky.js';
// M10f: players[] / playeringame (g_game.js) and the ticcmd_t factory;
// P_SpawnPlayer / new_player_t below use these.
// M10i: G_PlayerReborn (g_game.js) — P_SpawnPlayer calls it when a player is
// in PST_REBORN. The g_game <-> p_mobj import cycle is safe: both modules only
// declare functions at module top level, so no binding is read during module
// evaluation (03-PORTING-RULES §5).
import {
  players,
  playeringame,
  netgame,
  new_ticcmd_t,
  G_PlayerReborn,
} from './g_game.js';
// M15: sound effects — s_sound.js is the port of s_sound.c. No import cycle:
// s_sound.js only imports w_wad, doomstat, g_game, m_random, r_main, gen/* and
// i_sound; the g_game <-> s_sound cycle it closes is function-hoisting safe
// (verified by the M15 wiring) and s_sound's module-load S_Init touches no
// g_game or p_mobj binding.
import { S_StartSound, S_StopSound } from './s_sound.js';
import { sfx_telept, sfx_oof } from './gen/sounds.js';

// port of the mobj flags enum (p_mobj.h lines 118-190).
// The enum continues past p_mobj.h line 190; add the remaining flags when a
// later milestone needs them.
export const MF_SPECIAL = 1;
export const MF_SOLID = 2;
export const MF_SHOOTABLE = 4;
export const MF_NOSECTOR = 8;
export const MF_NOBLOCKMAP = 16;
export const MF_AMBUSH = 32;
export const MF_JUSTHIT = 64;
export const MF_JUSTATTACKED = 128;
export const MF_SPAWNCEILING = 256;
export const MF_NOGRAVITY = 512;
export const MF_DROPOFF = 0x400;
export const MF_PICKUP = 0x800;
export const MF_NOCLIP = 0x1000;
export const MF_SLIDE = 0x2000;
export const MF_FLOAT = 0x4000;
export const MF_TELEPORT = 0x8000;
export const MF_MISSILE = 0x10000;
export const MF_DROPPED = 0x20000;
export const MF_SHADOW = 0x40000;
export const MF_NOBLOOD = 0x80000;
export const MF_CORPSE = 0x100000;
export const MF_INFLOAT = 0x200000;
export const MF_COUNTKILL = 0x400000;
export const MF_COUNTITEM = 0x800000;
export const MF_SKULLFLY = 0x1000000;

// port of p_local.h lines 95-96
export const ONFLOORZ = MININT;
export const ONCEILINGZ = MAXINT;

// port of p_local.h line 99
export const ITEMQUESIZE = 128;

// Movement constants for M10e (P_XYMovement / P_ZMovement / P_MobjThinker).
// Exported because later milestones reuse them (P_CalcHeight in M10g reads
// VIEWHEIGHT; p_spec.js / P_SpawnFallnMoney in M13 read GRAVITY etc.).
export const MAXMOVE = 30 * FRACUNIT; // p_local.h:54
export const GRAVITY = FRACUNIT; // p_local.h:53
export const FLOATSPEED = FRACUNIT * 4; // p_local.h:30
export const VIEWHEIGHT = 41 * FRACUNIT; // p_local.h:34
export const STOPSPEED = 0x1000; // p_mobj.c:111 (#define in p_mobj.c)
export const FRICTION = 0xe800; // p_mobj.c:112 (#define in p_mobj.c)
export const CF_NOMOMENTUM = 4; // d_player.h:75 (player cheat flag)

// port of the mobj_t struct (p_mobj.h lines 207-286).
// C's P_SpawnMobj does Z_Malloc + memset(0); this factory zero-initializes
// every field. thinker_t (d_think.h: next / prev / function) is embedded at
// the head of mobj_t in C; in JS the mobj object itself is the thinker node,
// so prev / next / function are plain fields here. spawnpoint is an embedded
// mapthing_t struct in C; in JS it is a { x, y, angle, type, options } object
// (same shape as the p_setup.js mapthings[] entries), zero-initialized like
// C's memset.
export function new_mobj_t() {
  return {
    // List: thinker links (thinker_t embedded at the head of mobj_t in C).
    prev: null,
    next: null,
    function: null, // thinker.function (actionf_p1); P_MobjThinker in M10e

    // Info for drawing: position (fixed_t).
    x: 0,
    y: 0,
    z: 0,

    // More list: links in sector (if needed).
    snext: null,
    sprev: null,

    // More drawing info: to determine current sprite.
    angle: 0, // angle_t (uint32)
    sprite: 0, // spritenum_t, used to find patch_t and flip value
    frame: 0, // might be ORed with FF_FULLBRIGHT

    // Interaction info, by BLOCKMAP: links in blocks (if needed).
    bnext: null,
    bprev: null,

    subsector: null, // subsector_t*

    // The closest interval over all contacted sectors (fixed_t).
    floorz: 0,
    ceilingz: 0,

    // For movement checking (fixed_t).
    radius: 0,
    height: 0,

    // Momentums, used to update position (fixed_t).
    momx: 0,
    momy: 0,
    momz: 0,

    // If == validcount, already checked.
    validcount: 0,

    type: 0, // mobjtype_t
    info: null, // mobjinfo_t* = &mobjinfo[mobj->type]

    tics: 0, // state tic counter
    state: null, // state_t*
    flags: 0,
    health: 0,

    // Movement direction, movement generation (zig-zagging).
    movedir: 0, // 0-7
    movecount: 0, // when 0, select a new dir

    // Thing being chased/attacked (or NULL),
    // also the originator for missiles.
    target: null,

    // Reaction time: if non 0, don't attack yet.
    // Used by player to freeze a bit after teleporting.
    reactiontime: 0,

    // If >0, the target will be chased no matter what (even if shot).
    threshold: 0,

    // Additional info record for player avatars only.
    // Only valid if type == MT_PLAYER.
    player: null,

    // Player number last looked for.
    lastlook: 0,

    // For nightmare respawn (mapthing_t, zero-initialized like C's memset).
    spawnpoint: { x: 0, y: 0, angle: 0, type: 0, options: 0 },

    // Thing being chased/attacked for tracers.
    tracer: null,
  };
}

// ---------------------------------------------------------------------------
// Thinker list (M10b): thinkerlist, P_InitThinkers, P_AddThinker,
// P_RemoveThinker, P_AllocateThinker, P_RunThinkers and P_Ticker now live in
// p_tick.js (the real p_tick.c ports, imported above). P_RemoveThinker is
// lazy — it marks the thinker (function = -1) and P_RunThinkers unlinks it.
// ---------------------------------------------------------------------------

// P_SetThingPosition / P_UnsetThingPosition: the full versions (p_maputl.c
// 347-471, blockmap + subsector links) live in p_maputl.js (M10c) and are
// imported above; P_SpawnMobj / P_RemoveMobj below call them.

// ACTIONS: state action function NAME (string) -> function. Empty for M10 —
// the A_* action functions arrive with M13 (weapons) / M14 (monsters).
// Resolved lazily by resolveAction() below; a missing action is skipped with
// a one-time console.warn per name (brief/13-M10-SMALL.md, plan M2.6).
// Exported so later milestones register their actions (ACTIONS.A_Chase = ...).
export const ACTIONS = {};
const warnedActions = new Set();

// Lazy action resolution: returns the function registered for an action NAME
// (string), or null when the action is missing (warns once per name).
// Exported (M13a) so p_pspr.js P_SetPsprite can resolve acp2 psprite actions.
export function resolveAction(name) {
  const fn = ACTIONS[name];
  if (fn === undefined) {
    if (!warnedActions.has(name)) {
      warnedActions.add(name);
      console.warn(`P_SetMobjState: unknown state action "${name}" — skipping`);
    }
    return null;
  }
  return fn;
}

// port of P_SetMobjState (p_mobj.c 54-89).
// C calls the state's action function pointer when the state is set
// (st->action.acp1). state.action is the action function NAME as a string in
// gen/info.js states[]; it is resolved through the ACTIONS map (M10e).
export function P_SetMobjState(mobj, state) {
  let st;

  do {
    if (state === S_NULL) {
      // C: mobj->state = (state_t *) S_NULL; (S_NULL == 0 -> null pointer)
      mobj.state = null;
      P_RemoveMobj(mobj);
      return false;
    }

    st = states[state];
    mobj.state = st;
    mobj.tics = st.tics;
    mobj.sprite = st.sprite;
    mobj.frame = st.frame;

    // Modified handling: call action functions when the state is set.
    // C: if (st->action.acp1) st->action.acp1(mobj);
    if (st.action) {
      const fn = resolveAction(st.action);
      if (fn) fn(mobj);
    }

    state = st.nextstate;
  } while (!mobj.tics);

  return true;
}

// port of P_NightmareRespawn (p_mobj.c 357-414).
export function P_NightmareRespawn(mobj) {
  let x;
  let y;
  let z;
  let ss;
  let mo;
  let mthing;

  x = (mobj.spawnpoint.x << 16) | 0;
  y = (mobj.spawnpoint.y << 16) | 0;

  // Something is occupying its position?
  // TODO M10d: P_CheckPosition (p_map.c 375-462) — until p_map.js exists,
  // assume the spawn point is free (C returns early when it is occupied).
  // if (!P_CheckPosition(mobj, x, y)) return;

  // Spawn a teleport fog at the old spot
  // because of the removal of the body?
  mo = P_SpawnMobj(mobj.x, mobj.y, mobj.subsector.sector.floorheight, MT_TFOG);
  S_StartSound(mo, sfx_telept);

  // Spawn a teleport fog at the new spot
  ss = R_PointInSubsector(x, y);

  mo = P_SpawnMobj(x, y, ss.sector.floorheight, MT_TFOG);
  S_StartSound(mo, sfx_telept);

  // Spawn the new monster
  mthing = mobj.spawnpoint;

  // Spawn it
  if (mobj.info.flags & MF_SPAWNCEILING) z = ONCEILINGZ;
  else z = ONFLOORZ;

  // Inherit attributes from the deceased one
  mo = P_SpawnMobj(x, y, z, mobj.type);
  // C: mo->spawnpoint = mobj->spawnpoint; (struct copy)
  mo.spawnpoint = { ...mobj.spawnpoint };
  // port of p_mobj.c: mo->angle = ANG45 * (mthing->angle/45);
  mo.angle = (ANG45 * Math.floor(mthing.angle / 45)) >>> 0;

  if (mthing.options & MTF_AMBUSH) mo.flags |= MF_AMBUSH;

  mo.reactiontime = 18;

  // Remove the old monster
  P_RemoveMobj(mobj);
}

// port of P_SpawnMobj (p_mobj.c 478-545).
export function P_SpawnMobj(x, y, z, type) {
  let mobj;
  let st;
  let info;

  // C: mobj = Z_Malloc(sizeof(*mobj), PU_LEVEL, NULL); memset(mobj, 0, ...);
  mobj = new_mobj_t();
  info = mobjinfo[type];

  mobj.type = type;
  mobj.info = info;
  mobj.x = x;
  mobj.y = y;
  mobj.radius = info.radius;
  mobj.height = info.height;
  mobj.flags = info.flags;
  mobj.health = info.spawnhealth;

  if (S.gameskill !== sk_nightmare) mobj.reactiontime = info.reactiontime;

  mobj.lastlook = P_Random() % MAXPLAYERS;
  // Do not set the state with P_SetMobjState,
  // because action routines cannot be called yet
  st = states[info.spawnstate];

  mobj.state = st;
  mobj.tics = st.tics;
  mobj.sprite = st.sprite;
  mobj.frame = st.frame;

  // Set subsector and/or block links
  P_SetThingPosition(mobj);

  mobj.floorz = mobj.subsector.sector.floorheight;
  mobj.ceilingz = mobj.subsector.sector.ceilingheight;

  if (z === ONFLOORZ) mobj.z = mobj.floorz;
  else if (z === ONCEILINGZ) mobj.z = (mobj.ceilingz - mobj.info.height) | 0;
  else mobj.z = z;

  // C: mobj->thinker.function.acp1 = (actionf_p1)P_MobjThinker;
  mobj.function = P_MobjThinker;

  P_AddThinker(mobj);

  return mobj;
}

// port of P_RemoveMobj (p_mobj.c 546-577).
export function P_RemoveMobj(mobj) {
  if (
    (mobj.flags & MF_SPECIAL) &&
    !(mobj.flags & MF_DROPPED) &&
    mobj.type !== MT_INV &&
    mobj.type !== MT_INS
  ) {
    // C: itemrespawnque[iquehead] = mobj->spawnpoint; (struct copy)
    S.itemrespawnque[S.iquehead] = { ...mobj.spawnpoint };
    S.itemrespawntime[S.iquehead] = S.leveltime;
    S.iquehead = (S.iquehead + 1) & (ITEMQUESIZE - 1);

    // Lose one off the end?
    if (S.iquehead === S.iquetail) S.iquetail = (S.iquetail + 1) & (ITEMQUESIZE - 1);
  }

  // Unlink from sector and block lists
  P_UnsetThingPosition(mobj);

  // Stop any playing sound
  S_StopSound(mobj);

  // Lazy removal (p_tick.c 80-91): P_RemoveThinker only marks the thinker
  // (function = -1); P_RunThinkers unlinks it on the next tic.
  P_RemoveThinker(mobj);
}

// port of P_XYMovement (p_mobj.c 114-245).
export function P_XYMovement(mo) {
  let ptryx;
  let ptryy;
  let player;
  let xmove;
  let ymove;

  if (!mo.momx && !mo.momy) {
    if (mo.flags & MF_SKULLFLY) {
      // the skull slammed into something
      mo.flags &= ~MF_SKULLFLY;
      mo.momx = mo.momy = mo.momz = 0;

      P_SetMobjState(mo, mo.info.spawnstate);
    }
    return;
  }

  player = mo.player;

  if (mo.momx > MAXMOVE) mo.momx = MAXMOVE;
  else if (mo.momx < -MAXMOVE) mo.momx = -MAXMOVE;

  if (mo.momy > MAXMOVE) mo.momy = MAXMOVE;
  else if (mo.momy < -MAXMOVE) mo.momy = -MAXMOVE;

  xmove = mo.momx;
  ymove = mo.momy;

  do {
    if (xmove > ((MAXMOVE / 2) | 0) || ymove > ((MAXMOVE / 2) | 0)) {
      ptryx = mo.x + ((xmove / 2) | 0);
      ptryy = mo.y + ((ymove / 2) | 0);
      xmove >>= 1;
      ymove >>= 1;
    } else {
      ptryx = mo.x + xmove;
      ptryy = mo.y + ymove;
      xmove = ymove = 0;
    }

    if (!P_TryMove(mo, ptryx, ptryy)) {
      // blocked move
      if (mo.player) {
        // try to slide along it
        P_SlideMove(mo);
      } else if (mo.flags & MF_MISSILE) {
        // explode a missile
        if (
          ceilingline &&
          ceilingline.backsector &&
          ceilingline.backsector.ceilingpic === skyflatnum
        ) {
          // Hack to prevent missiles exploding
          // against the sky.
          // Does not handle sky floors.
          P_RemoveMobj(mo);
          return;
        }
        P_ExplodeMissile(mo);
      } else {
        mo.momx = mo.momy = 0;
      }
    }
  } while (xmove || ymove);

  // slow down
  if (player && (player.cheats & CF_NOMOMENTUM)) {
    // debug option for no sliding at all
    mo.momx = mo.momy = 0;
    return;
  }

  if (mo.flags & (MF_MISSILE | MF_SKULLFLY)) return; // no friction for missiles ever

  if (mo.z > mo.floorz) return; // no friction when airborne

  if (mo.flags & MF_CORPSE) {
    // do not stop sliding
    //  if halfway off a step with some momentum
    if (
      mo.momx > (FRACUNIT / 4) ||
      mo.momx < -(FRACUNIT / 4) ||
      mo.momy > (FRACUNIT / 4) ||
      mo.momy < -(FRACUNIT / 4)
    ) {
      if (mo.floorz !== mo.subsector.sector.floorheight) return;
    }
  }

  if (
    mo.momx > -STOPSPEED &&
    mo.momx < STOPSPEED &&
    mo.momy > -STOPSPEED &&
    mo.momy < STOPSPEED &&
    (!player || (player.cmd.forwardmove === 0 && player.cmd.sidemove === 0))
  ) {
    // if in a walking frame, stop moving
    // C: (unsigned)((player->mo->state - states) - S_PLAY_RUN1) < 4 — state
    // is an object reference in JS, so the index comes from states.indexOf.
    if (player && (((states.indexOf(player.mo.state) - S_PLAY_RUN1) >>> 0) < 4)) {
      P_SetMobjState(player.mo, S_PLAY);
    }

    mo.momx = 0;
    mo.momy = 0;
  } else {
    mo.momx = FixedMul(mo.momx, FRICTION);
    mo.momy = FixedMul(mo.momy, FRICTION);
  }
}

// port of P_ZMovement (p_mobj.c 246-356).
export function P_ZMovement(mo) {
  let dist;
  let delta;

  // check for smooth step up
  if (mo.player && mo.z < mo.floorz) {
    mo.player.viewheight -= mo.floorz - mo.z;

    mo.player.deltaviewheight = (VIEWHEIGHT - mo.player.viewheight) >> 3;
  }

  // adjust height
  mo.z += mo.momz;

  if (mo.flags & MF_FLOAT && mo.target) {
    // float down towards target if too close
    if (!(mo.flags & MF_SKULLFLY) && !(mo.flags & MF_INFLOAT)) {
      dist = P_AproxDistance(mo.x - mo.target.x, mo.y - mo.target.y);

      delta = mo.target.z + ((mo.height >> 1) | 0) - mo.z;

      if (delta < 0 && dist < -(delta * 3)) mo.z -= FLOATSPEED;
      else if (delta > 0 && dist < delta * 3) mo.z += FLOATSPEED;
    }
  }

  // clip movement
  if (mo.z <= mo.floorz) {
    // hit the floor

    // Note (id):
    //  somebody left this after the setting momz to 0,
    //  kinda useless there.
    if (mo.flags & MF_SKULLFLY) {
      // the skull slammed into something
      mo.momz = -mo.momz;
    }

    if (mo.momz < 0) {
      if (mo.player && mo.momz < -(GRAVITY * 8)) {
        // Squat down.
        // Decrease viewheight for a moment
        // after hitting the ground (hard),
        // and utter appropriate sound.
        mo.player.deltaviewheight = mo.momz >> 3;
        S_StartSound(mo, sfx_oof);
      }
      mo.momz = 0;
    }
    mo.z = mo.floorz;

    if ((mo.flags & MF_MISSILE) && !(mo.flags & MF_NOCLIP)) {
      P_ExplodeMissile(mo);
      return;
    }
  } else if (!(mo.flags & MF_NOGRAVITY)) {
    if (mo.momz === 0) mo.momz = -(GRAVITY * 2);
    else mo.momz -= GRAVITY;
  }

  if (mo.z + mo.height > mo.ceilingz) {
    // hit the ceiling
    if (mo.momz > 0) mo.momz = 0;
    {
      mo.z = mo.ceilingz - mo.height;
    }

    if (mo.flags & MF_SKULLFLY) {
      // the skull slammed into something
      mo.momz = -mo.momz;
    }

    if ((mo.flags & MF_MISSILE) && !(mo.flags & MF_NOCLIP)) {
      P_ExplodeMissile(mo);
      return;
    }
  }
}

// port of P_MobjThinker (p_mobj.c 415-476).
export function P_MobjThinker(mobj) {
  // momentum movement
  if (mobj.momx || mobj.momy || mobj.flags & MF_SKULLFLY) {
    P_XYMovement(mobj);

    // C: if (mobj->thinker.function.acv == (actionf_v)(-1)) return;
    // Lazy removal (M10b): P_RemoveThinker only marks the thinker (function
    // = -1); P_RunThinkers unlinks it on the next tic.
    if (mobj.function === -1) return; // mobj was removed
  }
  if (mobj.z !== mobj.floorz || mobj.momz) {
    P_ZMovement(mobj);

    if (mobj.function === -1) return; // mobj was removed
  }

  // cycle through states,
  // calling action functions at transitions
  if (mobj.tics !== -1) {
    mobj.tics--;

    // you can cycle through multiple states in a tic
    if (!mobj.tics) if (!P_SetMobjState(mobj, mobj.state.nextstate)) return; // freed itself
  } else {
    // check for nightmare respawn
    if (!(mobj.flags & MF_COUNTKILL)) return;

    if (!S.respawnmonsters) return;

    mobj.movecount++;

    if (mobj.movecount < 12 * 35) return;

    if (S.leveltime & 31) return;

    if (P_Random() > 4) return;

    P_NightmareRespawn(mobj);
  }
}

// ---------------------------------------------------------------------------
// M13g: missile explosion + puff / blood spawns (p_mobj.c 88-107, 805-860)
// ---------------------------------------------------------------------------

// port of p_mobj.c P_ExplodeMissile (88-107).
// A missile has hit something: zero its momentum, switch to the deathstate
// (the explosion animation), jitter the tics and clear MF_MISSILE so the
// corpse no longer triggers hits. The death sound plays here (M15), matching
// p_mobj.c:103-104.
export function P_ExplodeMissile(mo) {
  mo.momx = mo.momy = mo.momz = 0;

  P_SetMobjState(mo, mobjinfo[mo.type].deathstate);

  mo.tics -= P_Random() & 3;

  if (mo.tics < 1) mo.tics = 1;

  mo.flags &= ~MF_MISSILE;

  if (mo.info.deathsound) {
    S_StartSound(mo, mo.info.deathsound);
  }
}

// port of p_mobj.c P_SpawnPuff (812-835).
// Spawns a bullet puff at (x,y,z) with a random z jitter and a small upward
// momentum; melee puffs (attackrange == MELEERANGE) skip straight to the
// S_PUFF3 frame so punches don't spark on the wall.
export function P_SpawnPuff(x, y, z) {
  z += (P_Random() - P_Random()) << 10;

  const th = P_SpawnMobj(x, y, z, MT_PUFF);
  th.momz = FRACUNIT;
  th.tics -= P_Random() & 3;

  if (th.tics < 1) th.tics = 1;

  // don't make punches spark on the wall
  if (attackrange === MELEERANGE) P_SetMobjState(th, S_PUFF3);
}

// port of p_mobj.c P_SpawnBlood (839-860).
// Spawns a blood spray at (x,y,z) with a random z jitter and upward
// momentum; light damage uses the S_BLOOD2 / S_BLOOD3 frames.
export function P_SpawnBlood(x, y, z, damage) {
  z += (P_Random() - P_Random()) << 10;
  const th = P_SpawnMobj(x, y, z, MT_BLOOD);
  th.momz = FRACUNIT * 2;
  th.tics -= P_Random() & 3;

  if (th.tics < 1) th.tics = 1;

  if (damage <= 12 && damage >= 9) P_SetMobjState(th, S_BLOOD2);
  else if (damage < 9) P_SetMobjState(th, S_BLOOD3);
}

// ---------------------------------------------------------------------------
// M13h: missile spawns (p_mobj.c 862-988)
// ---------------------------------------------------------------------------

// port of p_mobj.c P_CheckMissileSpawn (862-884).
// Moves the missile forward a bit and possibly explodes it right there.
export function P_CheckMissileSpawn(th) {
  th.tics -= P_Random() & 3;
  if (th.tics < 1) th.tics = 1;

  // move a little forward so an angle can
  // be computed if it immediately explodes
  th.x += th.momx >> 1;
  th.y += th.momy >> 1;
  th.z += th.momz >> 1;

  if (!P_TryMove(th, th.x, th.y)) P_ExplodeMissile(th);
}

// port of p_mobj.c P_SpawnMissile (886-930).
// Spawns a missile from source towards dest; returns the new mobj.
export function P_SpawnMissile(source, dest, type) {
  let th;
  let an;
  let dist;

  th = P_SpawnMobj(source.x, source.y, source.z + 4 * 8 * FRACUNIT, type);

  if (th.info.seesound) {
    S_StartSound(th, th.info.seesound);
  }

  th.target = source; // where it came from
  an = R_PointToAngle2(source.x, source.y, dest.x, dest.y);

  // fuzzy player
  if (dest.flags & MF_SHADOW) an = (an + ((P_Random() - P_Random()) << 20)) >>> 0;

  th.angle = an;
  an >>>= ANGLETOFINESHIFT;
  th.momx = FixedMul(th.info.speed, finecosine[an]);
  th.momy = FixedMul(th.info.speed, finesine[an]);

  // C declares `int dist` and assigns the fixed_t P_AproxDistance result
  // (truncation), then divides as C integers (truncate towards zero).
  dist = P_AproxDistance(dest.x - source.x, dest.y - source.y) | 0;
  dist = (dist / th.info.speed) | 0;

  if (dist < 1) dist = 1;

  th.momz = ((dest.z - source.z) / dist) | 0;
  P_CheckMissileSpawn(th);

  return th;
}

// port of p_mobj.c P_SpawnPlayerMissile (931-988).
// Tries to aim at a nearby monster. NOTE: the C code aims with
// 16*64*FRACUNIT here — MISSILERANGE (32*64*FRACUNIT, p_local.h) is used by
// p_pspr.c P_GunShot (M13n), not by this function; ported faithfully.
export function P_SpawnPlayerMissile(source, type) {
  let th;
  let an;

  let x;
  let y;
  let z;
  let slope;

  // see which target is to be aimed at
  an = source.angle;
  slope = P_AimLineAttack(source, an, 16 * 64 * FRACUNIT);

  if (!S.linetarget) {
    an = (an + (1 << 26)) >>> 0;
    slope = P_AimLineAttack(source, an, 16 * 64 * FRACUNIT);

    if (!S.linetarget) {
      an = (an - (2 << 26)) >>> 0;
      slope = P_AimLineAttack(source, an, 16 * 64 * FRACUNIT);
    }

    if (!S.linetarget) {
      an = source.angle;
      slope = 0;
    }
  }

  x = source.x;
  y = source.y;
  z = source.z + 4 * 8 * FRACUNIT;

  th = P_SpawnMobj(x, y, z, type);

  if (th.info.seesound) {
    S_StartSound(th, th.info.seesound);
  }

  th.target = source;
  th.angle = an;
  th.momx = FixedMul(th.info.speed, finecosine[an >>> ANGLETOFINESHIFT]);
  th.momy = FixedMul(th.info.speed, finesine[an >>> ANGLETOFINESHIFT]);
  th.momz = FixedMul(th.info.speed, slope);

  P_CheckMissileSpawn(th);
}

// ---------------------------------------------------------------------------
// M10f: player_t factory + player / mapthing spawn (p_mobj.c 642-867)
// ---------------------------------------------------------------------------

// port of the playerstate_t enum (d_player.h lines 54-62).
export const PST_LIVE = 0;
export const PST_DEAD = 1;
export const PST_REBORN = 2;

// port of the player_t struct (d_player.h lines 83-166) as a new_player_t()
// factory. NOTE: the M10f brief lists field names (tics, viewpoint,
// viewpointheight, deltaheight, colormaps, thinglist, drawplayer, lastmessage,
// damagearea, damageasset, owner) that do NOT exist in the linuxdoom-1.10
// player_t; the real struct fields are ported here instead (viewz, viewheight,
// deltaviewheight, ...). M10 added the fields it needed; M12a adds the rest
// the status bar / G_PlayerReborn need (armorpoints, armortype, ammo, maxammo,
// backpack, attacker, frags). M13a adds psprites; didsecret / colormap later.
// port of doomdef.h card_t. NUMCARDS == 6 (blue/yellow/red card + skull).
export const it_bluecard = 0;
export const it_yellowcard = 1;
export const it_redcard = 2;
export const it_blueskull = 3;
export const it_yellowskull = 4;
export const it_redskull = 5;
export const NUMCARDS = 6;

// colormap arrives with M14.
export function new_player_t() {
  return {
    mo: null, // mobj_t* — the player's mobj (P_SpawnPlayer)
    playerstate: PST_LIVE, // playerstate_t (C: zero-init == PST_LIVE)
    cmd: new_ticcmd_t(), // ticcmd_t — sampled per tick (G_BuildTiccmd, M10h)

    // Determine POV, including viewpoint bobbing while movement.
    viewz: 0, // fixed_t — focal origin above r.z
    viewheight: 0, // fixed_t — base height above floor for viewz
    deltaviewheight: 0, // fixed_t — bob/squat speed
    bob: 0, // fixed_t — bounded/scaled total momentum

    // Only used between levels; mo->health is used during levels.
    health: 0,

    cards: new Array(NUMCARDS).fill(false), // boolean[NUMCARDS] (M11e: C NUMCARDS == 6)

    // M10g (P_PlayerThink): weapon ownership + power-up timers. Array sizes are
    // NUMWEAPONS (9) / NUMPOWERS (6) from doomdef.h; the wp_*/pw_* enums live in
    // p_user.js (importing them here would be circular).
    weaponowned: new Array(9).fill(false), // boolean[NUMWEAPONS]
    powers: new Array(6).fill(0), // int[NUMPOWERS]

    readyweapon: 0, // weapontype_t
    pendingweapon: 0, // weapontype_t — wp_nochange if not changing

    attackdown: 0, // int — true if button was down last tic
    usedown: 0, // int

    cheats: 0, // int — bit flags, for cheats and debug

    refire: 0, // int — refired shots are less accurate

    // For intermission stats.
    killcount: 0,
    itemcount: 0,
    secretcount: 0,

    // M16: d_player.h player_t `boolean didsecret;` — "if true, i did the
    // secret level". Set by G_DoCompleted / G_WorldDone (g_game.c), read by
    // the intermission (wminfo.didsecret).
    didsecret: false,

    message: null, // char* — hint message

    damagecount: 0, // int — for screen flashing (red or bright)
    bonuscount: 0, // int

    extralight: 0, // int — so gun flashes light up areas
    fixedcolormap: 0, // int — current PLAYPAL

    // M12a: fields the status bar / G_PlayerReborn need (d_player.h).
    armorpoints: 0, // int — current armor point total
    armortype: 0, // int — am_nothing / green / blue armor
    ammo: new Array(4).fill(0), // int[NUMAMMO] — NUMAMMO == 4 (doomdef.h)
    maxammo: new Array(4).fill(0), // int[NUMAMMO] — G_PlayerReborn fills these
    backpack: false, // boolean — carries double ammo capacity
    attacker: null, // player_t* — last attacker (null = none)
    frags: new Array(4).fill(0), // int[MAXPLAYERS] — MAXPLAYERS == 4

    // M13a: psprites[NUMPSPRITES] (d_player.h 161) — pspdef_t {state,tics,sx,sy}.
    // state is the states[] OBJECT (pointer decision in brief/17-M13-SMALL.md);
    // P_SetPsprite (p_pspr.js) fills these.
    psprites: [
      { state: null, tics: 0, sx: 0, sy: 0 }, // ps_weapon
      { state: null, tics: 0, sx: 0, sy: 0 }, // ps_flash
    ],
  };
}

// port of P_SpawnPlayer (p_mobj.c 642-707).
// Called when a player is spawned on the level. Most of the player structure
// stays unchanged between levels.
// M10f basic version: P_SetupPsprites (M13), ST_Start / HU_Start (M12) and
// the deathmatch card grant are deferred. G_PlayerReborn is wired in M10i.
export function P_SpawnPlayer(mthing) {
  let p;
  let mobj;
  const n = mthing.type - 1;

  // not playing?
  if (!playeringame[n]) return;

  // C: p = &players[mthing->type-1]; — players[] is a static array in C; the
  // player_t is created on demand here (JS has no address-of an empty slot).
  p = players[n];
  if (!p) p = players[n] = new_player_t();

  // C: if (p->playerstate == PST_REBORN) G_PlayerReborn (mthing->type-1);
  // M10i: G_InitNew marks every player PST_REBORN, so the first P_SpawnPlayer
  // of a level (and every respawn after death) goes through G_PlayerReborn,
  // which resets the player_t (health = MAXHEALTH, pistol, PST_LIVE, ...).
  // A player created on demand just above is PST_LIVE (0), so the branch is
  // only taken when G_InitNew / G_DoLoadLevel asked for a reborn.
  if (p.playerstate === PST_REBORN) G_PlayerReborn(n);

  const x = (mthing.x << 16) | 0;
  const y = (mthing.y << 16) | 0;
  const z = ONFLOORZ;
  mobj = P_SpawnMobj(x, y, z, MT_PLAYER);

  // set color translations for player sprites
  // C: if (mthing->type > 1) mobj->flags |= (mthing->type-1)<<MF_TRANSSHIFT;
  if (mthing.type > 1) mobj.flags |= (mthing.type - 1) << MF_TRANSSHIFT;

  // C: mobj->angle = ANG45 * (mthing->angle/45);
  mobj.angle = (ANG45 * Math.floor(mthing.angle / 45)) >>> 0;
  mobj.player = p;
  mobj.health = p.health;

  p.mo = mobj;
  p.playerstate = PST_LIVE;
  p.refire = 0;
  p.message = null;
  p.damagecount = 0;
  p.bonuscount = 0;
  p.extralight = 0;
  p.fixedcolormap = 0;
  p.viewheight = VIEWHEIGHT;

  // C: P_SetupPsprites (p); — M13q: p_pspr.js registers P_SetupPsprites on S
  // (a static import here would close the p_mobj -> p_pspr -> p_mobj cycle and
  // TDZ-error on p_pspr.js's top-level ACTIONS.* assignments, the same trap as
  // the P_DamageMobj forwarder in p_map.js). Guarded: contexts that never load
  // p_pspr.js (bare unit tests) keep the previous no-op behavior.
  if (S.P_SetupPsprites) S.P_SetupPsprites(p);
  // C: if (deathmatch) for (i=0 ; i<NUMCARDS ; i++) p->cards[i] = true; —
  // no deathmatch in M10.
  // C: if (mthing->type-1 == consoleplayer) { ST_Start (); HU_Start (); } —
  // M12g: ST_Start is called from G_DoLoadLevel (g_game.js) right after the
  // mapthing spawn loop instead: p_mobj.js cannot import st_stuff.js (st_stuff
  // reads NUMCARDS from p_mobj at module top level -> TDZ in the cycle).
  // HU_Start: TODO M12j (heads-up text).
}

// port of P_SpawnMapThing (p_mobj.c 708-867).
// The fields of the mapthing should already be in host byte order.
// M10f basic version + M14b: the skill flags (multiplayer-only bit 16 and the
// gameskill bit) and the totalkills / totalitems counting are ported. Still
// not ported: deathmatch / -nomonsters / MF_NOTDMATCH filtering (deathmatch
// is always false and -nomonsters does not exist in this port — kept as
// comments) and the playerstarts[] save (M10i). Spawns a mobj for every
// mapthing whose type has a mobjinfo entry; player starts (type <= 4) go
// through P_SpawnPlayer.
export function P_SpawnMapThing(mthing) {
  let i;
  let mobj;
  let x;
  let y;
  let z;

  // C: count deathmatch start positions (mthing->type == 11) into
  // deathmatchstarts[]. No deathmatch in M10 — deathmatch starts are neither
  // spawned nor saved.
  if (mthing.type === 11) {
    return;
  }

  // check for players specially
  if (mthing.type <= 4) {
    // C: playerstarts[mthing->type-1] = *mthing; — TODO M10i (respawning).
    // C: if (!deathmatch) P_SpawnPlayer (mthing); — no deathmatch in M10.
    P_SpawnPlayer(mthing);
    return;
  }

  // check for apropriate skill level
  // C: if (!netgame && (mthing->options & 16)) return;
  if (!netgame && (mthing.options & 16)) return;

  // C: if (gameskill == sk_baby) bit = 1;
  //    else if (gameskill == sk_nightmare) bit = 4;
  //    else bit = 1<<(gameskill-1);
  // Map thing option bits: 1 = skill 1-2, 2 = skill 3, 4 = skill 4-5.
  let bit;
  if (S.gameskill === sk_baby) bit = 1;
  else if (S.gameskill === sk_nightmare) bit = 4;
  else bit = 1 << (S.gameskill - 1);

  // C: if (!(mthing->options & bit)) return;
  if (!(mthing.options & bit)) return;

  // find which type to spawn: map thing number (doomednum) -> mobjinfo index
  i = -1;
  for (let k = 0; k < mobjinfo.length; k++) {
    if (mthing.type === mobjinfo[k].doomednum) {
      i = k;
      break;
    }
  }

  // C: I_Error ("P_SpawnMapThing: Unknown type %i at (%i, %i)", ...) — the
  // M10f basic version skips unknown types instead of erroring (brief: "spawn
  // a mobj for every mapthing whose type has a mobjinfo").
  if (i < 0) {
    return;
  }

  // C: don't spawn keycards and players in deathmatch (MF_NOTDMATCH) — no
  // deathmatch in M10.
  // C: don't spawn any monsters if -nomonsters — no -nomonsters in M10.

  // spawn it
  x = (mthing.x << 16) | 0;
  y = (mthing.y << 16) | 0;

  if (mobjinfo[i].flags & MF_SPAWNCEILING) z = ONCEILINGZ;
  else z = ONFLOORZ;

  mobj = P_SpawnMobj(x, y, z, i);
  // C: mobj->spawnpoint = *mthing; (struct copy)
  mobj.spawnpoint = { ...mthing };

  // C: if (mobj->tics > 0) mobj->tics = 1 + (P_Random () % mobj->tics);
  if (mobj.tics > 0) mobj.tics = 1 + (P_Random() % mobj.tics);
  // C: if (mobj->flags & MF_COUNTKILL) totalkills++;
  if (mobj.flags & MF_COUNTKILL) S.totalkills++;
  // C: if (mobj->flags & MF_COUNTITEM) totalitems++;
  if (mobj.flags & MF_COUNTITEM) S.totalitems++;

  // C: mobj->angle = ANG45 * (mthing->angle/45);
  mobj.angle = (ANG45 * Math.floor(mthing.angle / 45)) >>> 0;
  if (mthing.options & MTF_AMBUSH) mobj.flags |= MF_AMBUSH;
}