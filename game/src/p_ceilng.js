// p_ceilng.js — ceiling animation (lowering, crushing, raising).
// Port of references/DOOM/linuxdoom-1.10/p_ceilng.c (whole file, 335 lines):
//   activeceilings           (45)
//   T_MoveCeiling            (52-165)
//   EV_DoCeiling             (171-246)
//   P_AddActiveCeiling       (251-263)
//   P_RemoveActiveCeiling    (270-284)
//   P_ActivateInStasisCeiling (291-304)
//   EV_CeilingCrushStop      (314-334)
//
// ceiling_t is a plain object whose first fields are the thinker_t (prev,
// next, function), so the ceiling object IS its own thinker node (C embeds
// thinker_t at the head of ceiling_t and passes &ceiling->thinker). A C
// `ceiling->thinker.function.acp1 = (actionf_p1) T_MoveCeiling` becomes
// `ceiling.function = T_MoveCeiling`; P_RunThinkers calls `t.function(t)`,
// so T_MoveCeiling receives the ceiling itself.
//
// ceiling_e / CEILSPEED / CEILWAIT / MAXCEILINGS come from p_spec.h 478-520.

import { P_AddThinker, P_RemoveThinker } from './p_tick.js';
import { T_MovePlane, pastdest, crushed } from './p_floor.js';
import { sectors } from './p_setup.js';
import {
  P_FindSectorFromLineTag,
  P_FindHighestCeilingSurrounding,
} from './p_spec.js';
import { FRACUNIT } from './m_fixed.js';
import { S } from './doomstat.js';
// M15: ceiling sounds (s_sound.js port of s_sound.c).
import { S_StartSound } from './s_sound.js';
import { sfx_stnmov, sfx_pstop } from './gen/sounds.js';

// ceiling_e (p_spec.h 478-489)
export const lowerToFloor = 0;
export const raiseToHighest = 1;
export const lowerAndCrush = 2;
export const crushAndRaise = 3;
export const fastCrushAndRaise = 4;
export const silentCrushAndRaise = 5;

// p_spec.h 516-518
export const CEILSPEED = FRACUNIT;
export const CEILWAIT = 150;
export const MAXCEILINGS = 30;

// port of C: ceiling_t* activeceilings[MAXCEILINGS];
export const activeceilings = new Array(MAXCEILINGS).fill(null);

// port of T_MoveCeiling (p_ceilng.c 52-165).
export function T_MoveCeiling(ceiling) {
  let res;

  switch (ceiling.direction) {
    case 0:
      // IN STASIS
      break;

    case 1:
      // UP
      res = T_MovePlane(
        ceiling.sector,
        ceiling.speed,
        ceiling.topheight,
        false,
        1,
        ceiling.direction
      );

      if (!(S.leveltime & 7)) {
        switch (ceiling.type) {
          case silentCrushAndRaise:
            break;
          default:
            S_StartSound(ceiling.sector.soundorg, sfx_stnmov);
            break;
        }
      }

      if (res === pastdest) {
        switch (ceiling.type) {
          case raiseToHighest:
            P_RemoveActiveCeiling(ceiling);
            break;

          case silentCrushAndRaise:
            S_StartSound(ceiling.sector.soundorg, sfx_pstop);
            // C: falls through
          case fastCrushAndRaise:
          case crushAndRaise:
            ceiling.direction = -1;
            break;

          default:
            break;
        }
      }
      break;

    case -1:
      // DOWN
      res = T_MovePlane(
        ceiling.sector,
        ceiling.speed,
        ceiling.bottomheight,
        ceiling.crush,
        1,
        ceiling.direction
      );

      if (!(S.leveltime & 7)) {
        switch (ceiling.type) {
          case silentCrushAndRaise:
            break;
          default:
            S_StartSound(ceiling.sector.soundorg, sfx_stnmov);
            break;
        }
      }

      if (res === pastdest) {
        switch (ceiling.type) {
          case silentCrushAndRaise:
            S_StartSound(ceiling.sector.soundorg, sfx_pstop);
            // C: falls through
          case crushAndRaise:
            ceiling.speed = CEILSPEED;
            // C: falls through
          case fastCrushAndRaise:
            ceiling.direction = 1;
            break;

          case lowerAndCrush:
          case lowerToFloor:
            P_RemoveActiveCeiling(ceiling);
            break;

          default:
            break;
        }
      } else {
        // ( res != pastdest )
        if (res === crushed) {
          switch (ceiling.type) {
            case silentCrushAndRaise:
            case crushAndRaise:
            case lowerAndCrush:
              ceiling.speed = CEILSPEED / 8;
              break;

            default:
              break;
          }
        }
      }
      break;
  }
}

// port of EV_DoCeiling (p_ceilng.c 171-246).
// Move a ceiling up/down and all around!
export function EV_DoCeiling(line, type) {
  let secnum;
  let rtn;
  let sec;
  let ceiling;

  secnum = -1;
  rtn = 0;

  //	Reactivate in-stasis ceilings...for certain types.
  switch (type) {
    case fastCrushAndRaise:
    case silentCrushAndRaise:
    case crushAndRaise:
      P_ActivateInStasisCeiling(line);
    // C: no break here, falls through to default
    default:
      break;
  }

  while ((secnum = P_FindSectorFromLineTag(line, secnum)) >= 0) {
    sec = sectors[secnum];

    if (sec.specialdata) continue;

    // new ceiling thinker
    rtn = 1;
    // C: ceiling = Z_Malloc(sizeof(*ceiling), PU_LEVSPEC, 0);
    ceiling = {
      prev: null,
      next: null,
      function: null,
      type: 0,
      sector: null,
      bottomheight: 0,
      topheight: 0,
      speed: 0,
      crush: false,
      direction: 0,
      tag: 0,
      olddirection: 0,
    };
    P_AddThinker(ceiling);
    sec.specialdata = ceiling;
    // C: ceiling->thinker.function.acp1 = (actionf_p1) T_MoveCeiling;
    ceiling.function = T_MoveCeiling;
    ceiling.sector = sec;
    ceiling.crush = false;

    switch (type) {
      case fastCrushAndRaise:
        ceiling.crush = true;
        ceiling.topheight = sec.ceilingheight;
        ceiling.bottomheight = sec.floorheight + 8 * FRACUNIT;
        ceiling.direction = -1;
        ceiling.speed = CEILSPEED * 2;
        break;

      case silentCrushAndRaise:
      case crushAndRaise:
        ceiling.crush = true;
        ceiling.topheight = sec.ceilingheight;
        // C: falls through
      case lowerAndCrush:
      case lowerToFloor:
        ceiling.bottomheight = sec.floorheight;
        if (type !== lowerToFloor) ceiling.bottomheight += 8 * FRACUNIT;
        ceiling.direction = -1;
        ceiling.speed = CEILSPEED;
        break;

      case raiseToHighest:
        ceiling.topheight = P_FindHighestCeilingSurrounding(sec);
        ceiling.direction = 1;
        ceiling.speed = CEILSPEED;
        break;
    }

    ceiling.tag = sec.tag;
    ceiling.type = type;
    P_AddActiveCeiling(ceiling);
  }
  return rtn;
}

// port of P_AddActiveCeiling (p_ceilng.c 251-263).
export function P_AddActiveCeiling(c) {
  for (let i = 0; i < MAXCEILINGS; i++) {
    if (activeceilings[i] === null) {
      activeceilings[i] = c;
      return;
    }
  }
  throw new Error('P_AddActiveCeiling: no more ceilings!'); // C: I_Error
}

// port of P_RemoveActiveCeiling (p_ceilng.c 270-284).
export function P_RemoveActiveCeiling(c) {
  for (let i = 0; i < MAXCEILINGS; i++) {
    if (activeceilings[i] === c) {
      activeceilings[i].sector.specialdata = null;
      P_RemoveThinker(activeceilings[i]);
      activeceilings[i] = null;
      return;
    }
  }
  throw new Error("P_RemoveActiveCeiling: can't find ceiling!"); // C: I_Error
}

// port of P_ActivateInStasisCeiling (p_ceilng.c 291-304).
export function P_ActivateInStasisCeiling(line) {
  for (let i = 0; i < MAXCEILINGS; i++) {
    if (
      activeceilings[i] &&
      activeceilings[i].tag === line.tag &&
      activeceilings[i].direction === 0
    ) {
      activeceilings[i].direction = activeceilings[i].olddirection;
      // C: activeceilings[i]->thinker.function.acp1 = (actionf_p1) T_MoveCeiling;
      activeceilings[i].function = T_MoveCeiling;
    }
  }
}

// port of EV_CeilingCrushStop (p_ceilng.c 314-334).
// Stop a ceiling from crushing!
export function EV_CeilingCrushStop(line) {
  let rtn;

  rtn = 0;
  for (let i = 0; i < MAXCEILINGS; i++) {
    if (
      activeceilings[i] &&
      activeceilings[i].tag === line.tag &&
      activeceilings[i].direction !== 0
    ) {
      activeceilings[i].olddirection = activeceilings[i].direction;
      // C: activeceilings[i]->thinker.function.acv = (actionf_v)NULL;
      // P_RunThinkers skips a null function, matching C's NULL check.
      activeceilings[i].function = null;
      activeceilings[i].direction = 0; // in-stasis
      rtn = 1;
    }
  }

  return rtn;
}