// port of r_data.c
// NOTE: browser port. Per 03-PORTING-RULES section 9 the texture composite is
// stored as raw column-major pixels (texturepixels) + an opacity mask
// (textureopaque) instead of C's per-column post cache (R_GenerateComposite /
// R_GenerateLookup are not ported byte by byte). R_GetColumn returns the offset
// of the wrapped column into texturepixels[tex]; callers index
// texturepixels[tex][ofs + y]. z_zone is not ported (R12): arrays are plain JS.

import { W_CacheLumpName, W_CacheLumpNum, W_CheckNumForName, W_GetNumForName, W_LumpLength, W_LumpName } from './w_wad.js';
import { FRACBITS } from './m_fixed.js';

// --- globals (written by this file only -> module-level export let, R6) ---
export let firstflat = 0;
export let lastflat = 0;
export let numflats = 0;

export let firstspritelump = 0;
export let lastspritelump = 0;
export let numspritelumps = 0;

export let numtextures = 0;
export let textures = []; // texture_t[]

export let texturewidthmask = [];
export let textureheight = []; // fixed_t: height << FRACBITS (matches C)
export let texturepixels = []; // Uint8Array(width*height), column-major pixels[x*height+y]
export let textureopaque = []; // Uint8Array(width*height), 1 = set by a patch

export let flattranslation = [];
export let texturetranslation = [];

export let spritewidth = []; // fixed_t
export let spriteoffset = []; // fixed_t
export let spritetopoffset = []; // fixed_t

export let colormaps = null; // Uint8Array view of COLORMAP

// texture_t factory (R5): every field with its zero value.
function new_texture_t() {
  return { name: '', width: 0, height: 0, patchcount: 0, patches: [] };
}

function dvOf(bytes) {
  return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
}

// Read an 8-char NUL-terminated name from a byte array at ofs.
function readName(bytes, ofs) {
  let s = '';
  for (let j = 0; j < 8; j++) {
    const c = bytes[ofs + j];
    if (c === 0) break;
    s += String.fromCharCode(c);
  }
  return s;
}

// port of r_data.c R_DrawColumnInCache, but writing raw pixels into the
// column-major composite instead of a post cache (section 9).
function drawColumnIntoCache(patchBytes, pixels, opaque, colOfsInPatch, originy, cacheheight, texX, height) {
  const dv = dvOf(patchBytes);
  let p = colOfsInPatch;
  while (patchBytes[p] !== 0xff) {
    const topdelta = patchBytes[p];
    const length = patchBytes[p + 1];
    const sourceOfs = p + 3;
    let position = originy + topdelta;
    let count = length;
    if (position < 0) {
      count += position;
      position = 0;
    }
    if (position + count > cacheheight) count = cacheheight - position;
    for (let i = 0; i < count; i++) {
      pixels[texX * height + position + i] = patchBytes[sourceOfs + i];
      opaque[texX * height + position + i] = 1;
    }
    p += length + 4;
  }
}

// port of r_data.c R_InitTextures (composite built per section 9)
export function R_InitTextures() {
  // PNAMES: int32 count then count x char[8].
  const pnames = W_CacheLumpName('PNAMES');
  const pdv = dvOf(pnames);
  const nummappatches = pdv.getInt32(0, true);
  const patchlookup = new Array(nummappatches);
  for (let i = 0; i < nummappatches; i++) {
    const name = readName(pnames, 4 + i * 8);
    patchlookup[i] = W_CheckNumForName(name);
  }

  // TEXTURE1 (+ optional TEXTURE2).
  const maptex1 = W_CacheLumpName('TEXTURE1');
  const mdv1 = dvOf(maptex1);
  const numtextures1 = mdv1.getInt32(0, true);
  const maxoff = W_LumpLength(W_GetNumForName('TEXTURE1'));

  let maptex2 = null, mdv2 = null, numtextures2 = 0, maxoff2 = 0;
  if (W_CheckNumForName('TEXTURE2') !== -1) {
    maptex2 = W_CacheLumpName('TEXTURE2');
    mdv2 = dvOf(maptex2);
    numtextures2 = mdv2.getInt32(0, true);
    maxoff2 = W_LumpLength(W_GetNumForName('TEXTURE2'));
  }
  numtextures = numtextures1 + numtextures2;

  textures = new Array(numtextures);
  texturewidthmask = new Array(numtextures);
  textureheight = new Array(numtextures);
  texturepixels = new Array(numtextures);
  textureopaque = new Array(numtextures);

  for (let i = 0; i < numtextures; i++) {
    let maptex, mdv, maxoffLocal;
    if (i === numtextures1) {
      maptex = maptex2;
      mdv = mdv2;
      maxoffLocal = maxoff2;
    } else {
      maptex = maptex1;
      mdv = mdv1;
      maxoffLocal = maxoff;
    }
    const offset = mdv.getInt32(4 + i * 4, true); // directory[i] (maptex+1)
    if (offset > maxoffLocal) throw new Error('R_InitTextures: bad texture directory');

    // maptexture_t at maptex + offset: name[8]@0, masked@8, width@12, height@14,
    // columndirectory@16, patchcount@20, patches@22 (10 bytes each).
    const t = new_texture_t();
    t.name = readName(maptex, offset + 0);
    t.width = mdv.getInt16(offset + 12, true);
    t.height = mdv.getInt16(offset + 14, true);
    t.patchcount = mdv.getInt16(offset + 20, true);
    for (let j = 0; j < t.patchcount; j++) {
      const po = offset + 22 + j * 10;
      t.patches.push({
        originx: mdv.getInt16(po, true),
        originy: mdv.getInt16(po + 2, true),
        patch: patchlookup[mdv.getInt16(po + 4, true)],
      });
      if (t.patches[j].patch === -1) {
        throw new Error(`R_InitTextures: Missing patch in texture ${t.name}`);
      }
    }
    textures[i] = t;

    // texturewidthmask: largest power of two <= width, minus 1.
    let j = 1;
    while (j * 2 <= t.width) j <<= 1;
    texturewidthmask[i] = j - 1;
    textureheight[i] = t.height << FRACBITS;

    // Build the composite (section 9): column-major raw pixels + opacity.
    const pixels = new Uint8Array(t.width * t.height);
    const opaque = new Uint8Array(t.width * t.height);
    for (let pj = 0; pj < t.patchcount; pj++) {
      const patch = t.patches[pj];
      const realpatch = W_CacheLumpNum(patch.patch);
      const rdv = dvOf(realpatch);
      const patchWidth = rdv.getInt16(0, true);
      let x1 = patch.originx;
      let x2 = x1 + patchWidth;
      if (x1 < 0) x1 = 0;
      if (x2 > t.width) x2 = t.width;
      for (let x = x1; x < x2; x++) {
        const colOfs = rdv.getInt32(8 + (x - patch.originx) * 4, true);
        drawColumnIntoCache(realpatch, pixels, opaque, colOfs, patch.originy, t.height, x, t.height);
      }
    }
    texturepixels[i] = pixels;
    textureopaque[i] = opaque;
  }

  // translation table for global animation.
  texturetranslation = new Array(numtextures + 1);
  for (let i = 0; i < numtextures; i++) texturetranslation[i] = i;
}

// port of r_data.c R_InitFlats
export function R_InitFlats() {
  firstflat = W_GetNumForName('F_START') + 1;
  lastflat = W_GetNumForName('F_END') - 1;
  numflats = lastflat - firstflat + 1;
  flattranslation = new Array(numflats + 1);
  for (let i = 0; i < numflats; i++) flattranslation[i] = i;
}

// port of r_data.c R_InitSpriteLumps
export function R_InitSpriteLumps() {
  firstspritelump = W_GetNumForName('S_START') + 1;
  lastspritelump = W_GetNumForName('S_END') - 1;
  numspritelumps = lastspritelump - firstspritelump + 1;
  spritewidth = new Array(numspritelumps);
  spriteoffset = new Array(numspritelumps);
  spritetopoffset = new Array(numspritelumps);
  for (let i = 0; i < numspritelumps; i++) {
    const patch = W_CacheLumpNum(firstspritelump + i);
    const dv = dvOf(patch);
    spritewidth[i] = dv.getInt16(0, true) << FRACBITS;
    spriteoffset[i] = dv.getInt16(4, true) << FRACBITS;
    spritetopoffset[i] = dv.getInt16(6, true) << FRACBITS;
  }
}

// port of r_data.c R_InitColormaps (the 255-byte alignment trick is a no-op in JS)
export function R_InitColormaps() {
  colormaps = W_CacheLumpName('COLORMAP');
}

// port of r_data.c R_InitData
export function R_InitData() {
  R_InitTextures();
  R_InitFlats();
  R_InitSpriteLumps();
  R_InitColormaps();
}

// port of r_data.c R_FlatNumForName
export function R_FlatNumForName(name) {
  const i = W_CheckNumForName(name);
  if (i === -1) throw new Error(`R_FlatNumForName: ${name} not found`);
  return i - firstflat;
}

// port of r_data.c R_CheckTextureNumForName ("-" is the NoTexture marker -> 0)
export function R_CheckTextureNumForName(name) {
  if (name[0] === '-') return 0;
  const want = name.slice(0, 8).toUpperCase();
  for (let i = 0; i < numtextures; i++) {
    if (textures[i].name.toUpperCase() === want) return i;
  }
  return -1;
}

// port of r_data.c R_TextureNumForName
export function R_TextureNumForName(name) {
  const i = R_CheckTextureNumForName(name);
  if (i === -1) throw new Error(`R_TextureNumForName: ${name} not found`);
  return i;
}

// port of r_data.c R_GetColumn, section 9 variant: returns the offset of the
// wrapped column into texturepixels[tex] (raw pixels, not a post chain).
export function R_GetColumn(tex, col) {
  col &= texturewidthmask[tex];
  return col * textures[tex].height;
}

// port of r_data.c R_PrecacheLevel: no-op for this port (no zone purging).
export function R_PrecacheLevel() {}
