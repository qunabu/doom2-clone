// port of p_map.c (movement / collision handling).
// M10d scope (brief/13-M10-SMALL.md task M10d):
//   PIT_StompThing        (p_map.c 81-113)
//   P_TeleportMove        (p_map.c 116-188)  — inside the listed 81-188 range;
//                                              PIT_StompThing is only used by it
//   PIT_CheckLine         (p_map.c 189-251)
//   PIT_CheckThing        (p_map.c 252-373)
//   P_CheckPosition       (p_map.c 375-449)
//   P_TryMove             (p_map.c 451-528)
//   P_ThingHeightClip     (p_map.c 530-561)
//   P_HitSlideLine        (p_map.c 584-635)
//   PTR_SlideTraverse     (p_map.c 636-694)
//   P_SlideMove           (p_map.c 695-815)
// P_LineAttack was ported in M13l; P_TouchSpecialThing is forwarded to
// p_inter.js via S since M13q. P_CrossSpecialLine is imported from p_spec.js
// since M11l (real port of p_spec.c); P_DamageMobj is forwarded from
// p_inter.js via S since M13k.
//
// Globals (03-PORTING-RULES §6):
//   tmfloorz / tmceilingz / floatok / ceilingline are `extern` in p_local.h and
//   read by p_mobj.c (P_XYMovement, M10e) / p_enemy.c, but written only by
//   p_map.c -> module-level `export let` (live binding for readers).
//   tmthing / tmflags / tmx / tmy / tmbbox / tmdropoffz / spechit / numspechit
//   and the slide-move globals are file-local in p_map.c -> private module lets.
//   `validcount` and `gamemap` live in the shared object S (doomstat.js).

import { FRACBITS, FRACUNIT, FixedMul, FixedDiv } from './m_fixed.js';
import {
  BOXTOP,
  BOXBOTTOM,
  BOXLEFT,
  BOXRIGHT,
  ST_HORIZONTAL,
  ST_VERTICAL,
  ML_BLOCKING,
  ML_BLOCKMONSTERS,
  ML_TWOSIDED,
  MAXRADIUS,
  MAPBLOCKSHIFT,
  bmaporgx,
  bmaporgy,
  lines,
} from './p_setup.js';
import {
  P_AproxDistance,
  P_BoxOnLineSide,
  P_LineOpening,
  opentop,
  openbottom,
  openrange,
  lowfloor,
  P_UnsetThingPosition,
  P_SetThingPosition,
  P_BlockLinesIterator,
  P_BlockThingsIterator,
  P_PathTraverse,
  PT_ADDLINES,
  PT_ADDTHINGS,
  P_PointOnLineSide,
  // M13l: PTR_ShootTraverse positions hit points from the live trace.
  trace,
} from './p_maputl.js';
// M11l: the real P_CrossSpecialLine lives in p_spec.js (port of p_spec.c).
// Circular import p_map -> p_spec -> p_floor -> p_map is fine: everything is
// a hoisted function declaration and nothing is called at module load time.
import { P_CrossSpecialLine, P_ShootSpecialLine } from './p_spec.js';
// M11n: P_UseLines -> PTR_UseTraverse -> P_UseSpecialLine (p_switch.js).
// Circular import p_map -> p_switch -> p_doors -> p_map is fine: everything
// is a hoisted function declaration and nothing is called at module load time.
import { P_UseSpecialLine } from './p_switch.js';
// M14a: the real P_CheckSight lives in p_sight.js (port of p_sight.c).
// Direct import, no S indirection. The cycle p_map -> p_sight -> p_setup ->
// p_spec -> p_floor -> p_map is safe: every module in it only declares
// functions/consts at top level and nothing is called at module load time
// (same argument as the p_map <-> p_spec <-> p_floor cycle above).
import { P_CheckSight } from './p_sight.js';
// M13k: the real P_DamageMobj lives in p_inter.js (port of p_inter.c). A
// static import here would close the cycle p_map -> p_inter -> p_pspr ->
// p_mobj -> p_map; p_pspr.js's top-level ACTIONS.* assignments then TDZ-error
// because p_mobj.js is still mid-import-phase. Instead p_inter.js registers
// the real function on the shared S object (doomstat.js) at load and the
// P_DamageMobj export below forwards to it. doomstat.js is a leaf module, so
// this adds no import edge.
import {
  MF_SOLID,
  MF_SPECIAL,
  MF_SHOOTABLE,
  MF_SKULLFLY,
  MF_MISSILE,
  MF_PICKUP,
  MF_NOCLIP,
  MF_TELEPORT,
  MF_DROPOFF,
  MF_FLOAT,
  MF_DROPPED,
  MF_NOBLOOD,
  P_SetMobjState,
  P_SpawnMobj,
  P_RemoveMobj,
  // M13l: PTR_ShootTraverse spawns bullet puffs / blood spots on hit.
  P_SpawnPuff,
  P_SpawnBlood,
} from './p_mobj.js';
import { R_PointInSubsector, R_PointToAngle2 } from './r_main.js';
import { ANG180, ANGLETOFINESHIFT } from './tables.js';
import { finesine, finecosine } from './gen/tables.js';
import { P_Random } from './m_random.js';
import { MT_KNIGHT, MT_BRUISER, MT_PLAYER, MT_BLOOD, MT_CYBORG, MT_SPIDER, S_GIBS } from './gen/info.js';
import { S } from './doomstat.js';
// M13l: PTR_ShootTraverse skips shots at the sky (ceilingpic == skyflatnum).
// r_sky.js only imports m_fixed.js / r_data.js, so this adds no import cycle.
import { skyflatnum } from './r_sky.js';
// M15: "no way" sound when a use line is blocked (s_sound.js port of
// s_sound.c). Cycle p_map -> s_sound -> g_game -> p_mobj -> p_map is safe:
// none of those modules reads another's binding at module top level (s_sound's
// module-load S_Init touches only doomstat S + i_sound).
import { S_StartSound } from './s_sound.js';
import { sfx_noway } from './gen/sounds.js';

// --- p_map.c file-local globals (50-77) ---
const tmbbox = [0, 0, 0, 0];
let tmthing = null;
let tmflags = 0;
let tmx = 0;
let tmy = 0;

// extern in p_local.h, written only by p_map.c -> export let (§6).
export let floatok = false;
export let tmfloorz = 0;
export let tmceilingz = 0;
let tmdropoffz = 0; // file-local in p_map.c (not extern in p_local.h)

// keep track of the line that lowers the ceiling, so missiles don't explode
// against sky hack walls. extern in p_local.h, read by p_mobj.c -> export let.
export let ceilingline = null;

// keep track of special lines as they are hit, but don't process them until the
// move is proven valid (p_map.c 74).
const MAXSPECIALCROSS = 8;
// M14e: exported so p_enemy.js P_Move can read the special lines hit by the
// last P_TryMove. ES module live bindings make `import { numspechit }` reads
// current; P_Move iterates spechit with a local counter and never writes the
// global back (imports are read-only). numspechit is reset by P_CheckPosition
// before every move, so the stale value is never observed.
export const spechit = new Array(MAXSPECIALCROSS).fill(null);
export let numspechit = 0;

// --- slide move globals (p_map.c 566-577), file-local ---
let bestslidefrac = 0;
let secondslidefrac = 0;
let bestslideline = null;
let secondslideline = null;
let slidemo = null;
let tmxmove = 0;
let tmymove = 0;

//
// TELEPORT MOVE
//

// port of p_map.c PIT_StompThing (81-113).
export function PIT_StompThing(thing) {
  let blockdist;

  if (!(thing.flags & MF_SHOOTABLE)) return true;

  blockdist = thing.radius + tmthing.radius;

  if (Math.abs(thing.x - tmx) >= blockdist || Math.abs(thing.y - tmy) >= blockdist) {
    // didn't hit it
    return true;
  }

  // don't clip against self
  if (thing === tmthing) return true;

  // monsters don't stomp things except on boss level
  if (!tmthing.player && S.gamemap !== 30) return false;

  P_DamageMobj(thing, tmthing, tmthing, 10000);

  return true;
}

// port of p_map.c P_TeleportMove (116-188).
export function P_TeleportMove(thing, x, y) {
  let xl;
  let xh;
  let yl;
  let yh;
  let bx;
  let by;
  let newsubsec;

  // kill anything occupying the position
  tmthing = thing;
  tmflags = thing.flags;

  tmx = x;
  tmy = y;

  tmbbox[BOXTOP] = y + tmthing.radius;
  tmbbox[BOXBOTTOM] = y - tmthing.radius;
  tmbbox[BOXRIGHT] = x + tmthing.radius;
  tmbbox[BOXLEFT] = x - tmthing.radius;

  newsubsec = R_PointInSubsector(x, y);
  ceilingline = null;

  // The base floor/ceiling is from the subsector that contains the point.
  // Any contacted lines the step closer together will adjust them.
  tmfloorz = tmdropoffz = newsubsec.sector.floorheight;
  tmceilingz = newsubsec.sector.ceilingheight;

  S.validcount++;
  numspechit = 0;

  // stomp on any things contacted
  xl = (tmbbox[BOXLEFT] - bmaporgx - MAXRADIUS) >> MAPBLOCKSHIFT;
  xh = (tmbbox[BOXRIGHT] - bmaporgx + MAXRADIUS) >> MAPBLOCKSHIFT;
  yl = (tmbbox[BOXBOTTOM] - bmaporgy - MAXRADIUS) >> MAPBLOCKSHIFT;
  yh = (tmbbox[BOXTOP] - bmaporgy + MAXRADIUS) >> MAPBLOCKSHIFT;

  for (bx = xl; bx <= xh; bx++) {
    for (by = yl; by <= yh; by++) {
      if (!P_BlockThingsIterator(bx, by, PIT_StompThing)) return false;
    }
  }

  // the move is ok, so link the thing into its new position
  P_UnsetThingPosition(thing);

  thing.floorz = tmfloorz;
  thing.ceilingz = tmceilingz;
  thing.x = x;
  thing.y = y;

  P_SetThingPosition(thing);

  return true;
}

//
// MOVEMENT ITERATOR FUNCTIONS
//

// port of p_map.c PIT_CheckLine (189-251).
// Adjusts tmfloorz and tmceilingz as lines are contacted.
export function PIT_CheckLine(ld) {
  if (
    tmbbox[BOXRIGHT] <= ld.bbox[BOXLEFT] ||
    tmbbox[BOXLEFT] >= ld.bbox[BOXRIGHT] ||
    tmbbox[BOXTOP] <= ld.bbox[BOXBOTTOM] ||
    tmbbox[BOXBOTTOM] >= ld.bbox[BOXTOP]
  ) {
    return true;
  }

  if (P_BoxOnLineSide(tmbbox, ld) !== -1) return true;

  // A line has been hit. The moving thing's destination position will cross the
  // given line. If this should not be allowed, return false. If the line is
  // special, keep track of it to process later if the move is proven ok.

  if (!ld.backsector) return false; // one sided line

  if (!(tmthing.flags & MF_MISSILE)) {
    if (ld.flags & ML_BLOCKING) return false; // explicitly blocking everything

    if (!tmthing.player && ld.flags & ML_BLOCKMONSTERS) return false; // block monsters only
  }

  // set openrange, opentop, openbottom
  P_LineOpening(ld);

  // adjust floor / ceiling heights
  if (opentop < tmceilingz) {
    tmceilingz = opentop;
    ceilingline = ld;
  }

  if (openbottom > tmfloorz) tmfloorz = openbottom;

  if (lowfloor < tmdropoffz) tmdropoffz = lowfloor;

  // if contacted a special line, add it to the list
  if (ld.special) {
    spechit[numspechit] = ld;
    numspechit++;
  }

  return true;
}

// port of p_map.c PIT_CheckThing (252-373).
export function PIT_CheckThing(thing) {
  let blockdist;
  let solid;
  let damage;

  if (!(thing.flags & (MF_SOLID | MF_SPECIAL | MF_SHOOTABLE))) return true;

  blockdist = thing.radius + tmthing.radius;

  if (Math.abs(thing.x - tmx) >= blockdist || Math.abs(thing.y - tmy) >= blockdist) {
    // didn't hit it
    return true;
  }

  // don't clip against self
  if (thing === tmthing) return true;

  // check for skulls slamming into things
  if (tmthing.flags & MF_SKULLFLY) {
    damage = ((P_Random() % 8) + 1) * tmthing.info.damage;

    P_DamageMobj(thing, tmthing, tmthing, damage);

    tmthing.flags &= ~MF_SKULLFLY;
    tmthing.momx = tmthing.momy = tmthing.momz = 0;

    P_SetMobjState(tmthing, tmthing.info.spawnstate);

    return false; // stop moving
  }

  // missiles can hit other things
  if (tmthing.flags & MF_MISSILE) {
    // see if it went over / under
    if (tmthing.z > thing.z + thing.height) return true; // overhead
    if (tmthing.z + tmthing.height < thing.z) return true; // underneath

    if (
      tmthing.target &&
      (tmthing.target.type === thing.type ||
        (tmthing.target.type === MT_KNIGHT && thing.type === MT_BRUISER) ||
        (tmthing.target.type === MT_BRUISER && thing.type === MT_KNIGHT))
    ) {
      // Don't hit same species as originator.
      if (thing === tmthing.target) return true;

      if (thing.type !== MT_PLAYER) {
        // Explode, but do no damage. Let players missile other players.
        return false;
      }
    }

    if (!(thing.flags & MF_SHOOTABLE)) {
      // didn't do any damage
      return !(thing.flags & MF_SOLID);
    }

    // damage / explode
    damage = ((P_Random() % 8) + 1) * tmthing.info.damage;
    P_DamageMobj(thing, tmthing, tmthing.target, damage);

    // don't traverse any more
    return false;
  }

  // check for special pickup
  if (thing.flags & MF_SPECIAL) {
    solid = thing.flags & MF_SOLID;
    if (tmflags & MF_PICKUP) {
      // can remove thing
      P_TouchSpecialThing(thing, tmthing);
    }
    return !solid;
  }

  return !(thing.flags & MF_SOLID);
}

//
// MOVEMENT CLIPPING
//

// port of p_map.c P_CheckPosition (375-449).
// This is purely informative, nothing is modified (except things picked up).
export function P_CheckPosition(thing, x, y) {
  let xl;
  let xh;
  let yl;
  let yh;
  let bx;
  let by;
  let newsubsec;

  tmthing = thing;
  tmflags = thing.flags;

  tmx = x;
  tmy = y;

  tmbbox[BOXTOP] = y + tmthing.radius;
  tmbbox[BOXBOTTOM] = y - tmthing.radius;
  tmbbox[BOXRIGHT] = x + tmthing.radius;
  tmbbox[BOXLEFT] = x - tmthing.radius;

  newsubsec = R_PointInSubsector(x, y);
  ceilingline = null;

  // The base floor / ceiling is from the subsector that contains the point.
  // Any contacted lines the step closer together will adjust them.
  tmfloorz = tmdropoffz = newsubsec.sector.floorheight;
  tmceilingz = newsubsec.sector.ceilingheight;

  S.validcount++;
  numspechit = 0;

  if (tmflags & MF_NOCLIP) return true;

  // Check things first, possibly picking things up. The bounding box is
  // extended by MAXRADIUS because mobj_ts are grouped into mapblocks based on
  // their origin point, and can overlap into adjacent blocks by up to MAXRADIUS.
  xl = (tmbbox[BOXLEFT] - bmaporgx - MAXRADIUS) >> MAPBLOCKSHIFT;
  xh = (tmbbox[BOXRIGHT] - bmaporgx + MAXRADIUS) >> MAPBLOCKSHIFT;
  yl = (tmbbox[BOXBOTTOM] - bmaporgy - MAXRADIUS) >> MAPBLOCKSHIFT;
  yh = (tmbbox[BOXTOP] - bmaporgy + MAXRADIUS) >> MAPBLOCKSHIFT;

  for (bx = xl; bx <= xh; bx++) {
    for (by = yl; by <= yh; by++) {
      if (!P_BlockThingsIterator(bx, by, PIT_CheckThing)) return false;
    }
  }

  // check lines
  xl = (tmbbox[BOXLEFT] - bmaporgx) >> MAPBLOCKSHIFT;
  xh = (tmbbox[BOXRIGHT] - bmaporgx) >> MAPBLOCKSHIFT;
  yl = (tmbbox[BOXBOTTOM] - bmaporgy) >> MAPBLOCKSHIFT;
  yh = (tmbbox[BOXTOP] - bmaporgy) >> MAPBLOCKSHIFT;

  for (bx = xl; bx <= xh; bx++) {
    for (by = yl; by <= yh; by++) {
      if (!P_BlockLinesIterator(bx, by, PIT_CheckLine)) return false;
    }
  }

  return true;
}

// port of p_map.c P_TryMove (451-528).
// Attempt to move to a new position, crossing special lines unless MF_TELEPORT
// is set.
export function P_TryMove(thing, x, y) {
  let oldx;
  let oldy;
  let side;
  let oldside;
  let ld;

  floatok = false;
  if (!P_CheckPosition(thing, x, y)) return false; // solid wall or thing

  if (!(thing.flags & MF_NOCLIP)) {
    if (tmceilingz - tmfloorz < thing.height) return false; // doesn't fit

    floatok = true;

    if (!(thing.flags & MF_TELEPORT) && tmceilingz - thing.z < thing.height) {
      return false; // mobj must lower itself to fit
    }

    if (!(thing.flags & MF_TELEPORT) && tmfloorz - thing.z > 24 * FRACUNIT) {
      return false; // too big a step up
    }

    if (!(thing.flags & (MF_DROPOFF | MF_FLOAT)) && tmfloorz - tmdropoffz > 24 * FRACUNIT) {
      return false; // don't stand over a dropoff
    }
  }

  // the move is ok, so link the thing into its new position
  P_UnsetThingPosition(thing);

  oldx = thing.x;
  oldy = thing.y;
  thing.floorz = tmfloorz;
  thing.ceilingz = tmceilingz;
  thing.x = x;
  thing.y = y;

  P_SetThingPosition(thing);

  // if any special lines were hit, do the effect
  if (!(thing.flags & (MF_TELEPORT | MF_NOCLIP))) {
    while (numspechit-- > 0) {
      // see if the line was crossed
      ld = spechit[numspechit];
      side = P_PointOnLineSide(thing.x, thing.y, ld);
      oldside = P_PointOnLineSide(oldx, oldy, ld);
      if (side !== oldside) {
        if (ld.special) {
          // C: P_CrossSpecialLine (ld-lines, oldside, thing); lines have no
          // index field, so recover the line number with indexOf (§5).
          P_CrossSpecialLine(lines.indexOf(ld), oldside, thing);
        }
      }
    }
  }

  return true;
}

// port of p_map.c P_ThingHeightClip (530-561).
// Takes a valid thing and adjusts thing->floorz / thing->ceilingz, and possibly
// thing->z. Returns false if the thing doesn't fit.
export function P_ThingHeightClip(thing) {
  let onfloor;

  onfloor = thing.z === thing.floorz;

  P_CheckPosition(thing, thing.x, thing.y);
  // what about stranding a monster partially off an edge?

  thing.floorz = tmfloorz;
  thing.ceilingz = tmceilingz;

  if (onfloor) {
    // walking monsters rise and fall with the floor
    thing.z = thing.floorz;
  } else {
    // don't adjust a floating monster unless forced to
    if (thing.z + thing.height > thing.ceilingz) {
      thing.z = thing.ceilingz - thing.height;
    }
  }

  if (thing.ceilingz - thing.floorz < thing.height) return false;

  return true;
}

//
// SLIDE MOVE
// Allows the player to slide along any angled walls.
//

// port of p_map.c P_HitSlideLine (584-635).
// Adjusts the xmove / ymove so that the next move will slide along the wall.
export function P_HitSlideLine(ld) {
  let side;
  let lineangle;
  let moveangle;
  let deltaangle;
  let movelen;
  let newlen;

  if (ld.slopetype === ST_HORIZONTAL) {
    tmymove = 0;
    return;
  }

  if (ld.slopetype === ST_VERTICAL) {
    tmxmove = 0;
    return;
  }

  side = P_PointOnLineSide(slidemo.x, slidemo.y, ld);

  lineangle = R_PointToAngle2(0, 0, ld.dx, ld.dy);

  if (side === 1) lineangle = (lineangle + ANG180) >>> 0;

  moveangle = R_PointToAngle2(0, 0, tmxmove, tmymove);
  // angle_t subtraction wraps modulo 2^32 (§2: >>>0 for uint32).
  deltaangle = (moveangle - lineangle) >>> 0;

  if (deltaangle > ANG180) deltaangle = (deltaangle + ANG180) >>> 0;
  // I_Error ("SlideLine: ang>ANG180");

  // angle_t is unsigned: use >>> (logical) shift, not >> (§2).
  lineangle = lineangle >>> ANGLETOFINESHIFT;
  deltaangle = deltaangle >>> ANGLETOFINESHIFT;

  movelen = P_AproxDistance(tmxmove, tmymove);
  newlen = FixedMul(movelen, finecosine[deltaangle]);

  tmxmove = FixedMul(newlen, finecosine[lineangle]);
  tmymove = FixedMul(newlen, finesine[lineangle]);
}

// port of p_map.c PTR_SlideTraverse (636-694).
// The C `goto isblocking` is modelled with an `isblocking` flag.
export function PTR_SlideTraverse(inp) {
  let li;
  let isblocking = false;

  // NOTE: the intercept records built by p_maputl.js carry the line flag under
  // the property name `isalines`, matching C's intercept_t.isaline (p_local.h:147).
  if (!inp.isalines) {
    throw new Error('PTR_SlideTraverse: not a line?');
  }

  li = inp.d.line;

  if (!(li.flags & ML_TWOSIDED)) {
    if (P_PointOnLineSide(slidemo.x, slidemo.y, li)) {
      // don't hit the back side
      return true;
    }
    isblocking = true;
  } else {
    // set openrange, opentop, openbottom
    P_LineOpening(li);

    if (openrange < slidemo.height) {
      isblocking = true; // doesn't fit
    } else if (opentop - slidemo.z < slidemo.height) {
      isblocking = true; // mobj is too high
    } else if (openbottom - slidemo.z > 24 * FRACUNIT) {
      isblocking = true; // too big a step up
    } else {
      // this line doesn't block movement
      return true;
    }
  }

  // isblocking: the line does block movement, see if it is closer than best so far
  if (inp.frac < bestslidefrac) {
    secondslidefrac = bestslidefrac;
    secondslideline = bestslideline;
    bestslidefrac = inp.frac;
    bestslideline = li;
  }

  return false; // stop
}

// port of p_map.c P_SlideMove (695-815).
// The momx / momy move is bad, so try to slide along a wall. Find the first
// line hit, move flush to it, and slide along it. This is a kludgy mess.
export function P_SlideMove(mo) {
  let leadx;
  let leady;
  let trailx;
  let traily;
  let newx;
  let newy;
  let hitcount;

  slidemo = mo;
  hitcount = 0;

  // C uses `retry:` / `stairstep:` labels + goto; modelled with a loop and a
  // stairstep() helper closure so control flow stays faithful.
  const stairstep = () => {
    if (!P_TryMove(mo, mo.x, mo.y + mo.momy)) P_TryMove(mo, mo.x + mo.momx, mo.y);
  };

  for (;;) {
    // retry:
    hitcount++;
    if (hitcount === 3) {
      stairstep(); // don't loop forever
      return;
    }

    // trace along the three leading corners
    if (mo.momx > 0) {
      leadx = mo.x + mo.radius;
      trailx = mo.x - mo.radius;
    } else {
      leadx = mo.x - mo.radius;
      trailx = mo.x + mo.radius;
    }

    if (mo.momy > 0) {
      leady = mo.y + mo.radius;
      traily = mo.y - mo.radius;
    } else {
      leady = mo.y - mo.radius;
      traily = mo.y + mo.radius;
    }

    bestslidefrac = FRACUNIT + 1;

    P_PathTraverse(leadx, leady, leadx + mo.momx, leady + mo.momy, PT_ADDLINES, PTR_SlideTraverse);
    P_PathTraverse(trailx, leady, trailx + mo.momx, leady + mo.momy, PT_ADDLINES, PTR_SlideTraverse);
    P_PathTraverse(leadx, traily, leadx + mo.momx, traily + mo.momy, PT_ADDLINES, PTR_SlideTraverse);

    // move up to the wall
    if (bestslidefrac === FRACUNIT + 1) {
      // the move must have hit the middle, so stairstep
      stairstep();
      return;
    }

    // fudge a bit to make sure it doesn't hit
    bestslidefrac -= 0x800;
    if (bestslidefrac > 0) {
      newx = FixedMul(mo.momx, bestslidefrac);
      newy = FixedMul(mo.momy, bestslidefrac);

      if (!P_TryMove(mo, mo.x + newx, mo.y + newy)) {
        // goto stairstep
        stairstep();
        return;
      }
    }

    // Now continue along the wall. First calculate remainder.
    bestslidefrac = FRACUNIT - (bestslidefrac + 0x800);

    if (bestslidefrac > FRACUNIT) bestslidefrac = FRACUNIT;

    if (bestslidefrac <= 0) return;

    tmxmove = FixedMul(mo.momx, bestslidefrac);
    tmymove = FixedMul(mo.momy, bestslidefrac);

    P_HitSlideLine(bestslideline); // clip the moves

    mo.momx = tmxmove;
    mo.momy = tmymove;

    if (!P_TryMove(mo, mo.x + tmxmove, mo.y + tmymove)) {
      continue; // goto retry
    }
    return;
  }
}

//
// DEFERRED STUBS
//

// M13k: P_DamageMobj is no longer a stub here. The real port (p_inter.c
// 760-917) lives in p_inter.js and registers itself on the shared S object
// (S.P_DamageMobj) at module load. This delegating hoisted function keeps
// the p_map.js export name (and the p_map <-> p_mobj hoisting contract)
// intact while forwarding to the real implementation. A static import of
// p_inter.js here would close the cycle p_map -> p_inter -> p_pspr -> p_mobj
// -> p_map and TDZ-error on p_pspr.js's top-level ACTIONS.* assignments, so
// the S-object indirection is used instead. void P_DamageMobj (mobj_t*
// target, mobj_t* inflictor, mobj_t* source, int damage)
export function P_DamageMobj(target, inflictor, source, damage) {
  // If p_inter.js hasn't been loaded (no module in this context imports it),
  // fall back to the previous no-op stub behavior instead of throwing.
  if (!S.P_DamageMobj) return;
  return S.P_DamageMobj(target, inflictor, source, damage);
}

// port of p_map.c P_LineAttack (1063-1086).
// void P_LineAttack (mobj_t* t1, angle_t angle, fixed_t distance,
//                    fixed_t slope, int damage)
// Hitscan attack: raycasts from t1 along `angle` for `distance` with the
// given vertical `slope`; PTR_ShootTraverse (below) does the hit detection,
// spawns puffs/blood and calls P_DamageMobj on the thing hit.
export function P_LineAttack(t1, angle, distance, slope, damage) {
  let x2;
  let y2;

  // C: angle >>= ANGLETOFINESHIFT; — angle_t is unsigned: logical shift
  // (same pattern as P_AimLineAttack).
  angle = angle >>> ANGLETOFINESHIFT;
  shootthing = t1;
  la_damage = damage;
  x2 = t1.x + ((distance >> FRACBITS) * finecosine[angle]);
  y2 = t1.y + ((distance >> FRACBITS) * finesine[angle]);
  shootz = t1.z + (t1.height >> 1) + 8 * FRACUNIT;
  attackrange = distance;
  aimslope = slope;

  P_PathTraverse(t1.x, t1.y, x2, y2, PT_ADDLINES | PT_ADDTHINGS, PTR_ShootTraverse);
}

// M11l: P_CrossSpecialLine is no longer stubbed here; it is imported from
// p_spec.js (real port of p_spec.c) at the top of this file.

// M13q: P_TouchSpecialThing is no longer a stub here. The real port
// (p_inter.c 339-661) lives in p_inter.js and registers itself on the shared S
// object (S.P_TouchSpecialThing) at module load — same S-indirection as
// P_DamageMobj above, because a static import of p_inter.js would close the
// cycle p_map -> p_inter -> p_pspr -> p_mobj -> p_map and TDZ-error on
// p_pspr.js's top-level ACTIONS.* assignments. void P_TouchSpecialThing
// (mobj_t* special, mobj_t* toucher)
export function P_TouchSpecialThing(special, toucher) {
  // If p_inter.js hasn't been loaded (no module in this context imports it),
  // fall back to the previous no-op stub behavior instead of throwing.
  if (!S.P_TouchSpecialThing) return;
  return S.P_TouchSpecialThing(special, toucher);
}

// --- p_map.c RADIUS ATTACK (1140-1233) ---
// P_RadiusAttack: a bomb exploded at `spot`; damage everything within
// `damage` units that has line of sight to it. No M13 caller yet (A_BFGSpray
// in M13o and p_enemy.c in M14 use it); ported for completeness.

// p_map.c file-local globals (1142-1144): the bomb's position, the thing
// that caused it, and its damage. Only used inside this section -> module lets.
let bombspot = null;
let bombsource = null;
let bombdamage = 0;

// M14a: P_CheckSight (p_sight.c) is imported from p_sight.js at the top of
// this file and re-exported here so any importer of p_map.js still finds it.
// PIT_RadiusAttack below uses the local binding (the real implementation).
export { P_CheckSight };

// port of p_map.c PIT_RadiusAttack (1164-1198).
// boolean PIT_RadiusAttack (mobj_t* thing)
export function PIT_RadiusAttack(thing) {
  if (!(thing.flags & MF_SHOOTABLE)) return true;

  // Boss spider and cyborg take no damage from concussion.
  if (thing.type === MT_CYBORG || thing.type === MT_SPIDER) return true;

  let dx = Math.abs(thing.x - bombspot.x);
  let dy = Math.abs(thing.y - bombspot.y);

  // Chebyshev distance, minus the thing's radius, in map units.
  let dist = dx > dy ? dx : dy;
  dist = (dist - thing.radius) >> FRACBITS;

  if (dist < 0) dist = 0;

  if (dist >= bombdamage) return true; // out of range

  if (P_CheckSight(thing, bombspot)) {
    // must be in direct path
    P_DamageMobj(thing, bombspot, bombsource, bombdamage - dist);
  }

  return true;
}

// port of p_map.c P_RadiusAttack (1205-1233).
// void P_RadiusAttack (mobj_t* spot, mobj_t* source, int damage)
export function P_RadiusAttack(spot, source, damage) {
  // C: dist = (damage+MAXRADIUS)<<FRACBITS; — int32 arithmetic. On every C
  // platform MAXRADIUS<<FRACBITS (= 2^37) wraps to 0 mod 2^32, so the
  // expression evaluates to damage<<FRACBITS; JS << is 32-bit too, so the
  // `| 0` reproduces the C wraparound exactly (03-PORTING-RULES §2).
  let dist = ((damage + MAXRADIUS) << FRACBITS) | 0;
  let yh = ((spot.y + dist - bmaporgy) | 0) >> MAPBLOCKSHIFT;
  let yl = ((spot.y - dist - bmaporgy) | 0) >> MAPBLOCKSHIFT;
  let xh = ((spot.x + dist - bmaporgx) | 0) >> MAPBLOCKSHIFT;
  let xl = ((spot.x - dist - bmaporgx) | 0) >> MAPBLOCKSHIFT;
  bombspot = spot;
  bombsource = source;
  bombdamage = damage;

  for (let y = yl; y <= yh; y++) {
    for (let x = xl; x <= xh; x++) {
      P_BlockThingsIterator(x, y, PIT_RadiusAttack);
    }
  }
}

// --- p_map.c SECTOR HEIGHT CHANGING (1238-1339) ---
// After modifying a sectors floor or ceiling height, call P_ChangeSector to
// adjust the positions of all things that touch the sector.
// boolean crushchange; boolean nofit; (p_map.c file-local globals)
let crushchange = false;
let nofit = false;

// port of p_map.c PIT_ChangeSector
// boolean PIT_ChangeSector (mobj_t* thing)
export function PIT_ChangeSector(thing) {
  if (P_ThingHeightClip(thing)) {
    // keep checking
    return true;
  }

  // crunch bodies to giblets
  if (thing.health <= 0) {
    P_SetMobjState(thing, S_GIBS);

    thing.flags &= ~MF_SOLID;
    thing.height = 0;
    thing.radius = 0;

    // keep checking
    return true;
  }

  // crunch dropped items
  if (thing.flags & MF_DROPPED) {
    P_RemoveMobj(thing);

    // keep checking
    return true;
  }

  if (!(thing.flags & MF_SHOOTABLE)) {
    // assume it is bloody gibs or something
    return true;
  }

  nofit = true;

  if (crushchange && !(S.leveltime & 3)) {
    P_DamageMobj(thing, null, null, 10);

    // spray blood in a random direction
    const mo = P_SpawnMobj(thing.x, thing.y, (thing.z + ((thing.height / 2) | 0)) | 0, MT_BLOOD);

    mo.momx = (P_Random() - P_Random()) << 12;
    mo.momy = (P_Random() - P_Random()) << 12;
  }

  // keep checking (crush other things)
  return true;
}

// port of p_map.c P_ChangeSector
// boolean P_ChangeSector (sector_t* sector, boolean crunch)
export function P_ChangeSector(sector, crunch) {
  nofit = false;
  crushchange = crunch;

  // re-check heights for all things near the moving sector
  for (let x = sector.blockbox[BOXLEFT]; x <= sector.blockbox[BOXRIGHT]; x++)
    for (let y = sector.blockbox[BOXBOTTOM]; y <= sector.blockbox[BOXTOP]; y++)
      P_BlockThingsIterator(x, y, PIT_ChangeSector);

  return nofit;
}

// --- p_map.c 1091-1147: USE LINES (M11n) ---

// port of p_map.c:1093: mobj_t* usething;
// (extern in p_local.h, but read/written only by p_map.c -> export let per
// 03-PORTING-RULES §6, same as floatok above)
export let usething = null;

// port of p_map.c PTR_UseTraverse (1095-1122).
export function PTR_UseTraverse(inp) {
  let side;

  if (!inp.d.line.special) {
    P_LineOpening(inp.d.line);
    if (openrange <= 0) {
      S_StartSound(usething, sfx_noway);
      // can't use through a wall
      return false;
    }
    // not a special line, but keep checking
    return true;
  }

  side = 0;
  // C: if (P_PointOnLineSide (usething->x, usething->y, in->d.line) == 1)
  // P_PointOnLineSide returns strict 0/1 ints (M5 note).
  if (P_PointOnLineSide(usething.x, usething.y, inp.d.line) === 1) side = 1;

  // C: // return false;  // don't use back side

  P_UseSpecialLine(usething, inp.d.line, side);

  // can't use for more than one special line in a row
  return false;
}

// port of p_local.h:56: #define USERANGE (64*FRACUNIT)
const USERANGE = 64 * FRACUNIT;

// port of p_map.c P_UseLines (1128-1147).
// Looks for special lines in front of the player to activate.
export function P_UseLines(player) {
  let angle;
  let x1;
  let y1;
  let x2;
  let y2;

  usething = player.mo;

  // C: angle = player->mo->angle >> ANGLETOFINESHIFT;
  // angle_t is unsigned: logical shift (same pattern as p_user.js P_MovePlayer).
  angle = player.mo.angle >>> ANGLETOFINESHIFT;

  x1 = player.mo.x;
  y1 = player.mo.y;
  x2 = x1 + (USERANGE >> FRACBITS) * finecosine[angle];
  y2 = y1 + (USERANGE >> FRACBITS) * finesine[angle];

  P_PathTraverse(x1, y1, x2, y2, PT_ADDLINES, PTR_UseTraverse);
}

// --- p_map.c ATTACK AIM (M13f): PTR_AimTraverse + P_AimLineAttack ---

// p_map.c file-local globals used by PTR_AimTraverse / P_AimLineAttack here
// and by PTR_ShootTraverse / P_LineAttack (M13l). They are NOT extern in
// p_local.h (only linetarget is, p_local.h:219) -> private module lets (§6).
// linetarget itself lives in S as S.linetarget because p_pspr.c P_BulletSlope
// (M13n) reads it across files.
let shootthing = null;
let shootz = 0;
let topslope = 0;
let bottomslope = 0;
// p_map.c:801 `int la_damage;` — file-local, set by P_LineAttack (M13l),
// read by PTR_ShootTraverse. Not extern in p_local.h -> private module let.
let la_damage = 0;
// attackrange IS extern in C: p_mobj.c declares `extern fixed_t attackrange;`
// (p_mobj.c:808) and P_SpawnPuff (M13g) reads it -> exported here so
// p_mobj.js sees the live binding (ES module live bindings track the reassign).
export let attackrange = 0;
let aimslope = 0;

// p_local.h: #define MELEERANGE (64*FRACUNIT). Exported for p_mobj.js
// P_SpawnPuff (M13g), which compares attackrange against it.
export const MELEERANGE = 64 * FRACUNIT;

// port of p_map.c PTR_AimTraverse (816-905).
// Sets S.linetarget and aimslope when a target is aimed at.
export function PTR_AimTraverse(inp) {
  let li;
  let th;
  let slope;
  let thingtopslope;
  let thingbottomslope;
  let dist;

  if (inp.isalines) {
    li = inp.d.line;

    if (!(li.flags & ML_TWOSIDED)) return false; // stop

    // Crosses a two sided line.
    // A two sided line will restrict the possible target ranges.
    P_LineOpening(li);

    if (openbottom >= opentop) return false; // stop

    dist = FixedMul(attackrange, inp.frac);

    if (li.frontsector.floorheight !== li.backsector.floorheight) {
      slope = FixedDiv(openbottom - shootz, dist);
      if (slope > bottomslope) bottomslope = slope;
    }

    if (li.frontsector.ceilingheight !== li.backsector.ceilingheight) {
      slope = FixedDiv(opentop - shootz, dist);
      if (slope < topslope) topslope = slope;
    }

    if (topslope <= bottomslope) return false; // stop

    return true; // shot continues
  }

  // shoot a thing
  th = inp.d.thing;
  if (th === shootthing) return true; // can't shoot self

  if (!(th.flags & MF_SHOOTABLE)) return true; // corpse or something

  // check angles to see if the thing can be aimed at
  dist = FixedMul(attackrange, inp.frac);
  thingtopslope = FixedDiv(th.z + th.height - shootz, dist);

  if (thingtopslope < bottomslope) return true; // shot over the thing

  thingbottomslope = FixedDiv(th.z - shootz, dist);

  if (thingbottomslope > topslope) return true; // shot under the thing

  // this thing can be hit!
  if (thingtopslope > topslope) thingtopslope = topslope;

  if (thingbottomslope < bottomslope) thingbottomslope = bottomslope;

  // C: aimslope = (thingtopslope+thingbottomslope)/2; — int division.
  aimslope = ((thingtopslope + thingbottomslope) / 2) | 0;
  S.linetarget = th;

  return false; // don't go any farther
}

// port of p_map.c P_AimLineAttack (1023-1054).
// Sets S.linetarget to the thing being aimed at (or null) and returns the
// slope to shoot at, or 0 if nothing is in the line of fire.
export function P_AimLineAttack(t1, angle, distance) {
  let x2;
  let y2;

  // C: angle >>= ANGLETOFINESHIFT; — angle_t is unsigned: logical shift
  // (same pattern as P_UseLines above).
  angle = angle >>> ANGLETOFINESHIFT;
  shootthing = t1;

  x2 = t1.x + ((distance >> FRACBITS) * finecosine[angle]);
  y2 = t1.y + ((distance >> FRACBITS) * finesine[angle]);
  shootz = t1.z + (t1.height >> 1) + 8 * FRACUNIT;

  // can't shoot outside view angles
  topslope = (100 * FRACUNIT / 160) | 0;
  bottomslope = (-100 * FRACUNIT / 160) | 0;

  attackrange = distance;
  S.linetarget = null;

  P_PathTraverse(t1.x, t1.y, x2, y2, PT_ADDLINES | PT_ADDTHINGS, PTR_AimTraverse);

  if (S.linetarget) return aimslope;

  return 0;
}

// --- p_map.c ATTACK (M13l): PTR_ShootTraverse ---

// port of p_map.c PTR_ShootTraverse (899-1019).
// The traverse callback for P_LineAttack: on a linedef hit it spawns a bullet
// puff (unless the shot is at the sky); on a shootable thing hit it spawns a
// puff or blood spot and calls P_DamageMobj. Returns false to stop the
// traversal ("don't go any farther"), true to continue.
// NOTE (goto -> flag): the C `goto hitline` is restructured with a `hitline`
// boolean; control flow is identical (a non-two-sided line or a failed slope
// check falls through to the hitline code, otherwise the shot continues).
export function PTR_ShootTraverse(inp) {
  let x;
  let y;
  let z;
  let frac;
  let li;
  let th;
  let slope;
  let dist;
  let thingtopslope;
  let thingbottomslope;

  if (inp.isalines) {
    li = inp.d.line;

    if (li.special) P_ShootSpecialLine(shootthing, li);

    let hitline = false;
    if (li.flags & ML_TWOSIDED) {
      // crosses a two sided line
      P_LineOpening(li);

      dist = FixedMul(attackrange, inp.frac);

      if (li.frontsector.floorheight !== li.backsector.floorheight) {
        slope = FixedDiv(openbottom - shootz, dist);
        if (slope > aimslope) hitline = true; // goto hitline
      }

      if (!hitline && li.frontsector.ceilingheight !== li.backsector.ceilingheight) {
        slope = FixedDiv(opentop - shootz, dist);
        if (slope < aimslope) hitline = true; // goto hitline
      }

      if (!hitline) return true; // shot continues
    }

    // hitline:
    // position a bit closer
    frac = inp.frac - FixedDiv(4 * FRACUNIT, attackrange);
    x = trace.x + FixedMul(trace.dx, frac);
    y = trace.y + FixedMul(trace.dy, frac);
    z = shootz + FixedMul(aimslope, FixedMul(frac, attackrange));

    if (li.frontsector.ceilingpic === skyflatnum) {
      // don't shoot the sky!
      if (z > li.frontsector.ceilingheight) return false;

      // it's a sky hack wall
      if (li.backsector && li.backsector.ceilingpic === skyflatnum) return false;
    }

    // Spawn bullet puffs.
    P_SpawnPuff(x, y, z);

    // don't go any farther
    return false;
  }

  // shoot a thing
  th = inp.d.thing;
  if (th === shootthing) return true; // can't shoot self

  if (!(th.flags & MF_SHOOTABLE)) return true; // corpse or something

  // check angles to see if the thing can be aimed at
  dist = FixedMul(attackrange, inp.frac);
  thingtopslope = FixedDiv(th.z + th.height - shootz, dist);

  if (thingtopslope < aimslope) return true; // shot over the thing

  thingbottomslope = FixedDiv(th.z - shootz, dist);

  if (thingbottomslope > aimslope) return true; // shot under the thing

  // hit thing
  // position a bit closer
  frac = inp.frac - FixedDiv(10 * FRACUNIT, attackrange);

  x = trace.x + FixedMul(trace.dx, frac);
  y = trace.y + FixedMul(trace.dy, frac);
  z = shootz + FixedMul(aimslope, FixedMul(frac, attackrange));

  // Spawn bullet puffs or blood spots, depending on target type.
  if (inp.d.thing.flags & MF_NOBLOOD) P_SpawnPuff(x, y, z);
  else P_SpawnBlood(x, y, z, la_damage);

  if (la_damage) P_DamageMobj(th, shootthing, shootthing, la_damage);

  // don't go any farther
  return false;
}