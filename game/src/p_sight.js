// port of p_sight.c (M14): line-of-sight / visibility checks using the
// REJECT lookup table. This is the real implementation (the M10f stub in
// p_map.js is gone). p_map.js imports P_CheckSight directly from here and
// re-exports it; there is no S-object indirection and no import cycle —
// p_sight.js imports nothing from p_map.js.
import { subsectors, nodes, segs, rejectmatrix, numnodes, numsectors, ML_TWOSIDED } from './p_setup.js';
import { S } from './doomstat.js';
import { FixedMul, FixedDiv } from './m_fixed.js';
import { NF_SUBSECTOR } from './r_main.js';

// State. (C: p_sight.c globals)
// eye z of looker
let sightzstart = 0;
// slopes to top and bottom of target
let topslope = 0;
let bottomslope = 0;

// from t1 to t2 (C: divline_t strace)
const strace = { x: 0, y: 0, dx: 0, dy: 0 };
let t2x = 0;
let t2y = 0;

// Debug counters (C: sightcounts[2], only used by the RANGECHECK build).
export const sightcounts = [0, 0];

//
// P_DivlineSide
// Returns side 0 (front), 1 (back), or 2 (on).
//
// port of P_DivlineSide (p_sight.c)
export function P_DivlineSide(x, y, node) {
  let dx;
  let dy;
  let left;
  let right;

  if (!node.dx) {
    if (x === node.x) return 2;

    if (x <= node.x) return node.dy > 0 ? 1 : 0;

    return node.dy < 0 ? 1 : 0;
  }

  if (!node.dy) {
    if (x === node.y) return 2; // C bug for bug: compares x against node->y

    if (y <= node.y) return node.dx < 0 ? 1 : 0;

    return node.dx > 0 ? 1 : 0;
  }

  dx = x - node.x;
  dy = y - node.y;

  left = (node.dy >> 16) * (dx >> 16);
  right = (dy >> 16) * (node.dx >> 16);

  if (right < left) return 0; // front side

  if (left === right) return 2;
  return 1; // back side
}

//
// P_InterceptVector2
// Returns the fractional intercept point along the first divline.
// This is only called by the addthings and addlines traversers.
//
// port of P_InterceptVector2 (p_sight.c)
export function P_InterceptVector2(v2, v1) {
  let frac;
  let num;
  let den;

  den = (FixedMul(v1.dy >> 8, v2.dx) - FixedMul(v1.dx >> 8, v2.dy)) | 0;

  if (den === 0) return 0;
  //	I_Error ("P_InterceptVector: parallel");

  num =
    (FixedMul((v1.x - v2.x) >> 8, v1.dy) + FixedMul((v2.y - v1.y) >> 8, v1.dx)) | 0;
  frac = FixedDiv(num, den) | 0;

  return frac;
}

//
// P_CrossSubsector
// Returns true if strace crosses the given subsector successfully.
//
// port of P_CrossSubsector (p_sight.c)
export function P_CrossSubsector(num) {
  let seg;
  let line;
  let s1;
  let s2;
  let count;
  const sub = subsectors[num];
  let front;
  let back;
  let opentop;
  let openbottom;
  const divl = { x: 0, y: 0, dx: 0, dy: 0 };
  let v1;
  let v2;
  let frac;
  let slope;

  // check lines
  count = sub.numlines;
  // C advances a seg_t* pointer with `seg++` (p_sight.c:164-166); a JS object
  // is a reference, so `seg++` would coerce it to NaN. Iterate by index.
  let segIdx = sub.firstline;

  for (; count; segIdx++, count--) {
    seg = segs[segIdx];
    line = seg.linedef;

    // allready checked other side?
    if (line.validcount === S.validcount) continue;

    line.validcount = S.validcount;

    v1 = line.v1;
    v2 = line.v2;
    s1 = P_DivlineSide(v1.x, v1.y, strace);
    s2 = P_DivlineSide(v2.x, v2.y, strace);

    // line isn't crossed?
    if (s1 === s2) continue;

    divl.x = v1.x;
    divl.y = v1.y;
    divl.dx = v2.x - v1.x;
    divl.dy = v2.y - v1.y;
    s1 = P_DivlineSide(strace.x, strace.y, divl);
    s2 = P_DivlineSide(t2x, t2y, divl);

    // line isn't crossed?
    if (s1 === s2) continue;

    // stop because it is not two sided anyway
    if (!(line.flags & ML_TWOSIDED)) return false;

    // crosses a two sided line
    front = seg.frontsector;
    back = seg.backsector;

    // no wall to block sight with?
    if (front.floorheight === back.floorheight && front.ceilingheight === back.ceilingheight)
      continue;

    // possible occluder because of ceiling height differences
    if (front.ceilingheight < back.ceilingheight) opentop = front.ceilingheight;
    else opentop = back.ceilingheight;

    // possible occluder because of floor height differences
    if (front.floorheight > back.floorheight) openbottom = front.floorheight;
    else openbottom = back.floorheight;

    // quick test for totally closed doors
    if (openbottom >= opentop) return false; // stop

    frac = P_InterceptVector2(strace, divl);

    if (front.floorheight !== back.floorheight) {
      slope = FixedDiv(openbottom - sightzstart, frac) | 0;
      if (slope > bottomslope) bottomslope = slope;
    }

    if (front.ceilingheight !== back.ceilingheight) {
      slope = FixedDiv(opentop - sightzstart, frac) | 0;
      if (slope < topslope) topslope = slope;
    }

    if (topslope <= bottomslope) return false; // stop
  }
  // passed the subsector ok
  return true;
}

//
// P_CrossBSPNode
// Returns true if strace crosses the given node successfully.
//
// port of P_CrossBSPNode (p_sight.c)
export function P_CrossBSPNode(bspnum) {
  let bsp;
  let side;

  if (bspnum & NF_SUBSECTOR) {
    if (bspnum === -1) return P_CrossSubsector(0);
    return P_CrossSubsector(bspnum & ~NF_SUBSECTOR);
  }

  bsp = nodes[bspnum];

  // decide which side the start point is on
  side = P_DivlineSide(strace.x, strace.y, bsp);
  if (side === 2) side = 0; // an "on" should cross both sides

  // cross the starting side
  if (!P_CrossBSPNode(bsp.children[side])) return false;

  // the partition plane is crossed here
  if (side === P_DivlineSide(t2x, t2y, bsp)) {
    // the line doesn't touch the other side
    return true;
  }

  // cross the ending side
  return P_CrossBSPNode(bsp.children[side ^ 1]);
}

//
// P_CheckSight
// Returns true if a straight line between t1 and t2 is unobstructed.
// Uses REJECT.
//
// port of P_CheckSight (p_sight.c)
export function P_CheckSight(t1, t2) {
  let s1;
  let s2;
  let pnum;
  let bytenum;
  let bitnum;

  // First check for trivial rejection.

  // Determine subsector entries in REJECT table.
  // C: s1 = (t1->subsector->sector - sectors) is the sector index; the JS
  // port stores it on the sector object as .index (p_setup.js new_sector_t).
  s1 = t1.subsector.sector.index;
  s2 = t2.subsector.sector.index;
  pnum = s1 * numsectors + s2;
  bytenum = pnum >> 3;
  bitnum = 1 << (pnum & 7);

  // Check in REJECT table.
  if (rejectmatrix[bytenum] & bitnum) {
    sightcounts[0]++;

    // can't possibly be connected
    return false;
  }

  // An unobstructed LOS is possible.
  // Now look from eyes of t1 to any part of t2.
  sightcounts[1]++;

  S.validcount++;

  sightzstart = (t1.z + t1.height - (t1.height >> 2)) | 0;
  topslope = (t2.z + t2.height - sightzstart) | 0;
  bottomslope = (t2.z - sightzstart) | 0;

  strace.x = t1.x;
  strace.y = t1.y;
  t2x = t2.x;
  t2y = t2.y;
  strace.dx = t2.x - t1.x;
  strace.dy = t2.y - t1.y;

  // the head node is the last node output
  return P_CrossBSPNode(numnodes - 1);
}