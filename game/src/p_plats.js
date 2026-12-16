// p_plats.js — plats (elevator platforms) code, raising/lowering.
// Port of references/DOOM/linuxdoom-1.10/p_plats.c (whole file, 314 lines):
//   activeplats          (46)
//   T_PlatRaise          (52-131)
//   EV_DoPlat            (136-244)
//   P_ActivateInStasis   (247-260)
//   EV_StopPlat          (262-274)
//   P_AddActivePlat      (276-286)
//   P_RemoveActivePlat   (288-300)
//
// plat_t is a plain object whose first fields are the thinker_t (prev, next,
// function), so the plat object IS its own thinker node (C embeds thinker_t
// at the head of plat_t and passes &plat->thinker). A C
// `plat->thinker.function.acp1 = (actionf_p1) T_PlatRaise` becomes
// `plat.function = T_PlatRaise`; P_RunThinkers calls `t.function(t)`, so
// T_PlatRaise receives the plat itself.
//
// plat_e / plattype_e enums and PLATWAIT / PLATSPEED / MAXPLATS come from
// p_spec.h 261-306.

import { P_AddThinker, P_RemoveThinker } from './p_tick.js';
import { T_MovePlane, pastdest, crushed } from './p_floor.js';
import { sectors, sides } from './p_setup.js';
import {
  P_FindSectorFromLineTag,
  P_FindNextHighestFloor,
  P_FindLowestFloorSurrounding,
  P_FindHighestFloorSurrounding,
} from './p_spec.js';
import { FRACUNIT } from './m_fixed.js';
import { P_Random } from './m_random.js';
import { S } from './doomstat.js';
// M15: plat sounds (s_sound.js port of s_sound.c).
import { S_StartSound } from './s_sound.js';
import { sfx_stnmov, sfx_pstart, sfx_pstop } from './gen/sounds.js';

// plat_e (p_spec.h 261-267)
export const up = 0;
export const down = 1;
export const waiting = 2;
export const in_stasis = 3;

// plattype_e (p_spec.h 271-281)
export const perpetualRaise = 0;
export const downWaitUpStay = 1;
export const raiseAndChange = 2;
export const raiseToNearestAndChange = 3;
export const blazeDWUS = 4;

// p_spec.h 304-306
export const PLATWAIT = 3;
export const PLATSPEED = FRACUNIT;
export const MAXPLATS = 30;

// port of C: plat_t* activeplats[MAXPLATS];
export const activeplats = new Array(MAXPLATS).fill(null);

// port of T_PlatRaise (p_plats.c 52-131).
// Move a plat up and down.
export function T_PlatRaise(plat) {
  let res;

  switch (plat.status) {
    case up:
      res = T_MovePlane(plat.sector, plat.speed, plat.high, plat.crush, 0, 1);

      if (plat.type === raiseAndChange || plat.type === raiseToNearestAndChange) {
        if (!(S.leveltime & 7)) {
          S_StartSound(plat.sector.soundorg, sfx_stnmov);
        }
      }

      if (res === crushed && !plat.crush) {
        plat.count = plat.wait;
        plat.status = down;
        S_StartSound(plat.sector.soundorg, sfx_pstart);
      } else {
        if (res === pastdest) {
          plat.count = plat.wait;
          plat.status = waiting;
          S_StartSound(plat.sector.soundorg, sfx_pstop);

          switch (plat.type) {
            case blazeDWUS:
            case downWaitUpStay:
              P_RemoveActivePlat(plat);
              break;

            case raiseAndChange:
            case raiseToNearestAndChange:
              P_RemoveActivePlat(plat);
              break;

            default:
              break;
          }
        }
      }
      break;

    case down:
      res = T_MovePlane(plat.sector, plat.speed, plat.low, false, 0, -1);

      if (res === pastdest) {
        plat.count = plat.wait;
        plat.status = waiting;
        S_StartSound(plat.sector.soundorg, sfx_pstop);
      }
      break;

    case waiting:
      if (--plat.count === 0) {
        if (plat.sector.floorheight === plat.low) plat.status = up;
        else plat.status = down;
        S_StartSound(plat.sector.soundorg, sfx_pstart);
      }
    // C: the waiting case falls through to in_stasis, which only breaks.
    case in_stasis:
      break;
  }
}

// port of EV_DoPlat (p_plats.c 136-244).
// Do platforms. "amount" is only used for SOME platforms.
export function EV_DoPlat(line, type, amount) {
  let plat;
  let secnum;
  let rtn;
  let sec;

  secnum = -1;
  rtn = 0;

  //	Activate all <type> plats that are in_stasis
  switch (type) {
    case perpetualRaise:
      P_ActivateInStasis(line.tag);
      break;

    default:
      break;
  }

  while ((secnum = P_FindSectorFromLineTag(line, secnum)) >= 0) {
    sec = sectors[secnum];

    if (sec.specialdata) continue;

    // Find lowest & highest floors around sector
    rtn = 1;
    // C: plat = Z_Malloc(sizeof(*plat), PU_LEVSPEC, 0);
    plat = {
      prev: null,
      next: null,
      function: null,
      sector: null,
      speed: 0,
      low: 0,
      high: 0,
      wait: 0,
      count: 0,
      status: 0,
      oldstatus: 0,
      crush: false,
      tag: 0,
      type: 0,
    };
    P_AddThinker(plat);

    plat.type = type;
    plat.sector = sec;
    plat.sector.specialdata = plat;
    // C: plat->thinker.function.acp1 = (actionf_p1) T_PlatRaise;
    plat.function = T_PlatRaise;
    plat.crush = false;
    plat.tag = line.tag;

    switch (type) {
      case raiseToNearestAndChange:
        plat.speed = PLATSPEED / 2;
        sec.floorpic = sides[line.sidenum[0]].sector.floorpic;
        plat.high = P_FindNextHighestFloor(sec, sec.floorheight);
        plat.wait = 0;
        plat.status = up;
        // NO MORE DAMAGE, IF APPLICABLE
        sec.special = 0;

        S_StartSound(sec.soundorg, sfx_stnmov);
        break;

      case raiseAndChange:
        plat.speed = PLATSPEED / 2;
        sec.floorpic = sides[line.sidenum[0]].sector.floorpic;
        plat.high = sec.floorheight + amount * FRACUNIT;
        plat.wait = 0;
        plat.status = up;

        S_StartSound(sec.soundorg, sfx_stnmov);
        break;

      case downWaitUpStay:
        plat.speed = PLATSPEED * 4;
        plat.low = P_FindLowestFloorSurrounding(sec);

        if (plat.low > sec.floorheight) plat.low = sec.floorheight;

        plat.high = sec.floorheight;
        plat.wait = 35 * PLATWAIT;
        plat.status = down;
        S_StartSound(sec.soundorg, sfx_pstart);
        break;

      case blazeDWUS:
        plat.speed = PLATSPEED * 8;
        plat.low = P_FindLowestFloorSurrounding(sec);

        if (plat.low > sec.floorheight) plat.low = sec.floorheight;

        plat.high = sec.floorheight;
        plat.wait = 35 * PLATWAIT;
        plat.status = down;
        S_StartSound(sec.soundorg, sfx_pstart);
        break;

      case perpetualRaise:
        plat.speed = PLATSPEED;
        plat.low = P_FindLowestFloorSurrounding(sec);

        if (plat.low > sec.floorheight) plat.low = sec.floorheight;

        plat.high = P_FindHighestFloorSurrounding(sec);

        if (plat.high < sec.floorheight) plat.high = sec.floorheight;

        plat.wait = 35 * PLATWAIT;
        plat.status = P_Random() & 1;

        S_StartSound(sec.soundorg, sfx_pstart);
        break;
    }
    P_AddActivePlat(plat);
  }
  return rtn;
}

// port of P_ActivateInStasis (p_plats.c 247-260).
export function P_ActivateInStasis(tag) {
  for (let i = 0; i < MAXPLATS; i++) {
    if (activeplats[i] && activeplats[i].tag === tag && activeplats[i].status === in_stasis) {
      activeplats[i].status = activeplats[i].oldstatus;
      // C: (activeplats[i])->thinker.function.acp1 = (actionf_p1) T_PlatRaise;
      activeplats[i].function = T_PlatRaise;
    }
  }
}

// port of EV_StopPlat (p_plats.c 262-274).
export function EV_StopPlat(line) {
  for (let j = 0; j < MAXPLATS; j++) {
    if (activeplats[j] && activeplats[j].status !== in_stasis && activeplats[j].tag === line.tag) {
      activeplats[j].oldstatus = activeplats[j].status;
      activeplats[j].status = in_stasis;
      // C: (activeplats[j])->thinker.function.acv = (actionf_v)NULL;
      // P_RunThinkers skips a null function, matching C's NULL check.
      activeplats[j].function = null;
    }
  }
}

// port of P_AddActivePlat (p_plats.c 276-286).
export function P_AddActivePlat(plat) {
  for (let i = 0; i < MAXPLATS; i++) {
    if (activeplats[i] === null) {
      activeplats[i] = plat;
      return;
    }
  }
  throw new Error('P_AddActivePlat: no more plats!'); // C: I_Error
}

// port of P_RemoveActivePlat (p_plats.c 288-300).
export function P_RemoveActivePlat(plat) {
  for (let i = 0; i < MAXPLATS; i++) {
    if (plat === activeplats[i]) {
      activeplats[i].sector.specialdata = null;
      P_RemoveThinker(activeplats[i]);
      activeplats[i] = null;

      return;
    }
  }
  throw new Error("P_RemoveActivePlat: can't find plat!"); // C: I_Error
}