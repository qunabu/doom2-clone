// p_doors.js — port of p_doors.c (door animation code: opening/closing).
// M11e: T_VerticalDoor + EV_DoLockedDoor (p_doors.c 1-262).
// M11f: EV_DoDoor / EV_VerticalDoor / P_SpawnDoorCloseIn30 /
// P_SpawnDoorRaiseIn5Mins (p_doors.c 263-565). Sliding doors (p_doors.c
// 566-764, #if 0 in C) are skipped: not used by DOOM II.
import { P_RemoveThinker, P_AddThinker } from './p_tick.js';
import { T_MovePlane, pastdest, crushed } from './p_floor.js';
import { sides, sectors } from './p_setup.js';
import {
  P_FindSectorFromLineTag,
  P_FindLowestCeilingSurrounding,
} from './p_spec.js';
import { FRACUNIT } from './m_fixed.js';
import {
  it_bluecard,
  it_yellowcard,
  it_redcard,
  it_blueskull,
  it_yellowskull,
  it_redskull,
} from './p_mobj.js';
// M15: door sounds (s_sound.js port of s_sound.c).
import { S_StartSound } from './s_sound.js';
import {
  sfx_bdcls,
  sfx_dorcls,
  sfx_doropn,
  sfx_bdopn,
  sfx_oof,
} from './gen/sounds.js';

// port of p_spec.h VDOORSPEED / VDOORWAIT.
export const VDOORSPEED = FRACUNIT * 2;
export const VDOORWAIT = 150;

// port of p_spec.h vldoor_e.
export const normal = 0;
export const close30ThenOpen = 1;
export const close = 2;
export const open = 3;
export const raiseIn5Mins = 4;
export const blazeRaise = 5;
export const blazeOpen = 6;
export const blazeClose = 7;

// port of d_englsh.h lock messages used by EV_DoLockedDoor.
const PD_BLUEO = 'You need a blue key to activate this object';
const PD_REDO = 'You need a red key to activate this object';
const PD_YELLOWO = 'You need a yellow key to activate this object';

// port of d_englsh.h lock messages used by EV_VerticalDoor (M11f).
const PD_BLUEK = 'You need a blue key to open this door';
const PD_REDK = 'You need a red key to open this door';
const PD_YELLOWK = 'You need a yellow key to open this door';

//
// VERTICAL DOORS
//

// port of p_doors.c T_VerticalDoor
// void T_VerticalDoor (vldoor_t* door)
export function T_VerticalDoor(door) {
  let res;

  switch (door.direction) {
    case 0:
      // WAITING
      if (--door.topcountdown === 0) {
        switch (door.type) {
          case blazeRaise:
            door.direction = -1; // time to go back down
            S_StartSound(door.sector.soundorg, sfx_bdcls);
            break;

          case normal:
            door.direction = -1; // time to go back down
            S_StartSound(door.sector.soundorg, sfx_dorcls);
            break;

          case close30ThenOpen:
            door.direction = 1;
            S_StartSound(door.sector.soundorg, sfx_doropn);
            break;

          default:
            break;
        }
      }
      break;

    case 2:
      // INITIAL WAIT
      if (--door.topcountdown === 0) {
        switch (door.type) {
          case raiseIn5Mins:
            door.direction = 1;
            door.type = normal;
            S_StartSound(door.sector.soundorg, sfx_doropn);
            break;

          default:
            break;
        }
      }
      break;

    case -1:
      // DOWN
      res = T_MovePlane(
        door.sector,
        door.speed,
        door.sector.floorheight,
        false,
        1,
        door.direction
      );
      if (res === pastdest) {
        switch (door.type) {
          case blazeRaise:
          case blazeClose:
            door.sector.specialdata = null;
            P_RemoveThinker(door); // unlink and free
            S_StartSound(door.sector.soundorg, sfx_bdcls);
            break;

          case normal:
          case close:
            door.sector.specialdata = null;
            P_RemoveThinker(door); // unlink and free
            break;

          case close30ThenOpen:
            door.direction = 0;
            door.topcountdown = 35 * 30;
            break;

          default:
            break;
        }
      } else if (res === crushed) {
        switch (door.type) {
          case blazeClose:
          case close: // DO NOT GO BACK UP!
            break;

          default:
            door.direction = 1;
            S_StartSound(door.sector.soundorg, sfx_doropn);
            break;
        }
      }
      break;

    case 1:
      // UP
      res = T_MovePlane(door.sector, door.speed, door.topheight, false, 1, door.direction);

      if (res === pastdest) {
        switch (door.type) {
          case blazeRaise:
          case normal:
            door.direction = 0; // wait at top
            door.topcountdown = door.topwait;
            break;

          case close30ThenOpen:
          case blazeOpen:
          case open:
            door.sector.specialdata = null;
            P_RemoveThinker(door); // unlink and free
            break;

          default:
            break;
        }
      }
      break;
  }
}

//
// EV_DoLockedDoor
// Move a locked door up/down
//
// port of p_doors.c EV_DoLockedDoor
// int EV_DoLockedDoor (line_t* line, vldoor_e type, mobj_t* thing)
export function EV_DoLockedDoor(line, type, thing) {
  let p;

  p = thing.player;

  if (!p) return 0;

  switch (line.special) {
    case 99: // Blue Lock
    case 133:
      if (!p) return 0;
      if (!p.cards[it_bluecard] && !p.cards[it_blueskull]) {
        p.message = PD_BLUEO;
        S_StartSound(null, sfx_oof);
        return 0;
      }
      break;

    case 134: // Red Lock
    case 135:
      if (!p) return 0;
      if (!p.cards[it_redcard] && !p.cards[it_redskull]) {
        p.message = PD_REDO;
        S_StartSound(null, sfx_oof);
        return 0;
      }
      break;

    case 136: // Yellow Lock
    case 137:
      if (!p) return 0;
      if (!p.cards[it_yellowcard] && !p.cards[it_yellowskull]) {
        p.message = PD_YELLOWO;
        S_StartSound(null, sfx_oof);
        return 0;
      }
      break;
  }

  // EV_DoDoor is defined below (M11f, p_doors.c 263-565).
  return EV_DoDoor(line, type);
}

//
// EV_DoDoor : open a door
//

// port of p_doors.c EV_DoDoor
// int EV_DoDoor (line_t* line, vldoor_e type)
export function EV_DoDoor(line, type) {
  let secnum = -1;
  let rtn = 0;

  while ((secnum = P_FindSectorFromLineTag(line, secnum)) >= 0) {
    const sec = sectors[secnum];
    if (sec.specialdata) continue;

    // new door thinker
    rtn = 1;
    const door = {
      prev: null,
      next: null,
      function: T_VerticalDoor,
      sector: sec,
      type: type,
      topwait: VDOORWAIT,
      speed: VDOORSPEED,
      topcountdown: 0,
      topheight: 0,
      direction: 0,
    };
    P_AddThinker(door);
    sec.specialdata = door;

    switch (type) {
      case blazeClose:
        door.topheight = P_FindLowestCeilingSurrounding(sec);
        door.topheight -= 4 * FRACUNIT;
        door.direction = -1;
        door.speed = VDOORSPEED * 4;
        S_StartSound(door.sector.soundorg, sfx_bdcls);
        break;

      case close:
        door.topheight = P_FindLowestCeilingSurrounding(sec);
        door.topheight -= 4 * FRACUNIT;
        door.direction = -1;
        S_StartSound(door.sector.soundorg, sfx_dorcls);
        break;

      case close30ThenOpen:
        door.topheight = sec.ceilingheight;
        door.direction = -1;
        S_StartSound(door.sector.soundorg, sfx_dorcls);
        break;

      case blazeRaise:
      case blazeOpen:
        door.direction = 1;
        door.topheight = P_FindLowestCeilingSurrounding(sec);
        door.topheight -= 4 * FRACUNIT;
        door.speed = VDOORSPEED * 4;
        if (door.topheight != sec.ceilingheight) {
          S_StartSound(door.sector.soundorg, sfx_bdopn);
        }
        break;

      case normal:
      case open:
        door.direction = 1;
        door.topheight = P_FindLowestCeilingSurrounding(sec);
        door.topheight -= 4 * FRACUNIT;
        if (door.topheight != sec.ceilingheight) {
          S_StartSound(door.sector.soundorg, sfx_doropn);
        }
        break;

      default:
        break;
    }
  }
  return rtn;
}

//
// EV_VerticalDoor : open a door manually, no tag value
//

// port of p_doors.c EV_VerticalDoor
// void EV_VerticalDoor (line_t* line, mobj_t* thing)
export function EV_VerticalDoor(line, thing) {
  let player;
  let sec;
  let door;
  let side;

  side = 0; // only front sides can be used

  // Check for locks
  player = thing.player;

  switch (line.special) {
    case 26: // Blue Lock
    case 32:
      if (!player) return;

      if (!player.cards[it_bluecard] && !player.cards[it_blueskull]) {
        player.message = PD_BLUEK;
        S_StartSound(null, sfx_oof);
        return;
      }
      break;

    case 27: // Yellow Lock
    case 34:
      if (!player) return;

      if (!player.cards[it_yellowcard] && !player.cards[it_yellowskull]) {
        player.message = PD_YELLOWK;
        S_StartSound(null, sfx_oof);
        return;
      }
      break;

    case 28: // Red Lock
    case 33:
      if (!player) return;

      if (!player.cards[it_redcard] && !player.cards[it_redskull]) {
        player.message = PD_REDK;
        S_StartSound(null, sfx_oof);
        return;
      }
      break;
  }

  // if the sector has an active thinker, use it
  // C: sec = sides[line->sidenum[side^1]].sector; secnum = sec - sectors
  // (secnum is a dead store in C and is not kept here)
  sec = sides[line.sidenum[side ^ 1]].sector;

  if (sec.specialdata) {
    door = sec.specialdata;
    switch (line.special) {
      case 1: // ONLY FOR "RAISE" DOORS, NOT "OPEN"s
      case 26:
      case 27:
      case 28:
      case 117:
        if (door.direction == -1) door.direction = 1;
        // go back up
        else {
          if (!thing.player) return; // JDC: bad guys never close doors

          door.direction = -1; // start going down immediately
        }
        return;
    }
  }

  // for proper sound
  switch (line.special) {
    case 117: // BLAZING DOOR RAISE
    case 118: // BLAZING DOOR OPEN
      S_StartSound(sec.soundorg, sfx_bdopn);
      break;

    case 1: // NORMAL DOOR SOUND
    case 31:
      S_StartSound(sec.soundorg, sfx_doropn);
      break;

    default: // LOCKED DOOR SOUND
      S_StartSound(sec.soundorg, sfx_doropn);
      break;
  }

  // new door thinker
  door = {
    prev: null,
    next: null,
    function: T_VerticalDoor,
    sector: sec,
    direction: 1,
    speed: VDOORSPEED,
    topwait: VDOORWAIT,
    topcountdown: 0,
    topheight: 0,
    type: normal,
  };
  P_AddThinker(door);
  sec.specialdata = door;

  switch (line.special) {
    case 1:
    case 26:
    case 27:
    case 28:
      door.type = normal;
      break;

    case 31:
    case 32:
    case 33:
    case 34:
      door.type = open;
      line.special = 0;
      break;

    case 117: // blazing door raise
      door.type = blazeRaise;
      door.speed = VDOORSPEED * 4;
      break;

    case 118: // blazing door open
      door.type = blazeOpen;
      line.special = 0;
      door.speed = VDOORSPEED * 4;
      break;
  }

  // find the top and bottom of the movement range
  door.topheight = P_FindLowestCeilingSurrounding(sec);
  door.topheight -= 4 * FRACUNIT;
}

//
// Spawn a door that closes after 30 seconds
//

// port of p_doors.c P_SpawnDoorCloseIn30
// void P_SpawnDoorCloseIn30 (sector_t* sec)
export function P_SpawnDoorCloseIn30(sec) {
  const door = {
    prev: null,
    next: null,
    function: T_VerticalDoor,
    sector: sec,
    direction: 0,
    type: normal,
    speed: VDOORSPEED,
    topcountdown: 30 * 35,
    topwait: 0,
    topheight: 0,
  };

  P_AddThinker(door);

  sec.specialdata = door;
  sec.special = 0;
}

//
// Spawn a door that opens after 5 minutes
//

// port of p_doors.c P_SpawnDoorRaiseIn5Mins
// void P_SpawnDoorRaiseIn5Mins (sector_t* sec, int secnum)
// (secnum is unused in C; kept for signature parity)
export function P_SpawnDoorRaiseIn5Mins(sec, secnum) {
  const door = {
    prev: null,
    next: null,
    function: T_VerticalDoor,
    sector: sec,
    direction: 2,
    type: raiseIn5Mins,
    speed: VDOORSPEED,
    topcountdown: 5 * 60 * 35,
    topwait: VDOORWAIT,
    topheight: 0,
  };

  P_AddThinker(door);

  sec.specialdata = door;
  sec.special = 0;

  door.topheight = P_FindLowestCeilingSurrounding(sec);
  door.topheight -= 4 * FRACUNIT;
}