// port of p_maputl.c (movement/collision utility functions)
// M5 scope: P_PointOnLineSide + P_BoxOnLineSide (01-PLAN M5.1).
// M10c adds the rest of p_maputl.c:
//   P_AproxDistance        (49-64)
//   P_PointOnDivlineSide   (160-209) — direct callee of the intercept
//                           routines below, so it is ported here too
//   P_MakeDivline          (211-229)
//   P_InterceptVector      (231-299)
//   P_LineOpening          (300-346)
//   P_UnsetThingPosition   (347-395)
//   P_SetThingPosition     (396-471)
//   P_BlockLinesIterator   (472-512)
//   P_BlockThingsIterator  (513-561)
//   PIT_AddLineIntercepts  (562-615)
//   PIT_AddThingIntercepts (616-682)
//   P_TraverseIntercepts   (683-742)
//   P_PathTraverse         (743-883)

import { FRACBITS, FRACUNIT, FixedMul, FixedDiv, MAXINT } from './m_fixed.js';
import {
  BOXTOP, BOXBOTTOM, BOXLEFT, BOXRIGHT, ST_HORIZONTAL, ST_VERTICAL, ST_POSITIVE, ST_NEGATIVE,
  MAPBLOCKSIZE, MAPBLOCKSHIFT,
  bmapwidth, bmapheight, blockmap, blockmaplump, bmaporgx, bmaporgy, blocklinks, lines,
} from './p_setup.js';
import { R_PointInSubsector } from './r_main.js';
import { MF_NOSECTOR, MF_NOBLOCKMAP } from './p_mobj.js';
import { S } from './doomstat.js';

// port of p_local.h line 42
// M11n: MAPBTOFRAC is computed lazily. The new p_setup -> p_spec -> p_map
// import cycle makes this module evaluate before p_setup.js's body has run,
// so reading the imported MAPBLOCKSHIFT at the top level would hit the
// temporal dead zone. MAPBTOFRAC is only read at runtime (inside
// PIT_AddLineIntercepts below), so deferring the computation is safe and
// yields the identical value (MAPBLOCKSHIFT - FRACBITS).
let mapbtofracCache = null;
export function mapbtofrac() {
  if (mapbtofracCache === null) mapbtofracCache = MAPBLOCKSHIFT - FRACBITS;
  return mapbtofracCache;
}

// port of p_local.h lines 178-180 (P_PathTraverse flags)
export const PT_ADDLINES = 1;
export const PT_ADDTHINGS = 2;
export const PT_EARLYOUT = 4;

// port of p_local.h line 154
export const MAXINTERCEPTS = 128;

// port of p_maputl.c P_PointOnLineSide
// Returns 0 (front side) or 1 (back side).
export function P_PointOnLineSide(x, y, line) {
  let dx, dy, left, right;

  // C returns int 0/1; JS comparisons yield booleans, so coerce to 0/1.
  if (!line.dx) {
    if (x <= line.v1.x) return line.dy > 0 ? 1 : 0;
    return line.dy < 0 ? 1 : 0;
  }
  if (!line.dy) {
    if (y <= line.v1.y) return line.dx < 0 ? 1 : 0;
    return line.dx > 0 ? 1 : 0;
  }

  dx = x - line.v1.x;
  dy = y - line.v1.y;

  left = FixedMul(line.dy >> FRACBITS, dx);
  right = FixedMul(dy, line.dx >> FRACBITS);

  if (right < left) return 0; // front side
  return 1; // back side
}

// port of p_maputl.c P_BoxOnLineSide
// Considers the line to be infinite. Returns side 0 or 1, -1 if box crosses.
export function P_BoxOnLineSide(tmbox, ld) {
  let p1, p2;

  // p1/p2 are sides (0/1); coerce JS booleans to 0/1 so the final `p1 === p2`
  // and the returned value match C's int semantics.
  switch (ld.slopetype) {
    case ST_HORIZONTAL:
      p1 = tmbox[BOXTOP] > ld.v1.y ? 1 : 0;
      p2 = tmbox[BOXBOTTOM] > ld.v1.y ? 1 : 0;
      if (ld.dx < 0) {
        p1 ^= 1;
        p2 ^= 1;
      }
      break;

    case ST_VERTICAL:
      p1 = tmbox[BOXRIGHT] < ld.v1.x ? 1 : 0;
      p2 = tmbox[BOXLEFT] < ld.v1.x ? 1 : 0;
      if (ld.dy < 0) {
        p1 ^= 1;
        p2 ^= 1;
      }
      break;

    case ST_POSITIVE:
      p1 = P_PointOnLineSide(tmbox[BOXLEFT], tmbox[BOXTOP], ld);
      p2 = P_PointOnLineSide(tmbox[BOXRIGHT], tmbox[BOXBOTTOM], ld);
      break;

    case ST_NEGATIVE:
      p1 = P_PointOnLineSide(tmbox[BOXRIGHT], tmbox[BOXTOP], ld);
      p2 = P_PointOnLineSide(tmbox[BOXLEFT], tmbox[BOXBOTTOM], ld);
      break;
  }

  if (p1 === p2) return p1;
  return -1;
}

// port of p_maputl.c P_AproxDistance (49-64).
// Gives an approximation of distance: dx+dy minus half of the smaller one.
export function P_AproxDistance(dx, dy) {
  dx = Math.abs(dx);
  dy = Math.abs(dy);
  if (dx < dy) return (dx + dy - (dx >> 1)) | 0;
  return (dx + dy - (dy >> 1)) | 0;
}

// port of p_maputl.c P_PointOnDivlineSide (160-209).
// Returns 0 (front side) or 1 (back side). `line` is a divline_t { x, y, dx, dy }.
// (Not in the task's listed ranges, but a direct callee of
// PIT_AddLineIntercepts / PIT_AddThingIntercepts, so it is ported here.)
export function P_PointOnDivlineSide(x, y, line) {
  let dx, dy, left, right;

  if (!line.dx) {
    if (x <= line.x) return line.dy > 0 ? 1 : 0;
    return line.dy < 0 ? 1 : 0;
  }
  if (!line.dy) {
    if (y <= line.y) return line.dx < 0 ? 1 : 0;
    return line.dx > 0 ? 1 : 0;
  }

  dx = (x - line.x) | 0;
  dy = (y - line.y) | 0;

  // try to quickly decide by looking at sign bits
  if (((line.dy ^ line.dx ^ dx ^ dy) & 0x80000000) !== 0) {
    if (((line.dy ^ dx) & 0x80000000) !== 0) return 1; // (left is negative)
    return 0;
  }

  left = FixedMul(line.dy >> 8, dx >> 8);
  right = FixedMul(dy >> 8, line.dx >> 8);

  if (right < left) return 0; // front side
  return 1; // back side
}

// port of p_maputl.c P_MakeDivline (211-229).
// Fills divline `dl` from line `li`. Returns nothing (dl is mutated in place).
export function P_MakeDivline(li, dl) {
  dl.x = li.v1.x;
  dl.y = li.v1.y;
  dl.dx = li.dx;
  dl.dy = li.dy;
}

// port of p_maputl.c P_InterceptVector (231-299).
// Returns the fractional intercept point along the first divline (v1).
// Only called by the addthings / addlines traversers.
export function P_InterceptVector(v2, v1) {
  let den, num, frac;

  den = (FixedMul(v1.dy >> 8, v2.dx) - FixedMul(v1.dx >> 8, v2.dy)) | 0;

  if (den === 0) return 0; // parallel (C: I_Error, but returns 0 under #if 1)

  num =
    (FixedMul((v1.x - v2.x) >> 8, v1.dy) + FixedMul((v2.y - v1.y) >> 8, v1.dx)) | 0;

  frac = FixedDiv(num, den);

  return frac;
}

// port of p_maputl.c globals opentop/openbottom/openrange/lowfloor (294-297).
// Written only by P_LineOpening (p_maputl.c), read by p_map.c / p_enemy.c.
// Per 03-PORTING-RULES §6: a global written only by its own .c file stays a
// module-level `export let`; other modules read it through the live binding.
export let opentop = 0;
export let openbottom = 0;
export let openrange = 0;
export let lowfloor = 0;

// port of p_maputl.c P_LineOpening (300-346).
// Sets opentop / openbottom / openrange / lowfloor to the window through a
// two sided line.
export function P_LineOpening(linedef) {
  let front, back;

  if (linedef.sidenum[1] === -1) {
    // single sided line
    openrange = 0;
    return;
  }

  front = linedef.frontsector;
  back = linedef.backsector;

  if (front.ceilingheight < back.ceilingheight) opentop = front.ceilingheight;
  else opentop = back.ceilingheight;

  if (front.floorheight > back.floorheight) {
    openbottom = front.floorheight;
    lowfloor = back.floorheight;
  } else {
    openbottom = back.floorheight;
    lowfloor = front.floorheight;
  }

  openrange = (opentop - openbottom) | 0;
}

//
// THING POSITION SETTING
//

// port of p_maputl.c P_UnsetThingPosition (347-395).
// Unlinks a thing from the blockmap and its subsector's thing list.
export function P_UnsetThingPosition(thing) {
  let blockx, blocky;

  if (!(thing.flags & MF_NOSECTOR)) {
    // inert things don't need to be in blockmap?
    // unlink from subsector
    if (thing.snext) thing.snext.sprev = thing.sprev;

    if (thing.sprev) thing.sprev.snext = thing.snext;
    else thing.subsector.sector.thinglist = thing.snext;
  }

  if (!(thing.flags & MF_NOBLOCKMAP)) {
    // inert things don't need to be in blockmap
    // unlink from block map
    if (thing.bnext) thing.bnext.bprev = thing.bprev;

    if (thing.bprev) thing.bprev.bnext = thing.bnext;
    else {
      blockx = (thing.x - bmaporgx) >> MAPBLOCKSHIFT;
      blocky = (thing.y - bmaporgy) >> MAPBLOCKSHIFT;

      if (blockx >= 0 && blockx < bmapwidth && blocky >= 0 && blocky < bmapheight) {
        blocklinks[blocky * bmapwidth + blockx] = thing.bnext;
      }
    }
  }
}

// port of p_maputl.c P_SetThingPosition (396-471).
// Links a thing into both a block and a subsector based on its x y.
// Sets thing->subsector properly.
export function P_SetThingPosition(thing) {
  let ss, sec, blockx, blocky, link;

  // link into subsector
  ss = R_PointInSubsector(thing.x, thing.y);
  thing.subsector = ss;

  if (!(thing.flags & MF_NOSECTOR)) {
    // invisible things don't go into the sector links
    sec = ss.sector;

    thing.sprev = null;
    thing.snext = sec.thinglist;

    if (sec.thinglist) sec.thinglist.sprev = thing;

    sec.thinglist = thing;
  }

  // link into blockmap
  if (!(thing.flags & MF_NOBLOCKMAP)) {
    // inert things don't need to be in blockmap
    blockx = (thing.x - bmaporgx) >> MAPBLOCKSHIFT;
    blocky = (thing.y - bmaporgy) >> MAPBLOCKSHIFT;

    if (blockx >= 0 && blockx < bmapwidth && blocky >= 0 && blocky < bmapheight) {
      link = blocky * bmapwidth + blockx;
      thing.bprev = null;
      thing.bnext = blocklinks[link];
      if (blocklinks[link]) blocklinks[link].bprev = thing;

      blocklinks[link] = thing;
    } else {
      // thing is off the map
      thing.bnext = thing.bprev = null;
    }
  }
}

//
// BLOCK MAP ITERATORS
// For each line/thing in the given mapblock, call the passed PIT_* function.
// If the function returns false, exit with false without checking anything else.
//

// port of p_maputl.c P_BlockLinesIterator (472-512).
// The validcount flags are used to avoid checking lines that are marked in
// multiple mapblocks, so increment validcount before the first call, then
// make one or more calls to this.
export function P_BlockLinesIterator(x, y, func) {
  let offset, i, ld;

  if (x < 0 || y < 0 || x >= bmapwidth || y >= bmapheight) {
    return true;
  }

  offset = y * bmapwidth + x;

  offset = blockmap[offset];

  for (i = offset; blockmaplump[i] !== -1; i++) {
    ld = lines[blockmaplump[i]];

    if (ld.validcount === S.validcount) continue; // line already checked

    ld.validcount = S.validcount;

    if (!func(ld)) return false;
  }
  return true; // everything was checked
}

// port of p_maputl.c P_BlockThingsIterator (513-561).
export function P_BlockThingsIterator(x, y, func) {
  let mobj;

  if (x < 0 || y < 0 || x >= bmapwidth || y >= bmapheight) {
    return true;
  }

  for (mobj = blocklinks[y * bmapwidth + x]; mobj; mobj = mobj.bnext) {
    if (!func(mobj)) return false;
  }
  return true;
}

//
// INTERCEPT ROUTINES
//

// port of p_maputl.c intercept globals (544-549).
// `intercepts` is pre-allocated (C: static array of MAXINTERCEPTS).
// `intercept_p` is modeled as an integer index into `intercepts` (C uses
// pointer arithmetic `intercept_p - intercepts` to get the count).
// `trace` is exported because p_map.c reads it (trace.x/.y/.dx/.dy).
// `earlyout` is module-private (only p_maputl.c reads it).
// C's `ptflags` is declared but never used anywhere, so it is skipped.
const intercepts = [];
for (let i = 0; i < MAXINTERCEPTS; i++) {
  intercepts.push({ frac: 0, isalines: false, d: { thing: null, line: null } });
}
let intercept_p = 0;

export let trace = { x: 0, y: 0, dx: 0, dy: 0 };
let earlyout = false;

// port of p_maputl.c PIT_AddLineIntercepts (562-615).
// Looks for lines in the given block that intercept the given trace and adds
// them to the intercepts list. A line is crossed if its endpoints are on
// opposite sides of the trace. Returns false if earlyout and a solid line hit.
export function PIT_AddLineIntercepts(ld) {
  let s1, s2, frac;
  const dl = { x: 0, y: 0, dx: 0, dy: 0 };

  // avoid precision problems with two routines
  if (
    trace.dx > FRACUNIT * 16 ||
    trace.dy > FRACUNIT * 16 ||
    trace.dx < -FRACUNIT * 16 ||
    trace.dy < -FRACUNIT * 16
  ) {
    s1 = P_PointOnDivlineSide(ld.v1.x, ld.v1.y, trace);
    s2 = P_PointOnDivlineSide(ld.v2.x, ld.v2.y, trace);
  } else {
    s1 = P_PointOnLineSide(trace.x, trace.y, ld);
    s2 = P_PointOnLineSide(trace.x + trace.dx, trace.y + trace.dy, ld);
  }

  if (s1 === s2) return true; // line isn't crossed

  // hit the line
  P_MakeDivline(ld, dl);
  frac = P_InterceptVector(trace, dl);

  if (frac < 0) return true; // behind source

  // try to early out the check
  if (earlyout && frac < FRACUNIT && !ld.backsector) {
    return false; // stop checking
  }

  intercepts[intercept_p].frac = frac;
  intercepts[intercept_p].isalines = true;
  intercepts[intercept_p].d.line = ld;
  intercept_p++;

  return true; // continue
}

// port of p_maputl.c PIT_AddThingIntercepts (616-682).
export function PIT_AddThingIntercepts(thing) {
  let x1, y1, x2, y2;
  let s1, s2;
  let tracepositive;
  const dl = { x: 0, y: 0, dx: 0, dy: 0 };
  let frac;

  tracepositive = (trace.dx ^ trace.dy) > 0;

  // check a corner to corner crossection for hit
  if (tracepositive) {
    x1 = thing.x - thing.radius;
    y1 = thing.y + thing.radius;

    x2 = thing.x + thing.radius;
    y2 = thing.y - thing.radius;
  } else {
    x1 = thing.x - thing.radius;
    y1 = thing.y - thing.radius;

    x2 = thing.x + thing.radius;
    y2 = thing.y + thing.radius;
  }

  s1 = P_PointOnDivlineSide(x1, y1, trace);
  s2 = P_PointOnDivlineSide(x2, y2, trace);

  if (s1 === s2) return true; // line isn't crossed

  dl.x = x1;
  dl.y = y1;
  dl.dx = x2 - x1;
  dl.dy = y2 - y1;

  frac = P_InterceptVector(trace, dl);

  if (frac < 0) return true; // behind source

  intercepts[intercept_p].frac = frac;
  intercepts[intercept_p].isalines = false;
  intercepts[intercept_p].d.thing = thing;
  intercept_p++;

  return true; // keep going
}

// port of p_maputl.c P_TraverseIntercepts (683-742).
// Returns true if the traverser function returns true for all lines.
export function P_TraverseIntercepts(func, maxfrac) {
  let count, dist, inIdx;

  count = intercept_p;

  inIdx = 0; // shut up compiler warning

  while (count-- > 0) {
    dist = MAXINT;
    for (let scan = 0; scan < intercept_p; scan++) {
      if (intercepts[scan].frac < dist) {
        dist = intercepts[scan].frac;
        inIdx = scan;
      }
    }

    if (dist > maxfrac) return true; // checked everything in range

    if (!func(intercepts[inIdx])) return false; // don't bother going farther

    intercepts[inIdx].frac = MAXINT;
  }

  return true; // everything was traversed
}

// port of p_maputl.c P_PathTraverse (743-883).
// Traces a line from x1,y1 to x2,y2, calling the traverser function for each
// intercept. Returns true if the traverser function returns true for all.
export function P_PathTraverse(x1, y1, x2, y2, flags, trav) {
  let xt1, yt1, xt2, yt2;
  let xstep, ystep;
  let partial;
  let xintercept, yintercept;
  let mapx, mapy;
  let mapxstep, mapystep;
  let count;

  earlyout = (flags & PT_EARLYOUT) !== 0;

  S.validcount++;
  intercept_p = 0;

  if (((x1 - bmaporgx) & (MAPBLOCKSIZE - 1)) === 0) x1 += FRACUNIT; // don't side exactly on a line

  if (((y1 - bmaporgy) & (MAPBLOCKSIZE - 1)) === 0) y1 += FRACUNIT; // don't side exactly on a line

  trace.x = x1;
  trace.y = y1;
  trace.dx = x2 - x1;
  trace.dy = y2 - y1;

  x1 -= bmaporgx;
  y1 -= bmaporgy;
  xt1 = x1 >> MAPBLOCKSHIFT;
  yt1 = y1 >> MAPBLOCKSHIFT;

  x2 -= bmaporgx;
  y2 -= bmaporgy;
  xt2 = x2 >> MAPBLOCKSHIFT;
  yt2 = y2 >> MAPBLOCKSHIFT;

  if (xt2 > xt1) {
    mapxstep = 1;
    partial = FRACUNIT - ((x1 >> mapbtofrac()) & (FRACUNIT - 1));
    ystep = FixedDiv(y2 - y1, Math.abs(x2 - x1));
  } else if (xt2 < xt1) {
    mapxstep = -1;
    partial = (x1 >> mapbtofrac()) & (FRACUNIT - 1);
    ystep = FixedDiv(y2 - y1, Math.abs(x2 - x1));
  } else {
    mapxstep = 0;
    partial = FRACUNIT;
    ystep = 256 * FRACUNIT;
  }

  yintercept = (y1 >> mapbtofrac()) + FixedMul(partial, ystep);

  if (yt2 > yt1) {
    mapystep = 1;
    partial = FRACUNIT - ((y1 >> mapbtofrac()) & (FRACUNIT - 1));
    xstep = FixedDiv(x2 - x1, Math.abs(y2 - y1));
  } else if (yt2 < yt1) {
    mapystep = -1;
    partial = (y1 >> mapbtofrac()) & (FRACUNIT - 1);
    xstep = FixedDiv(x2 - x1, Math.abs(y2 - y1));
  } else {
    mapystep = 0;
    partial = FRACUNIT;
    xstep = 256 * FRACUNIT;
  }
  xintercept = (x1 >> mapbtofrac()) + FixedMul(partial, xstep);

  // Step through map blocks.
  // Count is present to prevent a round off error from skipping the break.
  mapx = xt1;
  mapy = yt1;

  for (count = 0; count < 64; count++) {
    if (flags & PT_ADDLINES) {
      if (!P_BlockLinesIterator(mapx, mapy, PIT_AddLineIntercepts)) return false; // early out
    }

    if (flags & PT_ADDTHINGS) {
      if (!P_BlockThingsIterator(mapx, mapy, PIT_AddThingIntercepts)) return false; // early out
    }

    if (mapx === xt2 && mapy === yt2) {
      break;
    }

    if ((yintercept >> FRACBITS) === mapy) {
      yintercept += ystep;
      mapx += mapxstep;
    } else if ((xintercept >> FRACBITS) === mapx) {
      xintercept += xstep;
      mapy += mapystep;
    }
  }
  // go through the sorted list
  return P_TraverseIntercepts(trav, FRACUNIT);
}