// port of r_bsp.c
//
// M6f: the clip-list machinery (globals, R_ClearDrawSegs, cliprange_t/solidsegs,
// R_ClipSolidWallSegment, R_ClipPassWallSegment, R_ClearClipSegs). The BSP walker
// (R_AddLine, R_CheckBBox, R_Subsector, R_RenderBSPNode) lands in M6h.

import { S } from './doomstat.js';
import {
  viewwidth,
  clipangle,
  viewangletox,
  R_PointToAngle,
  R_PointOnSide,
  NF_SUBSECTOR,
} from './r_main.js';
import { R_StoreWallRange } from './r_segs.js';
import { ANG90, ANG180, ANGLETOFINESHIFT } from './tables.js';
import {
  subsectors,
  segs,
  nodes,
  BOXTOP,
  BOXBOTTOM,
  BOXLEFT,
  BOXRIGHT,
} from './p_setup.js';
import { R_FindPlane } from './r_plane.js';
import { R_AddSprites } from './r_things.js';
import { skyflatnum } from './r_sky.js';

// r_bsp.c / r_state.h constants (03-PORTING-RULES: C #defines become module consts).
export const MAXDRAWSEGS = 256;
export const MAXSEGS = 32;

// ============================================================================
// r_bsp.c globals (lines 40-60)
// ============================================================================

// C: seg_t* curline; side_t* sidedef; line_t* linedef; sector_t* frontsector,
// backsector. Moved to S in M6j: curline/frontsector/backsector are written by
// both r_bsp.c (R_AddLine/R_Subsector) and r_segs.c (R_StoreWallRange,
// R_RenderMaskedSegRange), and sidedef/linedef are written by r_segs.c —
// JS cannot assign imported bindings, so the multi-writer globals live in S
// (03-PORTING-RULES §6). Read/write them as S.curline, S.sidedef, S.linedef,
// S.frontsector, S.backsector.

// C: drawseg_t drawsegs[MAXDRAWSEGS]; drawseg_t* ds_p. drawsegs is created once
// (below); ds_p is an INDEX into it stored in S (§6, written by r_bsp.c and
// r_segs.c). Each drawseg short* field is an (array, offset) pair; NULL is null.
export const drawsegs = Array.from({ length: MAXDRAWSEGS }, () => ({
  curline: null,
  x1: 0,
  x2: 0,
  scale1: 0, // fixed_t
  scale2: 0, // fixed_t
  scalestep: 0, // fixed_t
  silhouette: 0,
  bsilheight: 0, // fixed_t
  tsilheight: 0, // fixed_t
  sprtopclip: null,
  sprtopclipOfs: 0,
  sprbottomclip: null,
  sprbottomclipOfs: 0,
  maskedtexturecol: null,
  maskedtexturecolOfs: 0,
}));

// port of r_bsp.c R_ClearDrawSegs
// C: ds_p = drawsegs. ds_p is S.ds_p, an index into drawsegs, so reset to 0.
export function R_ClearDrawSegs() {
  S.ds_p = 0;
}

// ============================================================================
// cliprange_t and solidsegs (r_bsp.c lines 75-100)
// ============================================================================

// C: typedef struct { int first; last; } cliprange_t; cliprange_t solidsegs[MAXSEGS];
// cliprange_t* newend (one past the last valid seg). newend is a module-level INDEX
// into solidsegs; it is exposed read-only via getNewend() (the "newend getter").
export const solidsegs = Array.from({ length: MAXSEGS }, () => ({ first: 0, last: 0 }));
let newend = 0;

// port of r_bsp.c: read-only accessor for the module-level `newend` index.
export function getNewend() {
  return newend;
}

// port of r_bsp.c R_ClipSolidWallSegment
// Does handle solid walls, e.g. single sided LineDefs (middle texture) that
// entirely block the view. Clips the given range of columns and includes it in
// the new clip list. C uses cliprange_t* pointer arithmetic; here `start`/`next`
// are indices into solidsegs and struct copies are field-by-field.
export function R_ClipSolidWallSegment(first, last) {
  let next;
  let start;

  // Find the first range that touches the range (adjacent pixels are touching).
  start = 0;
  while (solidsegs[start].last < first - 1) start++;

  if (first < solidsegs[start].first) {
    if (last < solidsegs[start].first - 1) {
      // Post is entirely visible (above start), so insert a new clippost.
      R_StoreWallRange(first, last);
      next = newend;
      newend++;

      while (next != start) {
        // C: *next = *(next-1); next--;
        solidsegs[next].first = solidsegs[next - 1].first;
        solidsegs[next].last = solidsegs[next - 1].last;
        next--;
      }
      solidsegs[next].first = first;
      solidsegs[next].last = last;
      return;
    }

    // There is a fragment above *start.
    R_StoreWallRange(first, solidsegs[start].first - 1);
    // Now adjust the clip size.
    solidsegs[start].first = first;
  }

  // Bottom contained in start?
  if (last <= solidsegs[start].last) return;

  next = start;
  while (last >= solidsegs[next + 1].first - 1) {
    // There is a fragment between two posts.
    R_StoreWallRange(solidsegs[next].last + 1, solidsegs[next + 1].first - 1);
    next++;

    if (last <= solidsegs[next].last) {
      // Bottom is contained in next. Adjust the clip size.
      solidsegs[start].last = solidsegs[next].last;
      // C: goto crunch;
      return crunch();
    }
  }

  // There is a fragment after *next.
  R_StoreWallRange(solidsegs[next].last + 1, last);
  // Adjust the clip size.
  solidsegs[start].last = last;

  // Remove start+1 to next from the clip list, because start now covers their area.
  return crunch();

  // crunch: (C label) remove the posts start+1..next that start now covers.
  function crunch() {
    if (next == start) {
      // Post just extended past the bottom of one post.
      return;
    }

    // C: while (next++ != newend) { *++start = *next; }
    // The condition post-increments `next` (testing the OLD value) and the body
    // pre-increments `start`, copying *next into *start. Emulate exactly.
    while (true) {
      const cond = next; // value tested by `next++`
      next++; // post-increment side effect
      if (cond == newend) break;
      start++; // pre-increment in `*++start`
      solidsegs[start].first = solidsegs[next].first;
      solidsegs[start].last = solidsegs[next].last;
    }

    newend = start + 1;
  }
}

// port of r_bsp.c R_ClipPassWallSegment
// Clips the given range of columns, but does NOT include it in the clip list.
// Does handle windows, e.g. LineDefs with upper and lower texture.
export function R_ClipPassWallSegment(first, last) {
  let start;

  // Find the first range that touches the range (adjacent pixels are touching).
  start = 0;
  while (solidsegs[start].last < first - 1) start++;

  if (first < solidsegs[start].first) {
    if (last < solidsegs[start].first - 1) {
      // Post is entirely visible (above start).
      R_StoreWallRange(first, last);
      return;
    }

    // There is a fragment above *start.
    R_StoreWallRange(first, solidsegs[start].first - 1);
  }

  // Bottom contained in start?
  if (last <= solidsegs[start].last) return;

  while (last >= solidsegs[start + 1].first - 1) {
    // There is a fragment between two posts.
    R_StoreWallRange(solidsegs[start].last + 1, solidsegs[start + 1].first - 1);
    start++;

    if (last <= solidsegs[start].last) return;
  }

  // There is a fragment after *next.
  R_StoreWallRange(solidsegs[start].last + 1, last);
}

// port of r_bsp.c R_ClearClipSegs
export function R_ClearClipSegs() {
  solidsegs[0].first = -0x7fffffff;
  solidsegs[0].last = -1;
  solidsegs[1].first = viewwidth;
  solidsegs[1].last = 0x7fffffff;
  // C: newend = solidsegs+2 (pointer) -> index 2.
  newend = 2;
}

// ============================================================================
// BSP walker (M6h)
// ============================================================================

// port of r_bsp.c R_AddLine
export function R_AddLine(line) {
  S.curline = line;

  // OPTIMIZE: quickly reject orthogonal back sides.
  let angle1 = R_PointToAngle(line.v1.x, line.v1.y);
  let angle2 = R_PointToAngle(line.v2.x, line.v2.y);

  // Clip to view edges.
  // OPTIMIZE: make constant out of 2*clipangle (FIELDOFVIEW).
  const span = (angle1 - angle2) >>> 0;

  // Back side? I.e. backface culling?
  if (span >= ANG180) return;

  // Global angle needed by segcalc.
  S.rw_angle1 = angle1;
  angle1 = (angle1 - S.viewangle) >>> 0;
  angle2 = (angle2 - S.viewangle) >>> 0;

  // C: angle_t arithmetic wraps mod 2^32; 2*clipangle wraps the same way.
  const twoclip = (2 * clipangle) >>> 0;

  let tspan = (angle1 + clipangle) >>> 0;
  if (tspan > twoclip) {
    tspan = (tspan - twoclip) >>> 0;

    // Totally off the left edge?
    if (tspan >= span) return;

    angle1 = clipangle;
  }
  tspan = (clipangle - angle2) >>> 0;
  if (tspan > twoclip) {
    tspan = (tspan - twoclip) >>> 0;

    // Totally off the left edge?
    if (tspan >= span) return;
    angle2 = (0 - clipangle) >>> 0;
  }

  // The seg is in the view range,
  // but not necessarily visible.
  angle1 = ((angle1 + ANG90) >>> 0) >>> ANGLETOFINESHIFT;
  angle2 = ((angle2 + ANG90) >>> 0) >>> ANGLETOFINESHIFT;
  const x1 = viewangletox[angle1];
  const x2 = viewangletox[angle2];

  // Does not cross a pixel?
  if (x1 == x2) return;

  S.backsector = line.backsector;

  // Single sided line?
  if (!S.backsector) {
    R_ClipSolidWallSegment(x1, x2 - 1);
    return;
  }

  // Closed door.
  if (
    S.backsector.ceilingheight <= S.frontsector.floorheight ||
    S.backsector.floorheight >= S.frontsector.ceilingheight
  ) {
    R_ClipSolidWallSegment(x1, x2 - 1);
    return;
  }

  // Window.
  if (
    S.backsector.ceilingheight != S.frontsector.ceilingheight ||
    S.backsector.floorheight != S.frontsector.floorheight
  ) {
    R_ClipPassWallSegment(x1, x2 - 1);
    return;
  }

  // Reject empty lines used for triggers
  //  and special events.
  // Identical floor and ceiling on both sides,
  // identical light levels on both sides,
  // and no middle texture.
  if (
    S.backsector.ceilingpic == S.frontsector.ceilingpic &&
    S.backsector.floorpic == S.frontsector.floorpic &&
    S.backsector.lightlevel == S.frontsector.lightlevel &&
    S.curline.sidedef.midtexture == 0
  ) {
    return;
  }

  // C: clippass label.
  R_ClipPassWallSegment(x1, x2 - 1);
}

// port of r_bsp.c checkcoord[12][4] (C zeroes the unused rows 3, 7, 11)
const checkcoord = [
  [3, 0, 2, 1],
  [3, 0, 2, 0],
  [3, 1, 2, 0],
  [0, 0, 0, 0],
  [2, 0, 2, 1],
  [0, 0, 0, 0],
  [3, 1, 3, 0],
  [0, 0, 0, 0],
  [2, 0, 3, 1],
  [2, 1, 3, 1],
  [2, 1, 3, 0],
  [0, 0, 0, 0],
];

// port of r_bsp.c R_CheckBBox
export function R_CheckBBox(bspcoord) {
  let boxx;
  let boxy;

  // Find the corners of the box
  // that define the edges from current viewpoint.
  if (S.viewx <= bspcoord[BOXLEFT]) boxx = 0;
  else if (S.viewx < bspcoord[BOXRIGHT]) boxx = 1;
  else boxx = 2;

  if (S.viewy >= bspcoord[BOXTOP]) boxy = 0;
  else if (S.viewy > bspcoord[BOXBOTTOM]) boxy = 1;
  else boxy = 2;

  const boxpos = (boxy << 2) + boxx;
  if (boxpos == 5) return true;

  const x1 = bspcoord[checkcoord[boxpos][0]];
  const y1 = bspcoord[checkcoord[boxpos][1]];
  const x2 = bspcoord[checkcoord[boxpos][2]];
  const y2 = bspcoord[checkcoord[boxpos][3]];

  // check clip list for an open space
  let angle1 = (R_PointToAngle(x1, y1) - S.viewangle) >>> 0;
  let angle2 = (R_PointToAngle(x2, y2) - S.viewangle) >>> 0;

  const span = (angle1 - angle2) >>> 0;

  // Sitting on a line?
  if (span >= ANG180) return true;

  // C: angle_t arithmetic wraps mod 2^32; 2*clipangle wraps the same way.
  const twoclip = (2 * clipangle) >>> 0;

  let tspan = (angle1 + clipangle) >>> 0;
  if (tspan > twoclip) {
    tspan = (tspan - twoclip) >>> 0;

    // Totally off the left edge?
    if (tspan >= span) return false;

    angle1 = clipangle;
  }
  tspan = (clipangle - angle2) >>> 0;
  if (tspan > twoclip) {
    tspan = (tspan - twoclip) >>> 0;

    // Totally off the left edge?
    if (tspan >= span) return false;

    angle2 = (0 - clipangle) >>> 0;
  }

  // Find the first clippost
  //  that touches the source post
  //  (adjacent pixels are touching).
  angle1 = ((angle1 + ANG90) >>> 0) >>> ANGLETOFINESHIFT;
  angle2 = ((angle2 + ANG90) >>> 0) >>> ANGLETOFINESHIFT;
  let sx1 = viewangletox[angle1];
  let sx2 = viewangletox[angle2];

  // Does not cross a pixel.
  if (sx1 == sx2) return false;
  sx2--;

  // C: start = solidsegs; while (start->last < sx2) start++;
  let start = 0;
  while (solidsegs[start].last < sx2) start++;

  if (sx1 >= solidsegs[start].first && sx2 <= solidsegs[start].last) {
    // The clippost contains the new span.
    return false;
  }

  return true;
}

// port of r_bsp.c R_Subsector
export function R_Subsector(num) {
  // C: RANGECHECK bounds check is #ifdef'd out upstream.
  S.sscount++;
  const sub = subsectors[num];
  S.frontsector = sub.sector;
  let count = sub.numlines;
  let lineIndex = sub.firstline; // C: line = &segs[sub->firstline]; line++

  if (S.frontsector.floorheight < S.viewz) {
    S.floorplane = R_FindPlane(
      S.frontsector.floorheight,
      S.frontsector.floorpic,
      S.frontsector.lightlevel
    );
  } else {
    S.floorplane = null;
  }

  if (S.frontsector.ceilingheight > S.viewz || S.frontsector.ceilingpic == skyflatnum) {
    S.ceilingplane = R_FindPlane(
      S.frontsector.ceilingheight,
      S.frontsector.ceilingpic,
      S.frontsector.lightlevel
    );
  } else {
    S.ceilingplane = null;
  }

  R_AddSprites(S.frontsector);

  while (count--) {
    R_AddLine(segs[lineIndex]);
    lineIndex++;
  }
}

// port of r_bsp.c R_RenderBSPNode
export function R_RenderBSPNode(bspnum) {
  // Found a subsector?
  if (bspnum & NF_SUBSECTOR) {
    if (bspnum == -1) R_Subsector(0);
    else R_Subsector(bspnum & ~NF_SUBSECTOR);
    return;
  }

  const bsp = nodes[bspnum];

  // Decide which side the view point is on.
  const side = R_PointOnSide(S.viewx, S.viewy, bsp);

  // Recursively divide front space.
  R_RenderBSPNode(bsp.children[side]);

  // Possibly divide back space.
  if (R_CheckBBox(bsp.bbox[side ^ 1])) R_RenderBSPNode(bsp.children[side ^ 1]);
}