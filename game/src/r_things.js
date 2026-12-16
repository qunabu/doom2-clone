// port of r_things.c (sprite definition tables; the drawing half lands in M8)

import { W_LumpName, W_CacheLumpNum } from './w_wad.js';
import {
  firstspritelump,
  lastspritelump,
  spriteoffset,
  spritewidth,
  spritetopoffset,
} from './r_data.js';
import { S } from './doomstat.js';
import { FRACBITS, FRACUNIT, FixedMul, FixedDiv, MAXINT } from './m_fixed.js';
// centeryfrac / detailshift / projection / viewwidth / viewheight / scalelight /
// R_PointToAngle / R_PointOnSegSide are module-level in r_main.js; the circular
// import is safe because they are only read at call time (live bindings).
import {
  centerxfrac,
  centeryfrac,
  detailshift,
  projection,
  viewwidth,
  viewheight,
  scalelight,
  R_PointToAngle,
  R_PointOnSegSide,
  // M8h: R_DrawPSprite / R_DrawPlayerSprites read the view player and the
  // psprite scale factors (r_main.c). viewplayer is a live `let` binding set
  // by R_SetupFrame; safe in the r_main.js <-> r_things.js cycle because it is
  // only read at call time (§6).
  viewplayer,
  pspritescale,
  pspriteiscale,
  viewangleoffset,
} from './r_main.js';
import { ANG45 } from './tables.js';
import { MF_TRANSLATION, MF_TRANSSHIFT } from './gen/info.js';
// M8f: R_DrawSprite reads the drawsegs (r_bsp.js) and calls
// R_RenderMaskedSegRange (r_segs.js). r_segs.js imports R_DrawMaskedColumn
// from this file, so the two modules form a cycle — safe because every
// binding is a hoisted function declaration only used at call time (§6).
import { drawsegs } from './r_bsp.js';
import { R_RenderMaskedSegRange } from './r_segs.js';
import { SCREENWIDTH, SCREENHEIGHT } from './i_video.js';

// Constants from the C headers (not in gen/info.js).
const MINZ = FRACUNIT * 4; // r_things.c line 46
const FF_FULLBRIGHT = 0x8000; // p_pspr.h line 50: flag in thing->frame
const FF_FRAMEMASK = 0x7fff; // p_pspr.h line 51
const MF_SHADOW = 0x40000; // p_mobj.h line 167 (enum mflags)
const LIGHTLEVELS = 16; // r_main.h line 69
const LIGHTSEGSHIFT = 4; // r_main.h line 70
const MAXLIGHTSCALE = 48; // r_main.h line 72
const LIGHTSCALESHIFT = 12; // r_main.h line 73
// M8h constants (C headers, not in gen/info.js):
const BASEYCENTER = SCREENHEIGHT >> 1; // r_main.h: (SCREENHEIGHT/2) = 100
const NUMPSPRITES = 2; // p_pspr.h (ps_weapon, ps_flash): psprites[NUMPSPRITES] in player_t
// doomdef.h powertype_t: pw_invulnerability=0, pw_strength=1, pw_invisibility=2.
const pw_invisibility = 2;
// r_defs.h silhouette flags (set by R_StoreWallRange on drawsegs, read by
// R_DrawSprite; same values as the module constants in r_segs.js).
const SIL_BOTTOM = 1;
const SIL_TOP = 2;

// spritedef_t / spriteframe_t factories (R5).
function new_spriteframe_t() {
  return { rotate: -1, lump: new Array(8).fill(-1), flip: new Array(8).fill(0) };
}
function new_spritedef_t() {
  return { numframes: 0, spriteframes: [] };
}

export let sprites = []; // spritedef_t[]
export let numsprites = 0;

// module-level state used by R_InstallSpriteLump (R6)
let sprtemp = new Array(29);
let maxframe = -1;
let spritename = '';

function sprtempReset() {
  sprtemp = new Array(29);
  for (let i = 0; i < 29; i++) sprtemp[i] = new_spriteframe_t();
}

// port of r_things.c R_InstallSpriteLump
export function R_InstallSpriteLump(lump, frame, rotation, flipped) {
  if (frame >= 29 || rotation > 8) {
    throw new Error(`R_InstallSpriteLump: Bad frame characters in lump ${lump}`);
  }
  if (frame > maxframe) maxframe = frame;

  if (rotation === 0) {
    if (sprtemp[frame].rotate === false) {
      throw new Error(`R_InstallSpriteLump: Each frame must have a Rot 0 lump, frame ${frame}`);
    }
    if (sprtemp[frame].rotate === true) {
      throw new Error(`R_InstallSpriteLump: Frame with rotations has a Rot 0 lump, frame ${frame}`);
    }
    sprtemp[frame].rotate = false;
    for (let i = 0; i < 8; i++) {
      sprtemp[frame].lump[i] = lump - firstspritelump;
      sprtemp[frame].flip[i] = flipped ? 1 : 0;
    }
    return;
  }

  if (sprtemp[frame].rotate === false) {
    throw new Error(`R_InstallSpriteLump: Each frame must have a Rot 0 lump, frame ${frame}`);
  }
  sprtemp[frame].rotate = true;
  rotation--;
  if (sprtemp[frame].lump[rotation] !== -1) {
    throw new Error(`R_InstallSpriteLump: Two lumps with same rot/frame`);
  }
  sprtemp[frame].lump[rotation] = lump - firstspritelump;
  sprtemp[frame].flip[rotation] = flipped ? 1 : 0;
}

// port of r_things.c R_InitSpriteDefs
export function R_InitSpriteDefs(namelist) {
  numsprites = namelist.length;
  if (!numsprites) return;
  sprites = new Array(numsprites);

  const start = firstspritelump - 1;
  const end = lastspritelump + 1;

  for (let i = 0; i < numsprites; i++) {
    spritename = namelist[i];
    sprtempReset();
    maxframe = -1;

    for (let l = start + 1; l < end; l++) {
      const name = W_LumpName(l);
      if (name.slice(0, 4) === spritename) {
        let frame = name.charCodeAt(4) - 65; // 'A'
        let rotation = name.charCodeAt(5) - 48; // '0'
        R_InstallSpriteLump(l, frame, rotation, false);
        if (name.length > 6 && name.charCodeAt(6)) {
          frame = name.charCodeAt(6) - 65;
          rotation = name.charCodeAt(7) - 48;
          R_InstallSpriteLump(l, frame, rotation, true);
        }
      }
    }

    if (maxframe === -1) {
      sprites[i] = new_spritedef_t();
      continue;
    }
    maxframe++;
    sprites[i] = { numframes: maxframe, spriteframes: sprtemp.slice(0, maxframe) };
  }
}

// port of r_things.c R_InitSprites (negonearray/screenheightarray are view-size
// arrays used by the renderer in M8; kept as module-level exports).
export let negonearray = [];
export let screenheightarray = [];

export function R_InitSprites(namelist) {
  // C r_things.c lines 303-306: fill negonearray with -1. It is the "clip
  // everything" sentinel used as sprbottomclip by R_StoreWallRange (terminal
  // single-sided lines and the ceiling-below-floor case) and as mceilingclip
  // by R_DrawPlayerSprites (M8h). The earlier M4 port of R_InitSprites left it
  // empty; M8h fills it because R_DrawPlayerSprites consumes it directly.
  for (let i = 0; i < SCREENWIDTH; i++) negonearray[i] = -1;
  R_InitSpriteDefs(namelist);
}

// port of r_things.h MAXVISSPRITES
export const MAXVISSPRITES = 128;

// vissprite_t factory (r_defs.h lines 375-409). prev/next are indices into
// vissprites (-1 = null), not object references.
export function new_vissprite_t() {
  return {
    prev: -1,
    next: -1,
    x1: 0,
    x2: 0,
    gx: 0, // fixed_t
    gy: 0, // fixed_t
    gz: 0, // fixed_t
    gzt: 0, // fixed_t
    startfrac: 0, // fixed_t
    scale: 0, // fixed_t
    xiscale: 0, // fixed_t, negative if flipped
    texturemid: 0, // fixed_t
    patch: 0,
    colormap: null, // lighttable_t*
    mobjflags: 0,
  };
}

// port of r_things.c lines 289-291: vissprites[MAXVISSPRITES], vissprite_p,
// newvissprite. vissprite_p becomes an index into vissprites.
export const vissprites = new Array(MAXVISSPRITES);
for (let i = 0; i < MAXVISSPRITES; i++) vissprites[i] = new_vissprite_t();
let visspriteP = 0;
let newvissprite = 0;

// port of r_things.c line 326: overflowsprite
export const overflowsprite = new_vissprite_t();

// port of r_things.c line 784: vissprite_t vsprsortedhead — head sentinel of
// the sorted list built by R_SortVisSprites. C links vissprite_t* pointers;
// this port stores indices into vissprites in next/prev (§5), and the list
// sentinels (vsprsortedhead here, the local `unsorted` in R_SortVisSprites)
// appear in those fields as the sentinel objects themselves. vsNode()
// resolves a link (index or sentinel object) to its node. The factory's -1
// ("null") is replaced by self-links here, mirroring C's circular-list init.
export const vsprsortedhead = new_vissprite_t();
vsprsortedhead.next = vsprsortedhead;
vsprsortedhead.prev = vsprsortedhead;

function vsNode(link) {
  return typeof link === 'number' ? vissprites[link] : link;
}

// port of r_things.c line 77: lighttable_t** spritelights;
// Written by R_AddSprites (and later R_DrawPlayerSprites, M8h), read by
// R_ProjectSprite / R_DrawPSprite — file scope in r_things.c, so module-level
// (§6). Entries are integer offsets into colormaps (M6e), like scalelight.
let spritelights = null;

// read-only getters for module-level state (r_things.js-internal per brief)
export function getVisspriteP() {
  return visspriteP;
}
export function getNewVisSprite() {
  return newvissprite;
}

// port of r_things.c R_ClearSprites (lines 317-321)
export function R_ClearSprites() {
  visspriteP = 0;
}

// port of r_things.c R_NewVisSprite (lines 328-344)
export function R_NewVisSprite() {
  if (visspriteP === MAXVISSPRITES) return overflowsprite;
  const vs = vissprites[visspriteP];
  visspriteP++;
  return vs;
}

// port of r_things.c lines 348-349: spryscale / sprtopscreen are written by
// R_DrawVisSprite and read by R_DrawMaskedColumn, both in r_things.js, so
// they stay module-level lets (03-PORTING-RULES §6).
let spryscale = 0; // fixed_t
let sprtopscreen = 0; // fixed_t

// port of r_things.c lines 348-349 (continued): R_RenderMaskedSegRange
// (r_segs.c, M8e) also writes spryscale / sprtopscreen and reads spryscale,
// so the cross-file writes go through accessors (§6).
export function getSpryscale() {
  return spryscale;
}
export function setSpryscale(v) {
  spryscale = v;
}
export function setSprtopscreen(v) {
  sprtopscreen = v;
}

// port of r_things.c R_DrawMaskedColumn (lines 351-388).
// column is the (Uint8Array, offset) pair for C's column_t* (§5). The post
// layout is topdelta@0, length@1, pixel data starts at +3, next post at
// +length+4 — faithful to C's post_t; do not "fix" the +3/+4.
export function R_DrawMaskedColumn(column, columnOfs) {
  let topscreen;
  let bottomscreen;
  let basetexturemid;
  basetexturemid = S.dc_texturemid;
  while (column[columnOfs] !== 0xff) {
    // calculate unclipped screen coordinates for post
    topscreen = (sprtopscreen + spryscale * column[columnOfs]) | 0;
    bottomscreen = (topscreen + spryscale * column[columnOfs + 1]) | 0;
    S.dc_yl = (topscreen + FRACUNIT - 1) >> FRACBITS;
    S.dc_yh = (bottomscreen - 1) >> FRACBITS;
    if (S.dc_yh >= S.mfloorclip[S.mfloorclipOfs + S.dc_x])
      S.dc_yh = S.mfloorclip[S.mfloorclipOfs + S.dc_x] - 1;
    if (S.dc_yl <= S.mceilingclip[S.mceilingclipOfs + S.dc_x])
      S.dc_yl = S.mceilingclip[S.mceilingclipOfs + S.dc_x] + 1;
    if (S.dc_yl <= S.dc_yh) {
      S.dc_source = column;
      S.dc_sourceOfs = columnOfs + 3;
      S.dc_texturemid = (basetexturemid - (column[columnOfs] << FRACBITS)) | 0;
      // Drawn by either R_DrawColumn or (SHADOW) R_DrawFuzzColumn.
      S.colfunc();
    }
    columnOfs = (columnOfs + column[columnOfs + 1] + 4) | 0;
  }
  S.dc_texturemid = basetexturemid;
}

// port of r_things.c R_DrawVisSprite (lines 390-443).
// C's x1/x2 parameters are unused in linuxdoom-1.10 (the loop uses
// vis->x1/vis->x2); kept faithfully. The RANGECHECK block is #ifdef'd out in
// the reference and is not ported.
export function R_DrawVisSprite(vis, x1, x2) {
  let texturecolumn;
  let frac;
  let columnOfs;
  const patch = W_CacheLumpNum(vis.patch + firstspritelump);
  const dv = new DataView(patch.buffer, patch.byteOffset, patch.byteLength);
  S.dc_colormapOfs = vis.colormap;
  // NOTE (M8d): C tests !vis->colormap (NULL pointer = shadow draw). In the
  // integer-offset representation (§10) lightmap offset 0 is a valid
  // non-shadow colormap — it is the COLORMAP base used for fullbright sprites
  // and for the brightest light levels (scalelight[15][*] == 0) — so the
  // shadow test must be === null, not !ofs.
  if (S.dc_colormapOfs === null) {
    // a shadow draw
    S.colfunc = S.fuzzcolfunc;
  } else if (vis.mobjflags & MF_TRANSLATION) {
    S.colfunc = S.transcolfunc;
    // C: translationtables - 256 + ((flags & MF_TRANSLATION) >> (MF_TRANSSHIFT-8));
    // translationtables is a standalone Uint8Array in r_draw.js, so its base
    // offset is 0 (§5).
    S.dc_translation = -256 + ((vis.mobjflags & MF_TRANSLATION) >> (MF_TRANSSHIFT - 8));
  }
  S.dc_iscale = Math.abs(vis.xiscale) >> detailshift;
  S.dc_texturemid = vis.texturemid;
  frac = vis.startfrac;
  spryscale = vis.scale;
  sprtopscreen = (centeryfrac - FixedMul(S.dc_texturemid, spryscale)) | 0;
  for (S.dc_x = vis.x1; S.dc_x <= vis.x2; S.dc_x++, frac = (frac + vis.xiscale) | 0) {
    texturecolumn = frac >> FRACBITS;
    columnOfs = dv.getInt32(8 + texturecolumn * 4, true);
    R_DrawMaskedColumn(patch, columnOfs);
  }
  S.colfunc = S.basecolfunc;
}

// port of r_things.c R_ProjectSprite (lines 447-612).
// Generates a vissprite for a display mobj (p_display.js: x/y/z fixed_t,
// angle angle_t, sprite/frame indices into sprites[]/states[]) if it might be
// visible. The #ifdef RANGECHECK I_Error blocks are not ported (RANGECHECK is
// not defined in the reference build either).
export function R_ProjectSprite(thing) {
  let tr_x;
  let tr_y;
  let gxt;
  let gyt;
  let tx;
  let tz;
  let xscale;
  let x1;
  let x2;
  let sprdef;
  let sprframe;
  let lump;
  let rot;
  let flip;
  let index;
  let vis;
  let ang;
  let iscale;

  // transform the origin point
  tr_x = (thing.x - S.viewx) | 0;
  tr_y = (thing.y - S.viewy) | 0;

  gxt = FixedMul(tr_x, S.viewcos);
  gyt = -FixedMul(tr_y, S.viewsin);

  tz = (gxt - gyt) | 0;

  // thing is behind view plane?
  if (tz < MINZ) return;

  xscale = FixedDiv(projection, tz);

  gxt = -FixedMul(tr_x, S.viewsin);
  gyt = FixedMul(tr_y, S.viewcos);
  tx = (-(gyt + gxt)) | 0;

  // too far off the side?
  if (Math.abs(tx) > (tz << 2)) return;

  // decide which patch to use for sprite relative to player
  sprdef = sprites[thing.sprite];
  sprframe = sprdef.spriteframes[thing.frame & FF_FRAMEMASK];

  if (sprframe.rotate) {
    // choose a different rotation based on player view
    ang = R_PointToAngle(thing.x, thing.y);
    // C: rot = (ang-thing->angle+(unsigned)(ANG45/2)*9)>>29;
    // angle_t arithmetic wraps mod 2^32 (unsigned): >>> 0, then logical >>> 29.
    rot = ((ang - thing.angle + (ANG45 / 2) * 9) >>> 0) >>> 29;
    lump = sprframe.lump[rot];
    flip = sprframe.flip[rot] !== 0;
  } else {
    // use single rotation for all views
    lump = sprframe.lump[0];
    flip = sprframe.flip[0] !== 0;
  }

  // calculate edges of the shape
  tx = (tx - spriteoffset[lump]) | 0;
  x1 = ((centerxfrac + FixedMul(tx, xscale)) >> FRACBITS) | 0;

  // off the right side?
  if (x1 > viewwidth) return;

  tx = (tx + spritewidth[lump]) | 0;
  x2 = ((((centerxfrac + FixedMul(tx, xscale)) >> FRACBITS) - 1) | 0);

  // off the left side
  if (x2 < 0) return;

  // store information in a vissprite
  vis = R_NewVisSprite();
  vis.mobjflags = thing.flags;
  vis.scale = (xscale << detailshift) | 0;
  vis.gx = thing.x;
  vis.gy = thing.y;
  vis.gz = thing.z;
  vis.gzt = (thing.z + spritetopoffset[lump]) | 0;
  vis.texturemid = (vis.gzt - S.viewz) | 0;
  vis.x1 = x1 < 0 ? 0 : x1;
  vis.x2 = x2 >= viewwidth ? viewwidth - 1 : x2;
  iscale = FixedDiv(FRACUNIT, xscale);

  if (flip) {
    vis.startfrac = spritewidth[lump] - 1;
    vis.xiscale = -iscale;
  } else {
    vis.startfrac = 0;
    vis.xiscale = iscale;
  }

  // C: vis->startfrac += vis->xiscale*(vis->x1-x1); the product is bounded
  // (iscale <= ~1700 for tz >= MINZ, x1-x1 <= viewwidth), so | 0 on the sum
  // matches C's int32 arithmetic here.
  if (vis.x1 > x1) vis.startfrac = (vis.startfrac + vis.xiscale * (vis.x1 - x1)) | 0;
  vis.patch = lump;

  // get light level
  if (thing.flags & MF_SHADOW) {
    // shadow draw
    vis.colormap = null; // C: NULL
  } else if (S.fixedcolormap) {
    // fixed map
    vis.colormap = S.fixedcolormap;
  } else if (thing.frame & FF_FULLBRIGHT) {
    // full bright
    // C: vis->colormap = colormaps; — the COLORMAP lump base, which in the
    // integer-offset representation (§10) is offset 0 (the brightest lightmap).
    vis.colormap = 0;
  } else {
    // diminished light
    index = (xscale >> (LIGHTSCALESHIFT - detailshift)) | 0;

    if (index >= MAXLIGHTSCALE) index = MAXLIGHTSCALE - 1;

    vis.colormap = spritelights[index];
  }
}

// port of r_things.c R_AddSprites (lines 609-645).
// During BSP traversal, this adds sprites by sector. R_Subsector (r_bsp.js)
// calls it with S.frontsector; sec.thinglist holds the display mobjs (M8a).
export function R_AddSprites(sec) {
  let thing;
  let lightnum;

  // BSP is traversed by subsector.
  // A sector might have been split into several
  //  subsectors during BSP building.
  // Thus we check whether its already added.
  if (sec.validcount === S.validcount) return;

  // Well, now it will be done.
  sec.validcount = S.validcount;

  lightnum = ((sec.lightlevel >> LIGHTSEGSHIFT) + S.extralight) | 0;

  if (lightnum < 0) spritelights = scalelight[0];
  else if (lightnum >= LIGHTLEVELS) spritelights = scalelight[LIGHTLEVELS - 1];
  else spritelights = scalelight[lightnum];

  // Handle all things in sector.
  for (thing = sec.thinglist; thing; thing = thing.snext) R_ProjectSprite(thing);
}

// port of r_things.c R_SortVisSprites (lines 786-841).
// Selection sort by scale (smallest scale = farthest first), built with C's
// circular doubly-linked lists. Links are indices into vissprites or the two
// sentinel objects (vsprsortedhead, the local unsorted); the dangling
// ds+1/ds-1 at the list ends are overwritten right after, exactly as in C.
export function R_SortVisSprites() {
  let i;
  let count;
  let ds;
  let best;
  let bestscale;

  count = visspriteP;

  // C: unsorted.next = unsorted.prev = &unsorted;
  const unsorted = { next: -1, prev: -1 };

  if (!count) return;

  // C: for (ds=vissprites; ds<vissprite_p; ds++)
  //    { ds->next = ds+1; ds->prev = ds-1; }
  for (let j = 0; j < count; j++) {
    vissprites[j].next = j + 1;
    vissprites[j].prev = j - 1;
  }

  // C: vissprites[0].prev = &unsorted; unsorted.next = &vissprites[0];
  //    (vissprite_p-1)->next = &unsorted; unsorted.prev = vissprite_p-1;
  vissprites[0].prev = unsorted;
  unsorted.next = 0;
  vissprites[count - 1].next = unsorted;
  unsorted.prev = count - 1;

  // pull the vissprites out by scale
  // C: vsprsortedhead.next = vsprsortedhead.prev = &vsprsortedhead;
  vsprsortedhead.next = vsprsortedhead;
  vsprsortedhead.prev = vsprsortedhead;
  for (i = 0; i < count; i++) {
    bestscale = MAXINT;
    best = null;
    // C: for (ds=unsorted.next; ds!=&unsorted; ds=ds->next)
    for (ds = unsorted.next; ds !== unsorted; ds = vsNode(ds).next) {
      const v = vsNode(ds);
      if (v.scale < bestscale) {
        bestscale = v.scale;
        best = v;
      }
    }
    // C: best->next->prev = best->prev; best->prev->next = best->next;
    vsNode(best.next).prev = best.prev;
    vsNode(best.prev).next = best.next;
    // C: best->next = &vsprsortedhead; best->prev = vsprsortedhead.prev;
    //    vsprsortedhead.prev->next = best; vsprsortedhead.prev = best;
    best.next = vsprsortedhead;
    best.prev = vsprsortedhead.prev;
    vsNode(vsprsortedhead.prev).next = best;
    vsprsortedhead.prev = best;
  }
}

// port of r_things.c R_DrawSprite (lines 848-957).
// Clips the sprite against the drawsegs (silhouette clips and masked mid
// textures) and draws it with R_DrawVisSprite. C's stack arrays
// short clipbot[SCREENWIDTH] / cliptop[SCREENWIDTH] become per-call
// Int16Arrays; the -2 sentinel marks "not yet clipped".
export function R_DrawSprite(spr) {
  let x;
  let r1;
  let r2;
  let scale;
  let lowscale;
  let silhouette;

  const clipbot = new Int16Array(SCREENWIDTH);
  const cliptop = new Int16Array(SCREENWIDTH);

  for (x = spr.x1; x <= spr.x2; x++) clipbot[x] = cliptop[x] = -2;

  // Scan drawsegs from end to start for obscuring segs.
  // The first drawseg that has a greater scale is the clip seg.
  // C: for (ds=ds_p-1; ds>=drawsegs; ds--) — ds_p is S.ds_p, an index (§6).
  for (let dsi = S.ds_p - 1; dsi >= 0; dsi--) {
    const ds = drawsegs[dsi];

    // determine if the drawseg obscures the sprite
    if (
      ds.x1 > spr.x2 ||
      ds.x2 < spr.x1 ||
      (!ds.silhouette && !ds.maskedtexturecol)
    ) {
      // does not cover sprite
      continue;
    }

    r1 = ds.x1 < spr.x1 ? spr.x1 : ds.x1;
    r2 = ds.x2 > spr.x2 ? spr.x2 : ds.x2;

    if (ds.scale1 > ds.scale2) {
      lowscale = ds.scale2;
      scale = ds.scale1;
    } else {
      lowscale = ds.scale1;
      scale = ds.scale2;
    }

    if (
      scale < spr.scale ||
      (lowscale < spr.scale && !R_PointOnSegSide(spr.gx, spr.gy, ds.curline))
    ) {
      // masked mid texture?
      if (ds.maskedtexturecol) R_RenderMaskedSegRange(ds, r1, r2);
      // seg is behind sprite
      continue;
    }

    // clip this piece of the sprite
    silhouette = ds.silhouette;

    if (spr.gz >= ds.bsilheight) silhouette &= ~SIL_BOTTOM;

    if (spr.gzt <= ds.tsilheight) silhouette &= ~SIL_TOP;

    // C reads ds->sprbottomclip[x] / ds->sprtopclip[x]; the short* fields are
    // (array, offset) pairs into openings, so arr[ofs + x] (§5). Both are
    // guaranteed non-null here: R_StoreWallRange allocates sprtopclip when
    // (silhouette & SIL_TOP || maskedtexture) and sprbottomclip when
    // (silhouette & SIL_BOTTOM || maskedtexture) — r_segs.js lines 741-764.
    if (silhouette === 1) {
      // bottom sil
      for (x = r1; x <= r2; x++)
        if (clipbot[x] === -2)
          clipbot[x] = ds.sprbottomclip[ds.sprbottomclipOfs + x];
    } else if (silhouette === 2) {
      // top sil
      for (x = r1; x <= r2; x++)
        if (cliptop[x] === -2) cliptop[x] = ds.sprtopclip[ds.sprtopclipOfs + x];
    } else if (silhouette === 3) {
      // both
      for (x = r1; x <= r2; x++) {
        if (clipbot[x] === -2)
          clipbot[x] = ds.sprbottomclip[ds.sprbottomclipOfs + x];
        if (cliptop[x] === -2) cliptop[x] = ds.sprtopclip[ds.sprtopclipOfs + x];
      }
    }
  }

  // all clipping has been performed, so draw the sprite

  // check for unclipped columns
  for (x = spr.x1; x <= spr.x2; x++) {
    if (clipbot[x] === -2) clipbot[x] = viewheight;

    if (cliptop[x] === -2) cliptop[x] = -1;
  }

  // C: mfloorclip = clipbot; mceilingclip = cliptop; — cross-file clip
  // globals (§6): the local arrays are at offset 0.
  S.mfloorclip = clipbot;
  S.mfloorclipOfs = 0;
  S.mceilingclip = cliptop;
  S.mceilingclipOfs = 0;
  R_DrawVisSprite(spr, spr.x1, spr.x2);
}

// port of r_things.c R_DrawMasked (lines 955-989).
// Draws all vissprites back to front, then any remaining masked mid textures.
export function R_DrawMasked() {
  R_SortVisSprites();

  // C: if (vissprite_p > vissprites) — vissprite_p is an index into vissprites,
  // so the comparison is against 0 (§5).
  if (getVisspriteP() > 0) {
    // draw all vissprites back to front
    // C: for (spr = vsprsortedhead.next; spr != &vsprsortedhead; spr = spr->next)
    // next/prev hold indices into vissprites or the sentinel object itself;
    // vsNode() resolves a link (§5, see vsprsortedhead above).
    let link = vsprsortedhead.next;
    while (link !== vsprsortedhead) {
      const spr = vsNode(link);
      R_DrawSprite(spr);
      link = spr.next;
    }
  }

  // render any remaining masked mid textures
  // C: for (ds=ds_p-1; ds>=drawsegs; ds--) — ds_p is S.ds_p, an index (§6).
  for (let dsi = S.ds_p - 1; dsi >= 0; dsi--) {
    const ds = drawsegs[dsi];
    if (ds.maskedtexturecol) R_RenderMaskedSegRange(ds, ds.x1, ds.x2);
  }

  // draw the psprites on top of everything
  //  but does not draw on side views
  // C: if (!viewangleoffset) R_DrawPlayerSprites();
  if (!viewangleoffset && viewplayer && viewplayer.psprites) R_DrawPlayerSprites(); // guard: unit tests render with a stub player that has no psprites
}

// ============================================================================
// M8h: psprite drawing (r_things.c lines 643-786).
// Ported and exported, but deliberately NOT wired into R_DrawMasked above —
// there is no player_t (viewplayer.psprites / viewplayer.powers /
// viewplayer.mo.subsector.sector.lightlevel) until M10. The call site stays
// the TODO comment. These read the live r_main.js `viewplayer` binding.
// ============================================================================

// port of r_things.c R_DrawPSprite (lines 643-745).
// psp is a pspdef_t { state, sx, sy } (p_pspr.h). C fills a stack-local
// vissprite_t avis and draws it directly (it is never linked into the
// vissprite list); a fresh new_vissprite_t() per call matches that stack
// semantics. The #ifdef RANGECHECK I_Error blocks are not ported (RANGECHECK
// is not defined in the reference build).
export function R_DrawPSprite(psp) {
  let tx;
  let x1;
  let x2;
  let sprdef;
  let sprframe;
  let lump;
  let flip;
  let vis;

  // decide which patch to use
  // C: sprdef = &sprites[psp->state->sprite];
  sprdef = sprites[psp.state.sprite];
  // C: sprframe = &sprdef->spriteframes[psp->state->frame & FF_FRAMEMASK];
  sprframe = sprdef.spriteframes[psp.state.frame & FF_FRAMEMASK];

  lump = sprframe.lump[0];
  flip = sprframe.flip[0] !== 0;

  // calculate edges of the shape
  // C: tx = psp->sx - 160*FRACUNIT;  (160 = SCREENWIDTH/2, the screen centre)
  tx = (psp.sx - 160 * FRACUNIT) | 0;

  // C: tx -= spriteoffset[lump];
  tx = (tx - spriteoffset[lump]) | 0;
  // C: x1 = (centerxfrac + FixedMul(tx,pspritescale)) >> FRACBITS;
  x1 = ((centerxfrac + FixedMul(tx, pspritescale)) >> FRACBITS) | 0;

  // off the right side
  if (x1 > viewwidth) return;

  // C: tx += spritewidth[lump];
  tx = (tx + spritewidth[lump]) | 0;
  // C: x2 = ((centerxfrac + FixedMul(tx, pspritescale)) >> FRACBITS) - 1;
  x2 = (((centerxfrac + FixedMul(tx, pspritescale)) >> FRACBITS) | 0) - 1;

  // off the left side
  if (x2 < 0) return;

  // store information in a vissprite
  // C: vis = &avis;  (stack-local vissprite_t)
  vis = new_vissprite_t();
  vis.mobjflags = 0;
  // C: vis->texturemid = (BASEYCENTER<<FRACBITS)+FRACUNIT/2-(psp->sy-spritetopoffset[lump]);
  vis.texturemid =
    ((BASEYCENTER << FRACBITS) + (FRACUNIT >> 1) - (psp.sy - spritetopoffset[lump])) | 0;
  vis.x1 = x1 < 0 ? 0 : x1;
  vis.x2 = x2 >= viewwidth ? viewwidth - 1 : x2;
  // C: vis->scale = pspritescale<<detailshift;
  vis.scale = (pspritescale << detailshift) | 0;

  if (flip) {
    vis.xiscale = -pspriteiscale;
    vis.startfrac = spritewidth[lump] - 1;
  } else {
    vis.xiscale = pspriteiscale;
    vis.startfrac = 0;
  }

  // C: if (vis->x1 > x1) vis->startfrac += vis->xiscale*(vis->x1-x1);
  // The product is bounded (|xiscale| = pspriteiscale ~ FRACUNIT, x1-x1 <=
  // viewwidth), so | 0 on the sum matches C's int32 arithmetic here.
  if (vis.x1 > x1) vis.startfrac = (vis.startfrac + vis.xiscale * (vis.x1 - x1)) | 0;

  vis.patch = lump;

  // C: if (viewplayer->powers[pw_invisibility] > 4*32 || ... & 8) -> shadow.
  // player_t.powers[] does not exist until M10, so read defensively (the
  // branch order and thresholds are exactly C's); a missing viewplayer/powers
  // is treated as "not invisible" (0), which only matters while unwired.
  const invis = viewplayer && viewplayer.powers ? viewplayer.powers[pw_invisibility] : 0;
  if (invis > 4 * 32 || (invis & 8)) {
    // shadow draw
    vis.colormap = null; // C: NULL
  } else if (S.fixedcolormap) {
    // fixed color
    vis.colormap = S.fixedcolormap;
  } else if (psp.state.frame & FF_FULLBRIGHT) {
    // full bright
    // C: vis->colormap = colormaps; — the COLORMAP lump base = offset 0 (§10).
    vis.colormap = 0;
  } else {
    // local light
    vis.colormap = spritelights[MAXLIGHTSCALE - 1];
  }

  R_DrawVisSprite(vis, vis.x1, vis.x2);
}

// port of r_things.c R_DrawPlayerSprites (lines 746-786).
// Frame entry point for psprite drawing; reads the live viewplayer binding.
// Like C, it does not guard viewplayer (M10 always sets it before rendering).
export function R_DrawPlayerSprites() {
  let lightnum;

  // get light level
  // C: lightnum = (viewplayer->mo->subsector->sector->lightlevel >> LIGHTSEGSHIFT) + extralight;
  lightnum = ((viewplayer.mo.subsector.sector.lightlevel >> LIGHTSEGSHIFT) + S.extralight) | 0;

  if (lightnum < 0) spritelights = scalelight[0];
  else if (lightnum >= LIGHTLEVELS) spritelights = scalelight[LIGHTLEVELS - 1];
  else spritelights = scalelight[lightnum];

  // clip to screen bounds
  // C: mfloorclip = screenheightarray; mceilingclip = negonearray;
  // Cross-file clip globals (§6): the arrays are used at offset 0.
  S.mfloorclip = screenheightarray;
  S.mfloorclipOfs = 0;
  S.mceilingclip = negonearray;
  S.mceilingclipOfs = 0;

  // add all active psprites
  // C: for (i=0, psp=viewplayer->psprites; i<NUMPSPRITES; i++,psp++)
  for (let i = 0; i < NUMPSPRITES; i++) {
    const psp = viewplayer.psprites[i];
    if (psp.state) R_DrawPSprite(psp);
  }
}
