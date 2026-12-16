// port of r_plane.c
//
// M6g: visplane storage — the globals plus R_InitPlanes / R_ClearPlanes /
// R_FindPlane / R_CheckPlane. M7: the span/plane drawing primitives —
// R_MapPlane, R_MakeSpans and R_DrawPlanes (floors, ceilings and sky).
//
// Pointer-to-index conversions (brief/11-M6-PART2-SMALL.md):
//   - visplane_t*  -> integer index into the `visplanes` array. The MAXVISPLANES
//     objects are created once here; C pointer comparison `check < lastvisplane`
//     becomes `check < lastvisplane` on the indices.
//   - short* lastopening -> S.lastopening (integer index into `openings`).
//   - visplane_t* floorplane / ceilingplane -> S.floorplane / S.ceilingplane.
//   - visplane_t.top/bottom are Uint8Array(SCREENWIDTH + 2): the C index x is
//     stored at [x + 1], so the pad bytes at [0] and [SCREENWIDTH + 1] absorb the
//     C `pl->top[x-1]` / `pl->top[x+1]` accesses at the screen edges.

import { S } from './doomstat.js';
// M7: the view-renderer globals/tables and the draw-function pointers. The
// r_main.js <-> r_plane.js import cycle is safe because every use is inside a
// function body (live bindings are resolved at call time, after all modules load).
import {
  viewwidth,
  viewheight,
  centerxfrac,
  xtoviewangle,
  yslope,
  distscale,
  spanfunc,
  zlight,
  pspriteiscale,
  detailshift,
} from './r_main.js';
import { skyflatnum, skytexture, skytexturemid } from './r_sky.js';
import { ANG90, ANGLETOFINESHIFT } from './tables.js';
import { finecosine, finesine } from './gen/tables.js';
import { FRACBITS, FixedDiv, FixedMul } from './m_fixed.js';
import { SCREENWIDTH, SCREENHEIGHT } from './i_video.js';
import {
  firstflat,
  flattranslation,
  texturepixels,
  textureheight,
  R_GetColumn,
} from './r_data.js';
import { W_CacheLumpNum } from './w_wad.js';

// 03-PORTING-RULES §8: vanilla crashes on overflow of MAXVISPLANES (128) /
// MAXOPENINGS (SCREENWIDTH*64); the port uses the larger values below and keeps
// the C overflow check (throwing `new Error('<NAME> overflow')`).
// §8: MAXVISPLANES = 1024 (C r_plane.c: #define MAXVISPLANES 128)
export const MAXVISPLANES = 1024;
// §8: MAXOPENINGS = 320 * 64 * 4 (C r_plane.c: #define MAXOPENINGS SCREENWIDTH*64)
export const MAXOPENINGS = SCREENWIDTH * 64 * 4;

// r_main.h / r_sky.h constants used by the M7 drawing code. Each module that
// uses them re-declares them (as in C, where every .c includes the header);
// r_segs.js already does the same for LIGHTSEGSHIFT.
const LIGHTSEGSHIFT = 4; // r_main.h
const LIGHTLEVELS = 16; // r_main.h
const LIGHTZSHIFT = 20; // r_main.h
const MAXLIGHTZ = 128; // r_main.h
const ANGLETOSKYSHIFT = 22; // r_sky.h

// C: visplane_t visplanes[MAXVISPLANES]; created once as objects.
// {height, picnum, lightlevel, minx, maxx} are fixed_t/int fields; top/bottom are
// Uint8Array(SCREENWIDTH + 2) (C: byte top[SCREENWIDTH+2], bottom[SCREENWIDTH+2]).
export const visplanes = Array.from({ length: MAXVISPLANES }, () => ({
  height: 0,
  picnum: 0,
  lightlevel: 0,
  minx: 0,
  maxx: 0,
  top: new Uint8Array(SCREENWIDTH + 2),
  bottom: new Uint8Array(SCREENWIDTH + 2),
}));

// C: visplane_t* lastvisplane; -> integer index (points one past the last used).
// Module-level index, exposed read-only via getLastvisplane() (the "lastvisplane
// getter"), matching the getNewend() convention in r_bsp.js.
let lastvisplane = 0;

// port of r_plane.c: read-only accessor for the module-level `lastvisplane` index.
export function getLastvisplane() {
  return lastvisplane;
}

// C: short openings[MAXOPENINGS]; and short* lastopening -> S.lastopening (index).
export const openings = new Int16Array(MAXOPENINGS);

// C: short floorclip[SCREENWIDTH]; short ceilingclip[SCREENWIDTH];
export const floorclip = new Int16Array(SCREENWIDTH);
export const ceilingclip = new Int16Array(SCREENWIDTH);

// C: fixed_t basexscale; fixed_t baseyscale; (set by R_ClearPlanes, read by
// R_MapPlane in M7).
export let basexscale = 0;
export let baseyscale = 0;

// C: fixed_t cachedheight[SCREENHEIGHT]; (memset in R_ClearPlanes, read/written by
// R_MapPlane in M7).
export const cachedheight = new Int32Array(SCREENHEIGHT);

// C: int spanstart[SCREENHEIGHT]; int spanstop[SCREENHEIGHT];
// spanstart holds the start of a plane span (initialized to 0 at start).
// NOTE: C declares spanstop but never uses it in r_plane.c; kept for fidelity.
export const spanstart = new Int32Array(SCREENHEIGHT);
export const spanstop = new Int32Array(SCREENHEIGHT);

// C: fixed_t cacheddistance[SCREENHEIGHT]; fixed_t cachedxstep[SCREENHEIGHT];
// fixed_t cachedystep[SCREENHEIGHT]; — per-row texture-mapping cache (R_MapPlane).
export const cacheddistance = new Int32Array(SCREENHEIGHT);
export const cachedxstep = new Int32Array(SCREENHEIGHT);
export const cachedystep = new Int32Array(SCREENHEIGHT);

// C: fixed_t planeheight; written by R_DrawPlanes, read by R_MapPlane (same
// file -> module-level per §6).
export let planeheight = 0;

// C: lighttable_t** planezlight; = zlight[light] (a row of integer colormaps
// offsets, M6e). Written by R_DrawPlanes, read by R_MapPlane (same file).
export let planezlight = null;

// C: planefunction_t floorfunc, ceilingfunc; declared in r_plane.c but never
// assigned or called anywhere in the file (dead globals in vanilla). Ported
// for fidelity.
export let floorfunc = null;
export let ceilingfunc = null;

// port of r_plane.c R_InitPlanes
// Only at game startup. The entire C body is a no-op ("Doh!").
export function R_InitPlanes() {}

// port of r_plane.c R_ClearPlanes
// At beginning of frame: reset the per-column clip lists, the visplane/opening
// cursors, the cached texture heights, and the left-to-right mapping scales.
export function R_ClearPlanes() {
  let i;
  let angle;

  // opening / clipping determination
  for (i = 0; i < viewwidth; i++) {
    floorclip[i] = viewheight;
    ceilingclip[i] = -1;
  }

  // C: lastvisplane = visplanes; lastopening = openings; -> index 0.
  lastvisplane = 0;
  S.lastopening = 0;

  // texture calculation
  cachedheight.fill(0); // C: memset(cachedheight, 0, sizeof(cachedheight));

  // left to right mapping
  // C: angle = (viewangle-ANG90)>>ANGLETOFINESHIFT; angle_t unsigned wrap + logical shift.
  angle = ((S.viewangle - ANG90) >>> 0) >>> ANGLETOFINESHIFT;

  // scale will be unit scale at SCREENWIDTH/2 distance
  basexscale = FixedDiv(finecosine[angle], centerxfrac);
  baseyscale = -FixedDiv(finesine[angle], centerxfrac);
}

// port of r_plane.c R_FindPlane
// Returns the visplane matching (height, picnum, lightlevel), or allocates a new
// one. All sky flats map together (height/lightlevel forced to 0).
export function R_FindPlane(height, picnum, lightlevel) {
  let check;

  if (picnum === skyflatnum) {
    height = 0; // all skys map together
    lightlevel = 0;
  }

  for (check = 0; check < lastvisplane; check++) {
    if (
      height === visplanes[check].height &&
      picnum === visplanes[check].picnum &&
      lightlevel === visplanes[check].lightlevel
    ) {
      break;
    }
  }

  if (check < lastvisplane) return visplanes[check];

  if (lastvisplane === MAXVISPLANES) {
    // C: I_Error("R_FindPlane: no more visplanes"); §8: throw
    // `new Error('<NAME> overflow')` instead of crashing.
    throw new Error('MAXVISPLANES overflow');
  }

  // C: lastvisplane++; check now points at the newly-used plane (check == lastvisplane).
  const pl = visplanes[check];
  lastvisplane++;

  pl.height = height;
  pl.picnum = picnum;
  pl.lightlevel = lightlevel;
  pl.minx = SCREENWIDTH;
  pl.maxx = -1;
  pl.top.fill(0xff); // C: memset(check->top, 0xff, sizeof(check->top));

  return pl;
}

// port of r_plane.c R_CheckPlane
// Extends visplane `pl` to cover [start, stop]. If the range is already covered
// (all top[] bytes are 0xff) the same plane is returned with widened minx/maxx;
// otherwise a new visplane is allocated from the lastvisplane cursor.
export function R_CheckPlane(pl, start, stop) {
  let intrl;
  let intrh;
  let unionl;
  let unionh;
  let x;

  if (start < pl.minx) {
    intrl = pl.minx;
    unionl = start;
  } else {
    unionl = pl.minx;
    intrl = start;
  }

  if (stop > pl.maxx) {
    intrh = pl.maxx;
    unionh = stop;
  } else {
    unionh = pl.maxx;
    intrh = stop;
  }

  // C index x maps to top[x + 1] (pad byte at [0]).
  for (x = intrl; x <= intrh; x++) {
    if (pl.top[x + 1] !== 0xff) break;
  }

  if (x > intrh) {
    pl.minx = unionl;
    pl.maxx = unionh;

    // use the same one
    return pl;
  }

  // make a new visplane
  // C: lastvisplane->height = pl->height; (etc.) then pl = lastvisplane++;
  const idx = lastvisplane;
  visplanes[idx].height = pl.height;
  visplanes[idx].picnum = pl.picnum;
  visplanes[idx].lightlevel = pl.lightlevel;

  const result = visplanes[idx];
  lastvisplane++;
  result.minx = start;
  result.maxx = stop;
  result.top.fill(0xff); // C: memset(pl->top, 0xff, sizeof(pl->top));

  return result;
}

// port of r_plane.c R_MapPlane
// BASIC PRIMITIVE: maps one horizontal span [x1, x2] of row y of a
// floor/ceiling plane into the ds_* globals and draws it with spanfunc
// (R_DrawSpan). Uses the per-row cache (cachedheight/cacheddistance/
// cachedxstep/cachedystep) and z-lighting (planezlight) or the fixed colormap.
export function R_MapPlane(y, x1, x2) {
  let angle;
  let distance;
  let length;
  let index;

  // NOTE: C's #ifdef RANGECHECK bounds check is compile-time disabled in
  // vanilla releases; omitted (as in the M6 ports).

  if (planeheight !== cachedheight[y]) {
    cachedheight[y] = planeheight;
    distance = cacheddistance[y] = FixedMul(planeheight, yslope[y]);
    S.ds_xstep = cachedxstep[y] = FixedMul(distance, basexscale);
    S.ds_ystep = cachedystep[y] = FixedMul(distance, baseyscale);
  } else {
    distance = cacheddistance[y];
    S.ds_xstep = cachedxstep[y];
    S.ds_ystep = cachedystep[y];
  }

  length = FixedMul(distance, distscale[x1]);
  // angle_t: (viewangle + xtoviewangle[x1]) wraps unsigned, >> is logical (§2).
  angle = ((S.viewangle + xtoviewangle[x1]) >>> 0) >>> ANGLETOFINESHIFT;
  // fixed_t accumulation wraps at int32 (§2).
  S.ds_xfrac = (S.viewx + FixedMul(finecosine[angle], length)) | 0;
  S.ds_yfrac = (-S.viewy - FixedMul(finesine[angle], length)) | 0;

  if (S.fixedcolormap) {
    // C: ds_colormap = fixedcolormap; (integer colormaps offset, §10)
    S.ds_colormapOfs = S.fixedcolormap;
  } else {
    // C: unsigned index = distance >> LIGHTZSHIFT; a negative distance wraps to
    // a huge unsigned value and is clamped, so normalize with >>> 0 (§2).
    index = (distance >> LIGHTZSHIFT) >>> 0;
    if (index >= MAXLIGHTZ) index = MAXLIGHTZ - 1;
    // C: ds_colormap = planezlight[index]; (integer colormaps offset, M6e)
    S.ds_colormapOfs = planezlight[index];
  }

  S.ds_y = y;
  S.ds_x1 = x1;
  S.ds_x2 = x2;

  // high or low detail
  spanfunc();
}

// port of r_plane.c R_MakeSpans
// Splits the visplane row range between two adjacent columns into spans and
// maps each one. t1/b1 and t2/b2 are the top/bottom clip values of columns
// x-1 and x (already pad-offset by the caller).
export function R_MakeSpans(x, t1, b1, t2, b2) {
  while (t1 < t2 && t1 <= b1) {
    R_MapPlane(t1, spanstart[t1], x - 1);
    t1++;
  }
  while (b1 > b2 && b1 >= t1) {
    R_MapPlane(b1, spanstart[b1], x - 1);
    b1--;
  }

  while (t2 < t1 && t2 <= b2) {
    spanstart[t2] = x;
    t2++;
  }
  while (b2 > b1 && b2 >= t2) {
    spanstart[b2] = x;
    b2--;
  }
}

// port of r_plane.c R_DrawPlanes
// At the end of each frame: draws every visplane. Sky flats (picnum ==
// skyflatnum) are drawn full bright (colormaps[0]) with the sky texture column
// via colfunc (R_DrawColumn); regular flats are drawn via R_MakeSpans ->
// R_MapPlane -> spanfunc (R_DrawSpan).
export function R_DrawPlanes() {
  let pl;
  let light;
  let x;
  let stop;
  let angle;

  // NOTE: C's #ifdef RANGECHECK overflow checks (drawsegs/visplane/opening) are
  // compile-time disabled in vanilla releases; the runtime visplane overflow
  // check lives in R_FindPlane (§8).

  for (let check = 0; check < lastvisplane; check++) {
    pl = visplanes[check];

    if (pl.minx > pl.maxx) continue;

    // sky flat
    if (pl.picnum === skyflatnum) {
      // C: dc_iscale = pspriteiscale>>detailshift;
      S.dc_iscale = pspriteiscale >> detailshift;

      // Sky is allways drawn full bright, i.e. colormaps[0] is used.
      // Because of this hack, sky is not affected by INVUL inverse mapping.
      // C: dc_colormap = colormaps; -> base of the COLORMAP lump = offset 0 (§10).
      S.dc_colormapOfs = 0;
      S.dc_texturemid = skytexturemid;

      for (x = pl.minx; x <= pl.maxx; x++) {
        // C index x -> port [x + 1] (pad offset, M6g).
        S.dc_yl = pl.top[x + 1];
        S.dc_yh = pl.bottom[x + 1];

        if (S.dc_yl <= S.dc_yh) {
          // angle_t: (viewangle + xtoviewangle[x]) wraps unsigned, logical shift.
          angle = ((S.viewangle + xtoviewangle[x]) >>> 0) >>> ANGLETOSKYSHIFT;
          S.dc_x = x;
          // C: dc_source = R_GetColumn(skytexture, angle); -> (buffer, offset)
          // pair (§5), plus the §9.4 positive-modulo wrap height.
          S.dc_source = texturepixels[skytexture];
          S.dc_sourceOfs = R_GetColumn(skytexture, angle);
          S.dc_sourceHeight = textureheight[skytexture] >> FRACBITS;
          // M8c: colfunc moved to S (§6).
          S.colfunc();
        }
      }
      continue;
    }

    // regular flat
    // C: ds_source = W_CacheLumpNum(firstflat + flattranslation[pl->picnum],
    // PU_STATIC); -> flat lump as a Uint8Array (§5: no z_zone tag, R12).
    S.ds_source = W_CacheLumpNum((firstflat + flattranslation[pl.picnum]) | 0);

    // C: planeheight = abs(pl->height-viewz);
    planeheight = Math.abs((pl.height - S.viewz) | 0);
    // C: light = (pl->lightlevel >> LIGHTSEGSHIFT)+extralight; clamped.
    light = (pl.lightlevel >> LIGHTSEGSHIFT) + S.extralight;
    if (light >= LIGHTLEVELS) light = LIGHTLEVELS - 1;
    if (light < 0) light = 0;
    // C: planezlight = zlight[light]; (row of integer colormaps offsets, M6e)
    planezlight = zlight[light];

    // C: pl->top[pl->maxx+1] = 0xff; pl->top[pl->minx-1] = 0xff;
    // (pad bytes absorb the C top[-1]/top[SCREENWIDTH] accesses; M6g)
    pl.top[pl.maxx + 2] = 0xff;
    pl.top[pl.minx] = 0xff;

    stop = pl.maxx + 1;

    for (x = pl.minx; x <= stop; x++) {
      // C: R_MakeSpans(x, pl->top[x-1], pl->bottom[x-1], pl->top[x],
      // pl->bottom[x]); with the [x+1] pad offset.
      R_MakeSpans(x, pl.top[x], pl.bottom[x], pl.top[x + 1], pl.bottom[x + 1]);
    }

    // C: Z_ChangeTag(ds_source, PU_CACHE); -> no z_zone (R12), no-op.
  }
}