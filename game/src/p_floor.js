// p_floor.js — port of p_floor.c (floor animation: raising stairs).
// M11c: T_MovePlane, T_MoveFloor (p_floor.c lines 1-258).
// M11d: EV_DoFloor, EV_BuildStairs (p_floor.c lines 259-555).
import { P_ChangeSector } from './p_map.js';
import { P_RemoveThinker, P_AddThinker } from './p_tick.js';
import { S } from './doomstat.js';
import { sectors, ML_TWOSIDED } from './p_setup.js';
import { FRACUNIT, MAXINT } from './m_fixed.js';
import { textureheight } from './r_data.js';
import {
  P_FindSectorFromLineTag,
  P_FindLowestFloorSurrounding,
  P_FindHighestFloorSurrounding,
  P_FindNextHighestFloor,
  P_FindLowestCeilingSurrounding,
  twoSided,
  getSide,
  getSector,
} from './p_spec.js';
// M15: floor/ stair movement sounds (s_sound.js port of s_sound.c).
import { S_StartSound } from './s_sound.js';
import { sfx_stnmov, sfx_pstop } from './gen/sounds.js';

// port of p_local.h result_e (return values of the plane movers).
export const ok = 0;
export const pastdest = 1;
export const crushed = 2;

// port of p_spec.h floor_e (floor move types).
// M11d: corrected to the C enum order in p_spec.h lines 540-573.
export const lowerFloor = 0;
export const lowerFloorToLowest = 1;
export const turboLower = 2;
export const raiseFloor = 3;
export const raiseFloorToNearest = 4;
export const raiseToTexture = 5;
export const lowerAndChange = 6;
export const raiseFloor24 = 7;
export const raiseFloor24AndChange = 8;
export const raiseFloorCrush = 9;
export const raiseFloorTurbo = 10;
export const donutRaise = 11;
export const raiseFloor512 = 12;

// port of p_spec.h stair_e.
export const build8 = 0;
export const turbo16 = 1;

// port of p_spec.h FLOORSPEED.
export const FLOORSPEED = FRACUNIT;

// port of p_floor.c T_MovePlane
// result_e T_MovePlane (sector_t* sector, fixed_t speed, fixed_t dest,
//                       boolean crush, int floorOrCeiling, int direction)
// Move a plane (floor or ceiling) and check for crushing.
export function T_MovePlane(sector, speed, dest, crush, floorOrCeiling, direction) {
  let flag;
  let lastpos;

  switch (floorOrCeiling) {
    case 0:
      // FLOOR
      switch (direction) {
        case -1:
          // DOWN
          if (((sector.floorheight - speed) | 0) < dest) {
            lastpos = sector.floorheight;
            sector.floorheight = dest;
            flag = P_ChangeSector(sector, crush);
            if (flag === true) {
              sector.floorheight = lastpos;
              P_ChangeSector(sector, crush);
              //return crushed;
            }
            return pastdest;
          } else {
            lastpos = sector.floorheight;
            sector.floorheight = (sector.floorheight - speed) | 0;
            flag = P_ChangeSector(sector, crush);
            if (flag === true) {
              sector.floorheight = lastpos;
              P_ChangeSector(sector, crush);
              return crushed;
            }
          }
          break;

        case 1:
          // UP
          if (((sector.floorheight + speed) | 0) > dest) {
            lastpos = sector.floorheight;
            sector.floorheight = dest;
            flag = P_ChangeSector(sector, crush);
            if (flag === true) {
              sector.floorheight = lastpos;
              P_ChangeSector(sector, crush);
              //return crushed;
            }
            return pastdest;
          } else {
            // COULD GET CRUSHED
            lastpos = sector.floorheight;
            sector.floorheight = (sector.floorheight + speed) | 0;
            flag = P_ChangeSector(sector, crush);
            if (flag === true) {
              if (crush === true) return crushed;
              sector.floorheight = lastpos;
              P_ChangeSector(sector, crush);
              return crushed;
            }
          }
          break;
      }
      break;

    case 1:
      // CEILING
      switch (direction) {
        case -1:
          // DOWN
          if (((sector.ceilingheight - speed) | 0) < dest) {
            lastpos = sector.ceilingheight;
            sector.ceilingheight = dest;
            flag = P_ChangeSector(sector, crush);

            if (flag === true) {
              sector.ceilingheight = lastpos;
              P_ChangeSector(sector, crush);
              //return crushed;
            }
            return pastdest;
          } else {
            // COULD GET CRUSHED
            lastpos = sector.ceilingheight;
            sector.ceilingheight = (sector.ceilingheight - speed) | 0;
            flag = P_ChangeSector(sector, crush);

            if (flag === true) {
              if (crush === true) return crushed;
              sector.ceilingheight = lastpos;
              P_ChangeSector(sector, crush);
              return crushed;
            }
          }
          break;

        case 1:
          // UP
          if (((sector.ceilingheight + speed) | 0) > dest) {
            lastpos = sector.ceilingheight;
            sector.ceilingheight = dest;
            flag = P_ChangeSector(sector, crush);
            if (flag === true) {
              sector.ceilingheight = lastpos;
              P_ChangeSector(sector, crush);
              //return crushed;
            }
            return pastdest;
          } else {
            lastpos = sector.ceilingheight;
            sector.ceilingheight = (sector.ceilingheight + speed) | 0;
            flag = P_ChangeSector(sector, crush);
            // UNUSED in C (#if 0): no crush handling for ceiling going up.
          }
          break;
      }
      break;
  }
  return ok;
}

// port of p_floor.c T_MoveFloor
// void T_MoveFloor (floormove_t* floor)
// MOVE A FLOOR TO IT'S DESTINATION (UP OR DOWN).
// The floor object is its own thinker (C embeds thinker_t as first member).
export function T_MoveFloor(floor) {
  let res;

  res = T_MovePlane(
    floor.sector,
    floor.speed,
    floor.floordestheight,
    floor.crush,
    0,
    floor.direction
  );

  if (!(S.leveltime & 7)) {
    S_StartSound(floor.sector.soundorg, sfx_stnmov);
  }

  if (res === pastdest) {
    floor.sector.specialdata = null;

    if (floor.direction === 1) {
      // C: case donutRaise falls through to default:break
      if (floor.type === donutRaise) {
        floor.sector.special = floor.newspecial;
        floor.sector.floorpic = floor.texture;
      }
    } else if (floor.direction === -1) {
      // C: case lowerAndChange falls through to default:break
      if (floor.type === lowerAndChange) {
        floor.sector.special = floor.newspecial;
        floor.sector.floorpic = floor.texture;
      }
    }
    P_RemoveThinker(floor);

    S_StartSound(floor.sector.soundorg, sfx_pstop);
  }
}

// port of p_floor.c EV_DoFloor
// int EV_DoFloor (line_t* line, floor_e floortype)
// Runs a floor move on every sector tagged with the line's tag.
// Returns 1 if at least one sector was started.
export function EV_DoFloor(line, floortype) {
  let secnum = -1;
  let rtn = 0;
  let i;

  while ((secnum = P_FindSectorFromLineTag(line, secnum)) >= 0) {
    let sec = sectors[secnum];

    // ALREADY MOVING?  IF SO, KEEP GOING...
    if (sec.specialdata) continue;

    // new floor thinker
    rtn = 1;
    const floor = {
      prev: null,
      next: null,
      function: T_MoveFloor,
      type: floortype,
      crush: false,
      sector: null,
      direction: 0,
      newspecial: 0,
      texture: 0,
      floordestheight: 0,
      speed: 0,
    };
    P_AddThinker(floor);
    sec.specialdata = floor;
    floor.type = floortype;
    floor.crush = false;

    switch (floortype) {
      case lowerFloor:
        floor.direction = -1;
        floor.sector = sec;
        floor.speed = FLOORSPEED;
        floor.floordestheight = P_FindHighestFloorSurrounding(sec);
        break;

      case lowerFloorToLowest:
        floor.direction = -1;
        floor.sector = sec;
        floor.speed = FLOORSPEED;
        floor.floordestheight = P_FindLowestFloorSurrounding(sec);
        break;

      case turboLower:
        floor.direction = -1;
        floor.sector = sec;
        floor.speed = FLOORSPEED * 4;
        floor.floordestheight = P_FindHighestFloorSurrounding(sec);
        if (floor.floordestheight !== sec.floorheight)
          floor.floordestheight += 8 * FRACUNIT;
        break;

      case raiseFloorCrush:
        floor.crush = true;
      // fall through
      case raiseFloor:
        floor.direction = 1;
        floor.sector = sec;
        floor.speed = FLOORSPEED;
        floor.floordestheight = P_FindLowestCeilingSurrounding(sec);
        if (floor.floordestheight > sec.ceilingheight)
          floor.floordestheight = sec.ceilingheight;
        floor.floordestheight -=
          floortype === raiseFloorCrush ? 8 * FRACUNIT : 0;
        break;

      case raiseFloorTurbo:
        floor.direction = 1;
        floor.sector = sec;
        floor.speed = FLOORSPEED * 4;
        floor.floordestheight = P_FindNextHighestFloor(sec, sec.floorheight);
        break;

      case raiseFloorToNearest:
        floor.direction = 1;
        floor.sector = sec;
        floor.speed = FLOORSPEED;
        floor.floordestheight = P_FindNextHighestFloor(sec, sec.floorheight);
        break;

      case raiseFloor24:
        floor.direction = 1;
        floor.sector = sec;
        floor.speed = FLOORSPEED;
        floor.floordestheight = floor.sector.floorheight + 24 * FRACUNIT;
        break;

      case raiseFloor512:
        floor.direction = 1;
        floor.sector = sec;
        floor.speed = FLOORSPEED;
        floor.floordestheight = floor.sector.floorheight + 512 * FRACUNIT;
        break;

      case raiseFloor24AndChange:
        floor.direction = 1;
        floor.sector = sec;
        floor.speed = FLOORSPEED;
        floor.floordestheight = floor.sector.floorheight + 24 * FRACUNIT;
        sec.floorpic = line.frontsector.floorpic;
        sec.special = line.frontsector.special;
        break;

      case raiseToTexture: {
        let minsize = MAXINT;
        for (i = 0; i < sec.linecount; i++) {
          if (twoSided(secnum, i)) {
            let side = getSide(secnum, i, 0);
            if (side.bottomtexture >= 0)
              if (textureheight[side.bottomtexture] < minsize)
                minsize = textureheight[side.bottomtexture];
            side = getSide(secnum, i, 1);
            if (side.bottomtexture >= 0)
              if (textureheight[side.bottomtexture] < minsize)
                minsize = textureheight[side.bottomtexture];
          }
        }
        floor.floordestheight = floor.sector.floorheight + minsize;
        break;
      }

      case lowerAndChange:
        floor.direction = -1;
        floor.sector = sec;
        floor.speed = FLOORSPEED;
        floor.floordestheight = P_FindLowestFloorSurrounding(sec);
        floor.texture = sec.floorpic;

        for (i = 0; i < sec.linecount; i++) {
          if (twoSided(secnum, i)) {
            if (getSide(secnum, i, 0).sector === sec) {
              sec = getSector(secnum, i, 1);

              if (sec.floorheight === floor.floordestheight) {
                floor.texture = sec.floorpic;
                floor.newspecial = sec.special;
                break;
              }
            } else {
              sec = getSector(secnum, i, 0);

              if (sec.floorheight === floor.floordestheight) {
                floor.texture = sec.floorpic;
                floor.newspecial = sec.special;
                break;
              }
            }
          }
        }
      // fall through to default: break
      default:
        break;
    }
  }
  return rtn;
}

// port of p_floor.c EV_BuildStairs
// int EV_BuildStairs (line_t* line, stair_e type)
// BUILD A STAIRCASE!
export function EV_BuildStairs(line, type) {
  let secnum = -1;
  let rtn = 0;
  let i;
  let newsecnum;
  let texture;
  let ok;

  let sec;
  let tsec;
  let floor;

  let stairsize;
  let speed;

  secnum = -1;
  rtn = 0;
  while ((secnum = P_FindSectorFromLineTag(line, secnum)) >= 0) {
    sec = sectors[secnum];

    // ALREADY MOVING?  IF SO, KEEP GOING...
    if (sec.specialdata) continue;

    // new floor thinker
    rtn = 1;
    floor = {
      prev: null,
      next: null,
      function: T_MoveFloor,
      type: 0,
      crush: false,
      sector: null,
      direction: 0,
      newspecial: 0,
      texture: 0,
      floordestheight: 0,
      speed: 0,
    };
    P_AddThinker(floor);
    sec.specialdata = floor;
    floor.direction = 1;
    floor.sector = sec;
    switch (type) {
      case build8:
        speed = FLOORSPEED / 4;
        stairsize = 8 * FRACUNIT;
        break;
      case turbo16:
        speed = FLOORSPEED * 4;
        stairsize = 16 * FRACUNIT;
        break;
    }
    floor.speed = speed;
    let height = sec.floorheight + stairsize;
    floor.floordestheight = height;

    texture = sec.floorpic;

    // Find next sector to raise
    // 1. Find 2-sided line with same sector side[0]
    // 2. Other side is the next sector to raise
    do {
      ok = 0;
      for (i = 0; i < sec.linecount; i++) {
        const l = sec.lines[i];
        if (!(l.flags & ML_TWOSIDED)) continue;

        tsec = l.frontsector;
        newsecnum = sectors.indexOf(tsec);

        if (secnum !== newsecnum) continue;

        tsec = l.backsector;
        newsecnum = sectors.indexOf(tsec);

        if (tsec.floorpic !== texture) continue;

        height += stairsize;

        if (tsec.specialdata) continue;

        sec = tsec;
        secnum = newsecnum;
        floor = {
          prev: null,
          next: null,
          function: T_MoveFloor,
          type: 0,
          crush: false,
          sector: null,
          direction: 0,
          newspecial: 0,
          texture: 0,
          floordestheight: 0,
          speed: 0,
        };

        P_AddThinker(floor);

        sec.specialdata = floor;
        floor.direction = 1;
        floor.sector = sec;
        floor.speed = speed;
        floor.floordestheight = height;
        ok = 1;
        break;
      }
    } while (ok);
  }
  return rtn;
}