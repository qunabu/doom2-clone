// port of r_main.c
// M5: R_PointOnSide + R_PointInSubsector. M6a: point/angle math (R_PointToAngle,
// R_PointToAngle2, R_PointToDist, R_ScaleFromGlobalAngle). The rest of r_main.c
// (R_ClearClipSegs, R_DrawColumn/Span, R_InitTextureMapping, the view renderer)
// lands in M6b-M6d.

import { FRACBITS, FRACUNIT, FixedMul, FixedDiv } from './m_fixed.js';
import { numnodes, nodes, subsectors } from './p_setup.js';
import { S } from './doomstat.js';
import { tantoangle, finesine, finecosine, finetangent } from './gen/tables.js';
import {
  ANG90,
  ANG180,
  ANG270,
  ANGLETOFINESHIFT,
  FINEANGLES,
  DBITS,
  SlopeDiv,
} from './tables.js';
import { SCREENWIDTH, SCREENHEIGHT } from './i_video.js';
import { colormaps, R_InitData } from './r_data.js';
import { R_InitSkyMap } from './r_sky.js';
import { R_RenderBSPNode, R_ClearClipSegs, R_ClearDrawSegs } from './r_bsp.js';
import { R_InitPlanes, R_ClearPlanes, R_DrawPlanes } from './r_plane.js';
// M8g: R_DrawMasked lives in r_things.c in C (not r_draw.c), so it is imported
// from r_things.js here.
import { screenheightarray, R_ClearSprites, R_DrawMasked } from './r_things.js';
import {
  R_DrawColumn,
  R_DrawFuzzColumn,
  R_DrawTranslatedColumn,
  R_DrawSpan,
  R_DrawColumnLow,
  R_DrawSpanLow,
  R_InitBuffer,
  R_InitTranslationTables,
} from './r_draw.js';

// r_main.c globals written only by this file (03-PORTING-RULES §6). projection and
// detailshift are assigned by R_ExecuteSetViewSize / R_InitTextureMapping (M6b).
// M6f: rw_normalangle / rw_distance moved to S (doomstat.js) because r_segs.c
// (R_StoreWallRange) writes them and r_main.c (R_ScaleFromGlobalAngle) reads them.
export let projection = 0;
export let detailshift = 0;

// doomdata.h: NF_SUBSECTOR marks a leaf (subsector) node reference
export const NF_SUBSECTOR = 0x8000;

// --- r_main.c / doomdef.h constants (M6b) ---
const FIELDOFVIEW = 2048; // r_main.c: horizontal field of view used for texture mapping
const LIGHTSCALESHIFT = 12;
const LIGHTLEVELS = 16;
const MAXLIGHTSCALE = 48;
const MAXLIGHTZ = 128;
const LIGHTZSHIFT = 20;
const NUMCOLORMAPS = 32;
const DISTMAP = 2; // r_main.c: #define DISTMAP 2

// --- r_main.c view-size globals (M6b), written by R_ExecuteSetViewSize ---
export let viewwidth = 0;
export let viewheight = 0;
export let scaledviewwidth = 0;
export let centerx = 0;
export let centery = 0;
export let centerxfrac = 0; // fixed_t
export let centeryfrac = 0; // fixed_t
export let clipangle = 0; // angle_t (uint32 BAM)
export let pspritescale = 0; // fixed_t
export let pspriteiscale = 0; // fixed_t

// view-size tables. Element types follow 03-PORTING-RULES: int -> Int32Array,
// angle_t -> Uint32Array (logical >>> shifts), fixed_t -> Int32Array.
export const viewangletox = new Int32Array(FINEANGLES / 2); // int[FINEANGLES/2]
export const xtoviewangle = new Uint32Array(SCREENWIDTH + 1); // angle_t[SCREENWIDTH+1]
export const yslope = new Int32Array(SCREENHEIGHT); // fixed_t[SCREENHEIGHT]
export const distscale = new Int32Array(SCREENWIDTH); // fixed_t[SCREENWIDTH]

// Light tables. C stores `lighttable_t*` = `colormaps + level*256`; the JS
// equivalent is a 256-byte subarray view of r_data.js `colormaps` (set by
// R_InitColormaps). Built lazily in R_InitLightTables / R_ExecuteSetViewSize.
export const scalelight = Array.from({ length: LIGHTLEVELS }, () => new Array(MAXLIGHTSCALE));
export const zlight = Array.from({ length: LIGHTLEVELS }, () => new Array(MAXLIGHTZ));

// R_SetViewSize / R_ExecuteSetViewSize state
export let setsizeneeded = false;
export let setblocks = 0;
export let setdetail = 0;

// Draw-function pointers. M8c: colfunc / basecolfunc / fuzzcolfunc /
// transcolfunc moved to S (doomstat.js) because r_things.c (R_DrawVisSprite)
// also writes them and JS cannot assign imported bindings (§6). spanfunc is
// written only by R_ExecuteSetViewSize, so it stays a module-level let here.
// The bodies live in r_draw.c and land in M6c (column/buffer), M7 (span) and
// M8 (fuzz/translated); r_draw.js currently exports empty stubs so this
// assignment can run now.
export let spanfunc = null;

// port of r_main.c R_PointOnSide
// Returns 0 (front side) or 1 (back side) relative to the node's partition line.
export function R_PointOnSide(x, y, node) {
  let dx, dy, left, right;

  // C returns int 0/1; JS comparisons yield booleans, so coerce to 0/1 (the
  // result is used as an array index into node.children).
  if (!node.dx) {
    if (x <= node.x) return node.dy > 0 ? 1 : 0;
    return node.dy < 0 ? 1 : 0;
  }
  if (!node.dy) {
    if (y <= node.y) return node.dx < 0 ? 1 : 0;
    return node.dx > 0 ? 1 : 0;
  }

  dx = x - node.x;
  dy = y - node.y;

  // Try to quickly decide by looking at sign bits.
  if ((node.dy ^ node.dx ^ dx ^ dy) & 0x80000000) {
    if ((node.dy ^ dx) & 0x80000000) {
      // (left is negative)
      return 1;
    }
    return 0;
  }

  left = FixedMul(node.dy >> FRACBITS, dx);
  right = FixedMul(dy, node.dx >> FRACBITS);

  if (right < left) {
    // front side
    return 0;
  }
  // back side
  return 1;
}

// port of r_main.c R_PointOnSegSide (lines 214-273)
// Returns 0 (front side) or 1 (back side) relative to the seg's line.
// C's parameter is seg_t* line — drawseg_t.curline is a seg_t* (r_defs.h
// line 324), and R_DrawSprite (r_things.c line 888) passes it here.
export function R_PointOnSegSide(x, y, line) {
  let lx, ly, ldx, ldy, dx, dy, left, right;

  lx = line.v1.x;
  ly = line.v1.y;

  // C: fixed_t assignments wrap to int32.
  ldx = (line.v2.x - lx) | 0;
  ldy = (line.v2.y - ly) | 0;

  if (!ldx) {
    if (x <= lx) return ldy > 0 ? 1 : 0;
    return ldy < 0 ? 1 : 0;
  }
  if (!ldy) {
    if (y <= ly) return ldx < 0 ? 1 : 0;
    return ldx > 0 ? 1 : 0;
  }

  dx = (x - lx) | 0;
  dy = (y - ly) | 0;

  // Try to quickly decide by looking at sign bits.
  if ((ldy ^ ldx ^ dx ^ dy) & 0x80000000) {
    if ((ldy ^ dx) & 0x80000000) {
      // (left is negative)
      return 1;
    }
    return 0;
  }

  left = FixedMul(ldy >> FRACBITS, dx);
  right = FixedMul(dy, ldx >> FRACBITS);

  if (right < left) {
    // front side
    return 0;
  }
  // back side
  return 1;
}

// port of r_main.c R_PointInSubsector
// Walks the BSP tree from the root node down to the subsector containing (x,y).
export function R_PointInSubsector(x, y) {
  let nodenum;

  // single subsector is a special case
  if (!numnodes) return subsectors[0];

  nodenum = numnodes - 1;

  while (!(nodenum & NF_SUBSECTOR)) {
    const node = nodes[nodenum];
    const side = R_PointOnSide(x, y, node);
    nodenum = node.children[side];
  }

  return subsectors[nodenum & ~NF_SUBSECTOR];
}

// port of r_main.c R_PointToAngle
// Angle (angle_t, uint32 BAM) from the current view position (S.viewx/S.viewy) to
// (x,y), via the eight octants and the SlopeDiv/tantoangle lookup. Returns are
// angle_t, so each is wrapped with >>> 0 to match C's unsigned conversion (the
// octant-8 branch negates a table value, exactly like the C `-tantoangle[...]`).
export function R_PointToAngle(x, y) {
  x = (x - S.viewx) | 0;
  y = (y - S.viewy) | 0;

  if (!x && !y) return 0;

  if (x >= 0) {
    // x >= 0
    if (y >= 0) {
      // y >= 0
      if (x > y) {
        // octant 0
        return tantoangle[SlopeDiv(y, x)] >>> 0;
      } else {
        // octant 1
        return (ANG90 - 1 - tantoangle[SlopeDiv(x, y)]) >>> 0;
      }
    } else {
      // y < 0
      y = -y;
      if (x > y) {
        // octant 8
        return (-tantoangle[SlopeDiv(y, x)]) >>> 0;
      } else {
        // octant 7
        return (ANG270 + tantoangle[SlopeDiv(x, y)]) >>> 0;
      }
    }
  } else {
    // x < 0
    x = -x;
    if (y >= 0) {
      // y >= 0
      if (x > y) {
        // octant 3
        return (ANG180 - 1 - tantoangle[SlopeDiv(y, x)]) >>> 0;
      } else {
        // octant 2
        return (ANG90 + tantoangle[SlopeDiv(x, y)]) >>> 0;
      }
    } else {
      // y < 0
      y = -y;
      if (x > y) {
        // octant 4
        return (ANG180 + tantoangle[SlopeDiv(y, x)]) >>> 0;
      } else {
        // octant 5
        return (ANG270 - 1 - tantoangle[SlopeDiv(x, y)]) >>> 0;
      }
    }
  }
}

// port of r_main.c R_PointToAngle2
// Sets the view position to (x1,y1) then measures the angle to (x2,y2).
export function R_PointToAngle2(x1, y1, x2, y2) {
  S.viewx = x1;
  S.viewy = y1;

  return R_PointToAngle(x2, y2);
}

// port of r_main.c R_PointToDist
// Distance from the view position to (x,y). dx/dy are swapped so dx >= dy, then the
// tantoangle table yields a finesine (cosine) index to divide by.
export function R_PointToDist(x, y) {
  let angle;
  let dx;
  let dy;
  let temp;
  let dist;

  dx = Math.abs((x - S.viewx) | 0);
  dy = Math.abs((y - S.viewy) | 0);

  if (dy > dx) {
    temp = dx;
    dx = dy;
    dy = temp;
  }

  angle = (tantoangle[FixedDiv(dy, dx) >> DBITS] + ANG90) >> ANGLETOFINESHIFT;

  // use as cosine
  dist = FixedDiv(dx, finesine[angle]);

  return dist;
}

// port of r_main.c R_ScaleFromGlobalAngle
// Texture mapping scale for the current line (horizontal span) at visangle.
// rw_distance must be calculated first. visangle/rw_normalangle/viewangle are
// angle_t; the subtractions are wrapped >>> 0 to match C's unsigned arithmetic.
export function R_ScaleFromGlobalAngle(visangle) {
  let scale;
  let anglea;
  let angleb;
  let sinea;
  let sineb;
  let num;
  let den;

  anglea = (ANG90 + ((visangle - S.viewangle) >>> 0)) >>> 0;
  angleb = (ANG90 + ((visangle - S.rw_normalangle) >>> 0)) >>> 0;

  // both sines are allways positive
  sinea = finesine[anglea >>> ANGLETOFINESHIFT];
  sineb = finesine[angleb >>> ANGLETOFINESHIFT];
  num = (FixedMul(projection, sineb) << detailshift) | 0;
  den = FixedMul(S.rw_distance, sinea);

  if (den > num >> 16) {
    scale = FixedDiv(num, den);

    if (scale > 64 * FRACUNIT) scale = 64 * FRACUNIT;
    else if (scale < 256) scale = 256;
  } else scale = 64 * FRACUNIT;

  return scale;
}

// ============================================================================
// M6b: tables and view size (r_main.c 509-772)
// ============================================================================

// port of r_main.c R_InitTables
// The entire C body is #if 0'd out ("UNUSED: now getting from tables.c"), so this
// is kept as a no-op for call-site fidelity; the fine tables come from gen/tables.js.
export function R_InitTables() {}

// port of r_main.c R_InitTextureMapping
// Builds viewangletox[] (fine angle -> screen column) and xtoviewangle[] (screen
// column -> fine angle) for the current viewwidth, and sets clipangle.
export function R_InitTextureMapping() {
  let i;
  let x;
  let t;
  let focallength;

  // use table looking up tangents
  focallength = FixedDiv(centerxfrac, finetangent[FINEANGLES / 4 + FIELDOFVIEW / 2]);

  // calculate a tangent table
  for (i = 0; i < FINEANGLES / 2; i++) {
    if (finetangent[i] > FRACUNIT * 2) {
      t = -1;
    } else if (finetangent[i] < -FRACUNIT * 2) {
      t = viewwidth + 1;
    } else {
      t = FixedMul(finetangent[i], focallength);
      // C: (centerxfrac - t + FRACUNIT - 1) >> FRACBITS — signed arithmetic shift.
      t = ((centerxfrac - t + FRACUNIT - 1) | 0) >> FRACBITS;
      if (t < -1) t = -1;
      else if (t > viewwidth + 1) t = viewwidth + 1;
    }
    viewangletox[i] = t;
  }

  // draw the columns, mapping them to angles
  for (x = 0; x <= viewwidth; x++) {
    i = 0;
    while (viewangletox[i] > x) i++;
    // angle_t: (i<<ANGLETOFINESHIFT)-ANG90 wrapped unsigned into xtoviewangle.
    xtoviewangle[x] = ((i << ANGLETOFINESHIFT) - ANG90) >>> 0;
  }

  // map the back sides of the columns
  for (i = 0; i < FINEANGLES / 2; i++) {
    // (matches C: t is computed here but unused — dead code kept for fidelity)
    t = FixedMul(finetangent[i], focallength);
    t = centerx - t;
    if (viewangletox[i] === -1) viewangletox[i] = 0;
    else if (viewangletox[i] === viewwidth + 1) viewangletox[i] = viewwidth;
  }

  clipangle = xtoviewangle[0];
}

// port of r_main.c R_InitLightTables
// Fills zlight[level][distance] with integer offsets (level*256) into colormaps
// for distance lighting (M6e: offsets, not subarray views).
export function R_InitLightTables() {
  let i;
  let j;
  let level;
  let startmap;
  let scale;

  for (i = 0; i < LIGHTLEVELS; i++) {
    startmap = ((((LIGHTLEVELS - 1 - i) * 2) * NUMCOLORMAPS) / LIGHTLEVELS) | 0;
    for (j = 0; j < MAXLIGHTZ; j++) {
      scale = FixedDiv(((SCREENWIDTH / 2) * FRACUNIT) | 0, (j + 1) << LIGHTZSHIFT);
      scale >>= LIGHTSCALESHIFT;
      // C: level = startmap - scale/DISTMAP (integer division of scale/DISTMAP).
      level = startmap - ((scale / DISTMAP) | 0);
      if (level < 0) level = 0;
      if (level >= NUMCOLORMAPS) level = NUMCOLORMAPS - 1;
      // C: zlight[i][j] = colormaps + level*256 -> integer offset into colormaps.
      zlight[i][j] = level * 256;
    }
  }
}

// port of r_main.c R_SetViewSize
// Defers the resize: the game loop calls R_ExecuteSetViewSize when setsizeneeded.
export function R_SetViewSize(blocks, detail) {
  setsizeneeded = true;
  setblocks = blocks;
  setdetail = detail;
}

// port of r_main.c R_ExecuteSetViewSize
// Applies a pending R_SetViewSize: computes viewwidth/viewheight/center/projection,
// picks the column/span draw functions, and rebuilds the view-size tables.
export function R_ExecuteSetViewSize() {
  let cosadj;
  let dy;
  let i;
  let j;
  let level;
  let startmap;

  setsizeneeded = false;

  if (setblocks === 11) {
    scaledviewwidth = SCREENWIDTH;
    viewheight = SCREENHEIGHT;
  } else {
    scaledviewwidth = setblocks * 32;
    // C: viewheight = (setblocks*168/10)&~7 — integer division then clear low 3 bits.
    viewheight = (((setblocks * 168) / 10) | 0) & ~7;
  }

  detailshift = setdetail;

  viewwidth = scaledviewwidth >> detailshift;

  centery = (viewheight / 2) | 0;
  centerx = (viewwidth / 2) | 0;

  centerxfrac = centerx << FRACBITS;
  centeryfrac = centery << FRACBITS;

  projection = centerxfrac;

  // M8c: colfunc / basecolfunc / fuzzcolfunc / transcolfunc live in S now
  // (§6 — r_things.js R_DrawVisSprite also writes them); spanfunc stays here.
  if (!detailshift) {
    S.colfunc = S.basecolfunc = R_DrawColumn;
    S.fuzzcolfunc = R_DrawFuzzColumn;
    S.transcolfunc = R_DrawTranslatedColumn;
    spanfunc = R_DrawSpan;
  } else {
    S.colfunc = S.basecolfunc = R_DrawColumnLow;
    S.fuzzcolfunc = R_DrawFuzzColumn;
    S.transcolfunc = R_DrawTranslatedColumn;
    spanfunc = R_DrawSpanLow;
  }

  R_InitBuffer(scaledviewwidth, viewheight);
  R_InitTextureMapping();

  // C: pspritescale = FRACUNIT*viewwidth/SCREENWIDTH (integer division chain).
  pspritescale = ((FRACUNIT * viewwidth) / SCREENWIDTH) | 0;
  pspriteiscale = ((FRACUNIT * SCREENWIDTH) / viewwidth) | 0;

  for (i = 0; i < viewwidth; i++) screenheightarray[i] = viewheight;

  for (i = 0; i < viewheight; i++) {
    // C: dy = ((i-viewheight/2)<<FRACBITS)+FRACUNIT/2; dy = abs(dy);
    dy = (((i - ((viewheight / 2) | 0)) << FRACBITS) + (FRACUNIT >> 1)) | 0;
    dy = Math.abs(dy);
    // C: FixedDiv((viewwidth<<detailshift)/2*FRACUNIT, dy) — integer div of the /2.
    yslope[i] = FixedDiv(((((viewwidth << detailshift) / 2) | 0) * FRACUNIT) | 0, dy);
  }

  for (i = 0; i < viewwidth; i++) {
    // angle_t index: logical >>> shift so high angles map to the upper finecosine half.
    cosadj = Math.abs(finecosine[xtoviewangle[i] >>> ANGLETOFINESHIFT]);
    distscale[i] = FixedDiv(FRACUNIT, cosadj);
  }

  for (i = 0; i < LIGHTLEVELS; i++) {
    startmap = ((((LIGHTLEVELS - 1 - i) * 2) * NUMCOLORMAPS) / LIGHTLEVELS) | 0;
    for (j = 0; j < MAXLIGHTSCALE; j++) {
      // C: level = startmap - j*SCREENWIDTH/(viewwidth<<detailshift)/DISTMAP
      // (left-assoc integer-division chain; each / is truncated as in C).
      level =
        startmap -
        (((((j * SCREENWIDTH) / (viewwidth << detailshift)) | 0) / DISTMAP) | 0);
      if (level < 0) level = 0;
      if (level >= NUMCOLORMAPS) level = NUMCOLORMAPS - 1;
      // C: scalelight[i][j] = colormaps + level*256 -> integer offset into colormaps.
      scalelight[i][j] = level * 256;
    }
  }
}

// ============================================================================
// M6d: frame setup and the top-level view renderer (r_main.c).
// ============================================================================

// r_main.c globals written only by this file (03-PORTING-RULES §6 -> module-level).
// C: player_t* viewplayer; written by R_SetupFrame, read by r_things.c (M8).
export let viewplayer = null;
// C: int viewangleoffset; extern in doomstat.h, written by d_net.c (not ported,
// R12) and read by R_SetupFrame / r_things.c. Always 0 in this port.
export let viewangleoffset = 0;
// C: int framecount; written by R_Init and R_SetupFrame only (r_main.c).
export let framecount = 0;
// C: lighttable_t* scalelightfixed[MAXLIGHTSCALE]; written only by R_SetupFrame.
// A lighttable_t* is stored as an integer offset into colormaps (§10, like
// dc_colormapOfs), so this holds offsets, not pointers.
// NOTE (M6e): scalelight now holds integer offsets too, so fixedcolormap /
// scalelightfixed / scalelight / zlight are all consistent: an integer offset
// (level*256) into colormaps. R_SetupFrame assigns walllights[i] = scalelight[i]
// or S.fixedcolormap, and r_segs.c does dc_colormapOfs = walllights[index].
export const scalelightfixed = new Int32Array(MAXLIGHTSCALE);

// port of r_main.c R_Init
// Initializes the renderer. Called once at startup (main.js, wired in M6 part 2).
export function R_Init() {
  R_InitData();
  // NOTE: C's R_InitPointToAngle() is skipped — 01-PLAN M6 says "not needed:
  // use tables" (the fine trig tables come from gen/tables.js).
  R_InitTables();
  // viewwidth / viewheight / detailLevel come from the config defaults.
  R_SetViewSize(S.screenblocks, S.detailLevel);
  R_InitPlanes();
  R_InitLightTables();
  R_InitSkyMap();
  R_InitTranslationTables();
  // NOTE: C's printf() progress lines are omitted (console text only; earlier
  // milestones omit printf too).
  framecount = 0;
}

// port of r_main.c R_SetupFrame
// Copies the player's view state into the S globals and sets up this frame's
// lighting (fixedcolormap / walllights).
export function R_SetupFrame(player) {
  viewplayer = player;
  S.viewx = player.mo.x;
  S.viewy = player.mo.y;
  // angle_t: mo->angle + viewangleoffset, wrapped unsigned.
  S.viewangle = (player.mo.angle + viewangleoffset) >>> 0;
  S.extralight = player.extralight;
  S.viewz = player.viewz;
  // angle_t >> ANGLETOFINESHIFT is a logical (unsigned) shift.
  S.viewsin = finesine[S.viewangle >>> ANGLETOFINESHIFT];
  S.viewcos = finecosine[S.viewangle >>> ANGLETOFINESHIFT];
  S.sscount = 0;
  if (player.fixedcolormap) {
    // C: fixedcolormap = colormaps + player->fixedcolormap*256*sizeof(lighttable_t);
    // sizeof(lighttable_t) == 1 and a lighttable_t* is stored as an integer offset
    // into colormaps (§10), so this is player->fixedcolormap*256.
    S.fixedcolormap = (player.fixedcolormap * 256) | 0;
    S.walllights = scalelightfixed;
    for (let i = 0; i < MAXLIGHTSCALE; i++) scalelightfixed[i] = S.fixedcolormap;
  } else {
    S.fixedcolormap = 0;
  }
  framecount++;
  S.validcount++;
}

// port of r_main.c R_RenderPlayerView
// Renders one frame of the player's view.
export function R_RenderPlayerView(player) {
  R_SetupFrame(player);
  // Clear the clip/draw segment buffers and the plane/sprite lists.
  R_ClearClipSegs();
  R_ClearDrawSegs();
  R_ClearPlanes();
  R_ClearSprites();
  // NOTE: C calls NetUpdate() here (and between draw stages) to poll for new
  // console commands. d_net.c is not ported (00-BRIEF R12), so the NetUpdate()
  // calls are omitted.
  // The head node is the last node output.
  R_RenderBSPNode(numnodes - 1);
  R_DrawPlanes();
  R_DrawMasked();
}