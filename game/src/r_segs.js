// port of r_segs.c
//
// M6f: R_ClearClipSegs / R_ClearDrawSegs moved to r_bsp.js (they are r_bsp.c
// functions, mis-filed here in M6d).
// M6i: the globals (lines 30-100) and R_RenderSegLoop (lines 203-374).
// R_RenderMaskedSegRange (lines 103-202) is M8; R_StoreWallRange
// (lines 375-746) is M6j/M6k.

import { S } from './doomstat.js';
import {
  xtoviewangle,
  viewheight,
  centeryfrac,
  scalelight,
  R_ScaleFromGlobalAngle,
  R_PointToDist,
} from './r_main.js';
import { MAXDRAWSEGS, drawsegs } from './r_bsp.js';
import { floorclip, ceilingclip, openings, R_CheckPlane } from './r_plane.js';
import {
  texturepixels,
  textureopaque,
  textureheight,
  texturetranslation,
  R_GetColumn,
} from './r_data.js';
import {
  screenheightarray,
  negonearray,
  R_DrawMaskedColumn,
  getSpryscale,
  setSpryscale,
  setSprtopscreen,
} from './r_things.js';
import { ML_MAPPED, ML_DONTPEGTOP, ML_DONTPEGBOTTOM } from './p_setup.js';
import { skyflatnum } from './r_sky.js';
import { finetangent, finesine } from './gen/tables.js';
import { FRACBITS, FixedMul, MAXINT, MININT } from './m_fixed.js';
import { ANG90, ANG180, ANGLETOFINESHIFT } from './tables.js';

// r_main.h constants used by the light table lookup.
const MAXLIGHTSCALE = 48;
const LIGHTSCALESHIFT = 12;
const LIGHTSEGSHIFT = 4;
const LIGHTLEVELS = 16;

// r_defs.h silhouette constants (set by R_StoreWallRange on drawsegs;
// M8's R_DrawMasked will read them).
const SIL_NONE = 0;
const SIL_BOTTOM = 1;
const SIL_TOP = 2;
const SIL_BOTH = 3;

// r_segs.c constants (lines 203-204).
const HEIGHTBITS = 12;
const HEIGHTUNIT = 1 << HEIGHTBITS;

// doomdef.h: MAXSHORT marks a consumed masked texture column (M8e).
const MAXSHORT = 32767;

// ============================================================================
// r_segs.c globals (lines 30-100)
// ============================================================================
// Globals written and read only inside r_segs.c are module-level lets
// (03-PORTING-RULES §6). Globals that cross files live in S: rw_normalangle,
// rw_distance and rw_angle1 (written here, read by r_main.c / r_bsp.c),
// walllights (allocated by r_main.c in M9) and the dc_* column state
// (read by r_draw.c).

// True if any of the segs textures might be visible.
let segtextured = 0;

// False if the back side is the same plane.
let markfloor = 0;
let markceiling = 0;

let maskedtexture = 0;
let toptexture = 0;
let bottomtexture = 0;
let midtexture = 0;

// C: angle_t rw_normalangle; int rw_angle1; -> S.rw_normalangle / S.rw_angle1.

//
// regular wall
//
let rw_x = 0;
let rw_stopx = 0;
let rw_centerangle = 0; // angle_t (uint32 BAM)
let rw_offset = 0; // fixed_t
// C: fixed_t rw_distance; -> S.rw_distance (read by R_ScaleFromGlobalAngle).
let rw_scale = 0; // fixed_t
let rw_scalestep = 0; // fixed_t
let rw_midtexturemid = 0; // fixed_t
let rw_toptexturemid = 0; // fixed_t
let rw_bottomtexturemid = 0; // fixed_t

let worldtop = 0;
let worldbottom = 0;
let worldhigh = 0;
let worldlow = 0;

let pixhigh = 0; // fixed_t
let pixlow = 0; // fixed_t
let pixhighstep = 0; // fixed_t
let pixlowstep = 0; // fixed_t

let topfrac = 0; // fixed_t
let topstep = 0; // fixed_t

let bottomfrac = 0; // fixed_t
let bottomstep = 0; // fixed_t

// C: lighttable_t** walllights; -> S.walllights (allocated in M9).

// C: short* maskedtexturecol — points at the current drawseg's masked texture
// column buffer (drawsegs[S.ds_p].maskedtexturecol). Stored as an
// (array, offset) pair (§5); NULL is null. Written by R_StoreWallRange (M6k).
let maskedtexturecol = null;
let maskedtexturecolOfs = 0;

// Rebuild a C-shaped post cache for one masked texture column (§9 adaptation).
//
// C stores every texture column as a post chain (column_t: topdelta, length,
// pixel bytes, 0xff terminator); R_GetColumn returns a pointer into that cache
// and R_RenderMaskedSegRange recovers the post start with the -3. This port
// stores textures as flat column-major raw pixels + an opacity mask
// (03-PORTING-RULES §9), so there is no post chain to point at and the -3
// would read raw pixels as post headers (the walk never terminates).
//
// The opaque runs of a column are exactly the posts C would have: R_DrawColumnInCache
// (r_data.c) writes each patch post at position = originy + topdelta, which is
// the same run structure textureopaque records. So the post cache is rebuilt
// here from texturepixels + textureopaque — one post per opaque run, split at
// the 255-byte post-length limit (post length is a byte in C), terminated by
// 0xff — and handed to R_DrawMaskedColumn unchanged.
let maskedPostBuf = null; // scratch Uint8Array, grown on demand

function buildMaskedColumnPost(texnum, colOfs, height) {
  // Worst case: alternating opaque/transparent -> height/2 posts of length 1
  // (5 bytes each) plus the 0xff terminator.
  if (maskedPostBuf === null || maskedPostBuf.length < height * 3 + 8) {
    maskedPostBuf = new Uint8Array(height * 3 + 8);
  }
  const buf = maskedPostBuf;
  const opaque = textureopaque[texnum];
  const pixels = texturepixels[texnum];
  let out = 0;
  let y = 0;
  while (y < height) {
    if (opaque[colOfs + y]) {
      const start = y;
      while (y < height && opaque[colOfs + y]) y++;
      // Emit the run as posts of at most 255 pixels.
      let runStart = start;
      while (runStart < y) {
        const length = Math.min(y - runStart, 255);
        buf[out] = runStart; // topdelta
        buf[out + 1] = length; // length
        buf[out + 2] = 0; // pad: R_DrawMaskedColumn reads pixels at +3
        for (let i = 0; i < length; i++) {
          buf[out + 3 + i] = pixels[colOfs + runStart + i];
        }
        out += length + 4;
        runStart += length;
      }
    } else {
      y++;
    }
  }
  buf[out] = 0xff; // terminator
  return buf;
}

// port of r_segs.c R_RenderMaskedSegRange (lines 103-202).
// Draws the masked mid texture of a two-sided line over the x1..x2 range,
// using the per-column texturecolumn values R_StoreWallRange saved in
// openings (ds->maskedtexturecol). Sets the mfloorclip / mceilingclip state
// (C lines 140-141) that R_DrawMaskedColumn clamps against, and the
// spryscale / sprtopscreen state that lives in r_things.js.
export function R_RenderMaskedSegRange(ds, x1, x2) {
  let index;
  let texnum;
  let lightnum;

  // Calculate light table.
  // Use different light tables
  //   for horizontal / vertical / diagonal. Diagonal?
  // OPTIMIZE: get rid of LIGHTSEGSHIFT globally
  // C: curline = ds->curline; frontsector = curline->frontsector;
  // backsector = curline->backsector; -> S (moved to S in M6j, §6).
  S.curline = ds.curline;
  S.frontsector = ds.curline.frontsector;
  S.backsector = ds.curline.backsector;
  texnum = texturetranslation[ds.curline.sidedef.midtexture];

  lightnum = ((S.frontsector.lightlevel >> LIGHTSEGSHIFT) + S.extralight) | 0;

  if (ds.curline.v1.y === ds.curline.v2.y) lightnum--;
  else if (ds.curline.v1.x === ds.curline.v2.x) lightnum++;

  if (lightnum < 0) S.walllights = scalelight[0];
  else if (lightnum >= LIGHTLEVELS) S.walllights = scalelight[LIGHTLEVELS - 1];
  else S.walllights = scalelight[lightnum];

  // C: maskedtexturecol = ds->maskedtexturecol; -> (array, offset) pair (§5).
  maskedtexturecol = ds.maskedtexturecol;
  maskedtexturecolOfs = ds.maskedtexturecolOfs;

  rw_scalestep = ds.scalestep;
  // C: spryscale = ds->scale1 + (x1 - ds->x1)*rw_scalestep; spryscale is a
  // module-level let in r_things.js (R_DrawVisSprite writes it,
  // R_DrawMaskedColumn reads it), so it is set through the setter (§6).
  setSpryscale((ds.scale1 + (x1 - ds.x1) * rw_scalestep) | 0);
  // C lines 140-141: mfloorclip = ds->sprbottomclip; mceilingclip =
  // ds->sprtopclip; cross-file state lives in S as (array, offset) pairs (§5).
  S.mfloorclip = ds.sprbottomclip;
  S.mfloorclipOfs = ds.sprbottomclipOfs;
  S.mceilingclip = ds.sprtopclip;
  S.mceilingclipOfs = ds.sprtopclipOfs;

  // find positioning
  if (ds.curline.linedef.flags & ML_DONTPEGBOTTOM) {
    S.dc_texturemid =
      S.frontsector.floorheight > S.backsector.floorheight
        ? S.frontsector.floorheight
        : S.backsector.floorheight;
    S.dc_texturemid = (S.dc_texturemid + textureheight[texnum] - S.viewz) | 0;
  } else {
    S.dc_texturemid =
      S.frontsector.ceilingheight < S.backsector.ceilingheight
        ? S.frontsector.ceilingheight
        : S.backsector.ceilingheight;
    S.dc_texturemid = (S.dc_texturemid - S.viewz) | 0;
  }
  S.dc_texturemid = (S.dc_texturemid + ds.curline.sidedef.rowoffset) | 0;

  // C: if (fixedcolormap) dc_colormap = fixedcolormap; -> S.fixedcolormap is
  // an integer offset into colormaps with 0 meaning "none" (M6e convention).
  if (S.fixedcolormap) S.dc_colormapOfs = S.fixedcolormap;

  // §9.4: R_DrawColumn wraps the texture row with a modulo by dc_sourceHeight
  // (C uses a fixed &127). The masked mid texture is the column source here,
  // so set its height (R_RenderSegLoop does the same for the wall tiers).
  S.dc_sourceHeight = textureheight[texnum] >> FRACBITS;

  // draw the columns
  for (S.dc_x = x1; S.dc_x <= x2; S.dc_x++) {
    // calculate lighting
    if (maskedtexturecol[maskedtexturecolOfs + S.dc_x] !== MAXSHORT) {
      if (!S.fixedcolormap) {
        index = getSpryscale() >> LIGHTSCALESHIFT;

        if (index >= MAXLIGHTSCALE) index = MAXLIGHTSCALE - 1;

        // C: dc_colormap = walllights[index]; -> integer offset (§10).
        S.dc_colormapOfs = S.walllights[index];
      }

      // C: sprtopscreen = centeryfrac - FixedMul(dc_texturemid, spryscale);
      setSprtopscreen((centeryfrac - FixedMul(S.dc_texturemid, getSpryscale())) | 0);
      // C: dc_iscale = 0xffffffffu / (unsigned)spryscale; unsigned division
      // assigned to an int -> wrap to int32 (same as R_RenderSegLoop).
      S.dc_iscale = (0xffffffff / getSpryscale()) | 0;

      // draw the texture
      // C: col = (column_t*)((byte*)R_GetColumn(texnum,maskedtexturecol[dc_x])
      // - 3); R_DrawMaskedColumn (col);
      // §9: R_GetColumn returns an offset into the flat texturepixels[texnum]
      // (raw pixels, no post chain), so the C post pointer is rebuilt for this
      // column from texturepixels + textureopaque (buildMaskedColumnPost) and
      // passed to R_DrawMaskedColumn at offset 0.
      const colOfs = R_GetColumn(texnum, maskedtexturecol[maskedtexturecolOfs + S.dc_x]);
      R_DrawMaskedColumn(
        buildMaskedColumnPost(texnum, colOfs, textureheight[texnum] >> FRACBITS),
        0
      );
      maskedtexturecol[maskedtexturecolOfs + S.dc_x] = MAXSHORT;
    }
    setSpryscale((getSpryscale() + rw_scalestep) | 0);
  }
}

// port of r_segs.c R_RenderSegLoop (lines 203-374)
// Draws one column at a time of the current wall segment: marks the floor /
// ceiling visplane areas, computes the texture column and lighting for
// textured segs, then draws the wall tiers (single-sided mid texture, or the
// top/bottom two-sided textures) through colfunc().
export function R_RenderSegLoop() {
  let angle;
  let index;
  let yl;
  let yh;
  let mid;
  let texturecolumn;
  let top;
  let bottom;

  //texturecolumn = 0;				// shut up compiler warning

  for (; rw_x < rw_stopx; rw_x++) {
    // mark floor / ceiling areas
    yl = ((topfrac + HEIGHTUNIT - 1) >> HEIGHTBITS) | 0;

    // no space above wall?
    if (yl < ceilingclip[rw_x] + 1) yl = ceilingclip[rw_x] + 1;

    if (markceiling) {
      top = ceilingclip[rw_x] + 1;
      bottom = yl - 1;

      if (bottom >= floorclip[rw_x]) bottom = floorclip[rw_x] - 1;

      if (top <= bottom) {
        // C: ceilingplane->top[rw_x] = top; visplane top/bottom are stored at
        // [x+1] so the C pads top[-1]/top[SCREENWIDTH] stay reachable (§5).
        S.ceilingplane.top[rw_x + 1] = top;
        S.ceilingplane.bottom[rw_x + 1] = bottom;
      }
    }

    yh = (bottomfrac >> HEIGHTBITS) | 0;

    if (yh >= floorclip[rw_x]) yh = floorclip[rw_x] - 1;

    if (markfloor) {
      top = yh + 1;
      bottom = floorclip[rw_x] - 1;
      if (top <= ceilingclip[rw_x]) top = ceilingclip[rw_x] + 1;
      if (top <= bottom) {
        S.floorplane.top[rw_x + 1] = top;
        S.floorplane.bottom[rw_x + 1] = bottom;
      }
    }

    // texturecolumn and lighting are independent of wall tiers
    if (segtextured) {
      // calculate texture offset
      // C: angle = (rw_centerangle + xtoviewangle[rw_x])>>ANGLETOFINESHIFT;
      // angle_t unsigned wrap + logical shift.
      angle = ((rw_centerangle + xtoviewangle[rw_x]) >>> 0) >>> ANGLETOFINESHIFT;
      texturecolumn = (rw_offset - FixedMul(finetangent[angle], S.rw_distance)) | 0;
      texturecolumn >>= FRACBITS;
      // calculate lighting
      index = rw_scale >> LIGHTSCALESHIFT;

      if (index >= MAXLIGHTSCALE) index = MAXLIGHTSCALE - 1;

      // C: dc_colormap = walllights[index]; -> integer offset into colormaps.
      S.dc_colormapOfs = S.walllights[index];
      S.dc_x = rw_x;
      // C: dc_iscale = 0xffffffffu / (unsigned)rw_scale; unsigned division,
      // assigned to an int -> wrap to int32.
      S.dc_iscale = (0xffffffff / rw_scale) | 0;
    }

    // draw the wall tiers
    if (midtexture) {
      // single sided line
      S.dc_yl = yl;
      S.dc_yh = yh;
      S.dc_texturemid = rw_midtexturemid;
      // C: dc_source = R_GetColumn(midtexture, texturecolumn); -> the
      // (Uint8Array, offset) pair (§5) plus the pixel height for §9.4.
      S.dc_source = texturepixels[midtexture];
      S.dc_sourceOfs = R_GetColumn(midtexture, texturecolumn);
      S.dc_sourceHeight = textureheight[midtexture] >> FRACBITS;
      // M8c: colfunc moved to S (§6).
      S.colfunc();
      ceilingclip[rw_x] = viewheight;
      floorclip[rw_x] = -1;
    } else {
      // two sided line
      if (toptexture) {
        // top wall
        mid = pixhigh >> HEIGHTBITS;
        pixhigh = (pixhigh + pixhighstep) | 0;

        if (mid >= floorclip[rw_x]) mid = floorclip[rw_x] - 1;

        if (mid >= yl) {
          S.dc_yl = yl;
          S.dc_yh = mid;
          S.dc_texturemid = rw_toptexturemid;
          S.dc_source = texturepixels[toptexture];
          S.dc_sourceOfs = R_GetColumn(toptexture, texturecolumn);
          S.dc_sourceHeight = textureheight[toptexture] >> FRACBITS;
          // M8c: colfunc moved to S (§6).
          S.colfunc();
          ceilingclip[rw_x] = mid;
        } else ceilingclip[rw_x] = yl - 1;
      } else {
        // no top wall
        if (markceiling) ceilingclip[rw_x] = yl - 1;
      }

      if (bottomtexture) {
        // bottom wall
        mid = ((pixlow + HEIGHTUNIT - 1) >> HEIGHTBITS) | 0;
        pixlow = (pixlow + pixlowstep) | 0;

        // no space above wall?
        if (mid <= ceilingclip[rw_x]) mid = ceilingclip[rw_x] + 1;

        if (mid <= yh) {
          S.dc_yl = mid;
          S.dc_yh = yh;
          S.dc_texturemid = rw_bottomtexturemid;
          S.dc_source = texturepixels[bottomtexture];
          S.dc_sourceOfs = R_GetColumn(bottomtexture, texturecolumn);
          S.dc_sourceHeight = textureheight[bottomtexture] >> FRACBITS;
          // M8c: colfunc moved to S (§6).
          S.colfunc();
          floorclip[rw_x] = mid;
        } else floorclip[rw_x] = yh + 1;
      } else {
        // no bottom wall
        if (markfloor) floorclip[rw_x] = yh + 1;
      }

      if (maskedtexture) {
        // save texturecol
        //  for backdrawing of masked mid texture
        maskedtexturecol[maskedtexturecolOfs + rw_x] = texturecolumn;
      }
    }

    rw_scale = (rw_scale + rw_scalestep) | 0;
    topfrac = (topfrac + topstep) | 0;
    bottomfrac = (bottomfrac + bottomstep) | 0;
  }
}

// port of r_segs.c R_StoreWallRange (lines 375-746)
// A wall segment will be drawn between start and stop pixels (inclusive).
// M6j ports lines 375-605: the overflow check, the distance, the scale and
// the texture boundaries. M6k ports lines 606-746: the masked texture tables,
// rw_offset, the light table, the plane checks, the texture edge steps, the
// R_RenderSegLoop call, the sprite clip info and ds_p++.
export function R_StoreWallRange(start, stop) {
  let hyp;
  let sineval;
  let distangle;
  let offsetangle;
  let vtop;
  let lightnum;

  // don't overflow and crash
  // C: if (ds_p == &drawsegs[MAXDRAWSEGS]) return; ds_p is an index (§6).
  if (S.ds_p >= MAXDRAWSEGS) return;

  // C: #ifdef RANGECHECK bounds check is not enabled upstream.

  S.sidedef = S.curline.sidedef;
  S.linedef = S.curline.linedef;

  // mark the segment as visible for auto map
  S.linedef.flags |= ML_MAPPED;

  // calculate rw_distance for scale calculation
  // C: rw_normalangle = curline->angle + ANG90; angle_t unsigned wrap.
  S.rw_normalangle = (S.curline.angle + ANG90) >>> 0;
  // C: offsetangle = abs(rw_normalangle-rw_angle1); the unsigned angle_t
  // difference is reinterpreted as int (| 0 = ToInt32 wrap) then abs(),
  // matching C's abs() on the wrapped difference.
  offsetangle = Math.abs((S.rw_normalangle - S.rw_angle1) | 0);

  if (offsetangle > ANG90) offsetangle = ANG90;

  distangle = (ANG90 - offsetangle) >>> 0;
  hyp = R_PointToDist(S.curline.v1.x, S.curline.v1.y);
  sineval = finesine[distangle >>> ANGLETOFINESHIFT];
  S.rw_distance = FixedMul(hyp, sineval);

  const ds = drawsegs[S.ds_p]; // C: ds_p->...
  ds.x1 = rw_x = start;
  ds.x2 = stop;
  ds.curline = S.curline;
  rw_stopx = stop + 1;

  // calculate scale at both ends and step
  // C: viewangle + xtoviewangle[start] is angle_t unsigned wrap.
  ds.scale1 = rw_scale = R_ScaleFromGlobalAngle((S.viewangle + xtoviewangle[start]) >>> 0);

  if (stop > start) {
    ds.scale2 = R_ScaleFromGlobalAngle((S.viewangle + xtoviewangle[stop]) >>> 0);
    // C: (ds_p->scale2 - rw_scale) / (stop-start) — int32 wrap on the
    // difference, then truncating integer division.
    ds.scalestep = rw_scalestep = (((ds.scale2 - rw_scale) | 0) / (stop - start)) | 0;
  } else {
    // UNUSED: try to fix the stretched line bug (C #if 0 block, skipped).
    ds.scale2 = ds.scale1;
  }

  // calculate texture boundaries
  //  and decide if floor / ceiling marks are needed
  worldtop = (S.frontsector.ceilingheight - S.viewz) | 0;
  worldbottom = (S.frontsector.floorheight - S.viewz) | 0;

  midtexture = toptexture = bottomtexture = maskedtexture = 0;
  ds.maskedtexturecol = null; // C: ds_p->maskedtexturecol = NULL;

  if (!S.backsector) {
    // single sided line
    midtexture = texturetranslation[S.sidedef.midtexture];
    // a single sided line is terminal, so it must mark ends
    markfloor = markceiling = 1;
    if (S.linedef.flags & ML_DONTPEGBOTTOM) {
      vtop = (S.frontsector.floorheight + textureheight[S.sidedef.midtexture]) | 0;
      // bottom of texture at bottom
      rw_midtexturemid = (vtop - S.viewz) | 0;
    } else {
      // top of texture at top
      rw_midtexturemid = worldtop;
    }
    rw_midtexturemid = (rw_midtexturemid + S.sidedef.rowoffset) | 0;

    ds.silhouette = SIL_BOTH;
    // C: ds_p->sprtopclip = screenheightarray; short* fields are
    // (array, offset) pairs (§5); these arrays start at offset 0.
    ds.sprtopclip = screenheightarray;
    ds.sprtopclipOfs = 0;
    ds.sprbottomclip = negonearray;
    ds.sprbottomclipOfs = 0;
    ds.bsilheight = MAXINT;
    ds.tsilheight = MININT;
  } else {
    // two sided line
    ds.sprtopclip = null;
    ds.sprbottomclip = null;
    ds.silhouette = 0;

    if (S.frontsector.floorheight > S.backsector.floorheight) {
      ds.silhouette = SIL_BOTTOM;
      ds.bsilheight = S.frontsector.floorheight;
    } else if (S.backsector.floorheight > S.viewz) {
      ds.silhouette = SIL_BOTTOM;
      ds.bsilheight = MAXINT;
      // ds.sprbottomclip = negonearray;
    }

    if (S.frontsector.ceilingheight < S.backsector.ceilingheight) {
      ds.silhouette |= SIL_TOP;
      ds.tsilheight = S.frontsector.ceilingheight;
    } else if (S.backsector.ceilingheight < S.viewz) {
      ds.silhouette |= SIL_TOP;
      ds.tsilheight = MININT;
      // ds.sprtopclip = screenheightarray;
    }

    if (S.backsector.ceilingheight <= S.frontsector.floorheight) {
      ds.sprbottomclip = negonearray;
      ds.sprbottomclipOfs = 0;
      ds.bsilheight = MAXINT;
      ds.silhouette |= SIL_BOTTOM;
    }

    if (S.backsector.floorheight >= S.frontsector.ceilingheight) {
      ds.sprtopclip = screenheightarray;
      ds.sprtopclipOfs = 0;
      ds.tsilheight = MININT;
      ds.silhouette |= SIL_TOP;
    }

    worldhigh = (S.backsector.ceilingheight - S.viewz) | 0;
    worldlow = (S.backsector.floorheight - S.viewz) | 0;

    // hack to allow height changes in outdoor areas
    if (S.frontsector.ceilingpic == skyflatnum && S.backsector.ceilingpic == skyflatnum) {
      worldtop = worldhigh;
    }

    if (
      worldlow != worldbottom ||
      S.backsector.floorpic != S.frontsector.floorpic ||
      S.backsector.lightlevel != S.frontsector.lightlevel
    ) {
      markfloor = 1;
    } else {
      // same plane on both sides
      markfloor = 0;
    }

    if (
      worldhigh != worldtop ||
      S.backsector.ceilingpic != S.frontsector.ceilingpic ||
      S.backsector.lightlevel != S.frontsector.lightlevel
    ) {
      markceiling = 1;
    } else {
      // same plane on both sides
      markceiling = 0;
    }

    if (
      S.backsector.ceilingheight <= S.frontsector.floorheight ||
      S.backsector.floorheight >= S.frontsector.ceilingheight
    ) {
      // closed door
      markceiling = markfloor = 1;
    }

    if (worldhigh < worldtop) {
      // top texture
      toptexture = texturetranslation[S.sidedef.toptexture];
      if (S.linedef.flags & ML_DONTPEGTOP) {
        // top of texture at top
        rw_toptexturemid = worldtop;
      } else {
        vtop = (S.backsector.ceilingheight + textureheight[S.sidedef.toptexture]) | 0;
        // bottom of texture
        rw_toptexturemid = (vtop - S.viewz) | 0;
      }
    }
    if (worldlow > worldbottom) {
      // bottom texture
      bottomtexture = texturetranslation[S.sidedef.bottomtexture];

      if (S.linedef.flags & ML_DONTPEGBOTTOM) {
        // bottom of texture at bottom
        // top of texture at top
        rw_bottomtexturemid = worldtop;
      } else {
        // top of texture at top
        rw_bottomtexturemid = worldlow;
      }
    }
    rw_toptexturemid = (rw_toptexturemid + S.sidedef.rowoffset) | 0;
    rw_bottomtexturemid = (rw_bottomtexturemid + S.sidedef.rowoffset) | 0;

    // allocate space for masked texture tables
    if (S.sidedef.midtexture) {
      // masked midtexture
      maskedtexture = 1;
      // C: ds_p->maskedtexturecol = maskedtexturecol = lastopening - rw_x;
      // lastopening is an index into openings (Int16Array), so the pointer
      // becomes an (array, offset) pair (§5).
      maskedtexturecol = openings;
      maskedtexturecolOfs = S.lastopening - rw_x;
      ds.maskedtexturecol = openings;
      ds.maskedtexturecolOfs = S.lastopening - rw_x;
      S.lastopening += rw_stopx - rw_x;
    }
  }

  // calculate rw_offset (only needed for textured lines)
  segtextured = midtexture | toptexture | bottomtexture | maskedtexture;

  if (segtextured) {
    // C: offsetangle = rw_normalangle-rw_angle1; angle_t unsigned wrap.
    offsetangle = (S.rw_normalangle - S.rw_angle1) >>> 0;

    // C: ANG180 is 0x80000000, an unsigned int in C, so `offsetangle > ANG180`
    // is an unsigned comparison; `-offsetangle` of an unsigned value wraps mod
    // 2^32, which in JS is (-offsetangle) >>> 0.
    if (offsetangle > ANG180) offsetangle = (-offsetangle) >>> 0;

    // C: ANG90 is 0x40000000, an int in C, and offsetangle is angle_t
    // (unsigned), so the int converts to unsigned; offsetangle is now in
    // [0, 0x80000000], so a plain JS comparison matches.
    if (offsetangle > ANG90) offsetangle = ANG90;

    // C: offsetangle >> ANGLETOFINESHIFT is a logical shift on angle_t.
    sineval = finesine[offsetangle >>> ANGLETOFINESHIFT];
    rw_offset = FixedMul(hyp, sineval);

    // C: rw_normalangle-rw_angle1 is the wrapped unsigned difference compared
    // against ANG180 (unsigned int).
    if (((S.rw_normalangle - S.rw_angle1) >>> 0) < ANG180) rw_offset = -rw_offset;

    // C: curline is a seg_t*, so curline->offset is the seg's texture offset.
    rw_offset = (rw_offset + S.sidedef.textureoffset + S.curline.offset) | 0;
    // C: angle_t arithmetic wraps.
    rw_centerangle = (ANG90 + S.viewangle - S.rw_normalangle) >>> 0;

    // calculate light table
    // use different light tables for horizontal / vertical / diagonal
    if (!S.fixedcolormap) {
      lightnum = ((S.frontsector.lightlevel >> LIGHTSEGSHIFT) + S.extralight) | 0;

      if (S.curline.v1.y === S.curline.v2.y) lightnum--;
      else if (S.curline.v1.x === S.curline.v2.x) lightnum++;

      // C: walllights = scalelight[lightnum]; scalelight[i] is an array of
      // integer offsets into colormaps (§10), so S.walllights is that array
      // and dc_colormapOfs = walllights[index] reads S.walllights[index].
      if (lightnum < 0) S.walllights = scalelight[0];
      else if (lightnum >= LIGHTLEVELS) S.walllights = scalelight[LIGHTLEVELS - 1];
      else S.walllights = scalelight[lightnum];
    }
  }

  // if a floor / ceiling plane is on the wrong side of the view plane, it is
  // definitely invisible and doesn't need to be marked.
  if (S.frontsector.floorheight >= S.viewz) {
    // above view plane
    markfloor = 0;
  }

  if (S.frontsector.ceilingheight <= S.viewz && S.frontsector.ceilingpic != skyflatnum) {
    // below view plane
    markceiling = 0;
  }

  // calculate incremental stepping values for texture edges
  worldtop >>= 4;
  worldbottom >>= 4;

  topstep = (-FixedMul(rw_scalestep, worldtop)) | 0;
  topfrac = ((centeryfrac >> 4) - FixedMul(worldtop, rw_scale)) | 0;

  bottomstep = (-FixedMul(rw_scalestep, worldbottom)) | 0;
  bottomfrac = ((centeryfrac >> 4) - FixedMul(worldbottom, rw_scale)) | 0;

  if (S.backsector) {
    worldhigh >>= 4;
    worldlow >>= 4;

    if (worldhigh < worldtop) {
      pixhigh = ((centeryfrac >> 4) - FixedMul(worldhigh, rw_scale)) | 0;
      pixhighstep = (-FixedMul(rw_scalestep, worldhigh)) | 0;
    }

    if (worldlow > worldbottom) {
      pixlow = ((centeryfrac >> 4) - FixedMul(worldlow, rw_scale)) | 0;
      pixlowstep = (-FixedMul(rw_scalestep, worldlow)) | 0;
    }
  }

  // render it
  if (markceiling) S.ceilingplane = R_CheckPlane(S.ceilingplane, rw_x, rw_stopx - 1);

  if (markfloor) S.floorplane = R_CheckPlane(S.floorplane, rw_x, rw_stopx - 1);

  R_RenderSegLoop();

  // save sprite clipping info
  // C: memcpy(lastopening, ceilingclip+start, 2*(rw_stopx-start)); lastopening
  // is an index into openings (Int16Array) and ceilingclip is an Int16Array,
  // so the memcpy becomes an element-wise copy (§5).
  if (((ds.silhouette & SIL_TOP) || maskedtexture) && !ds.sprtopclip) {
    const n = rw_stopx - start;
    for (let i = 0; i < n; i++) openings[S.lastopening + i] = ceilingclip[start + i];
    // C: ds_p->sprtopclip = lastopening - start;
    ds.sprtopclip = openings;
    ds.sprtopclipOfs = S.lastopening - start;
    S.lastopening += n;
  }

  if (((ds.silhouette & SIL_BOTTOM) || maskedtexture) && !ds.sprbottomclip) {
    const n = rw_stopx - start;
    for (let i = 0; i < n; i++) openings[S.lastopening + i] = floorclip[start + i];
    // C: ds_p->sprbottomclip = lastopening - start;
    ds.sprbottomclip = openings;
    ds.sprbottomclipOfs = S.lastopening - start;
    S.lastopening += n;
  }

  if (maskedtexture && !(ds.silhouette & SIL_TOP)) {
    ds.silhouette |= SIL_TOP;
    ds.tsilheight = MININT;
  }
  if (maskedtexture && !(ds.silhouette & SIL_BOTTOM)) {
    ds.silhouette |= SIL_BOTTOM;
    ds.bsilheight = MAXINT;
  }
  // C: ds_p++; ds_p is S.ds_p, an index into drawsegs (§6).
  S.ds_p++;
}