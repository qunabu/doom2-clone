// port of p_setup.c
// NOTE: browser port. z_zone is not ported (R12): map arrays are plain JS objects
// built by factory functions (R5). Fixed-point values are JS numbers; 32-bit
// semantics come from `|0` / `>>` / `>>>0` where the C code relies on them.
// P_SetupLevel here loads the geometry only (no thing spawning, no game state);
// P_LoadThings stores mapthings without spawning (01-PLAN M5.1).

import { W_CacheLumpNum, W_GetNumForName, W_LumpLength } from './w_wad.js';
import { FRACBITS, FRACUNIT, FixedDiv, MAXINT, MININT } from './m_fixed.js';
import { R_FlatNumForName, R_TextureNumForName } from './r_data.js';
// M10d: S.gamemap is set by P_SetupLevel (p_setup.c `gamemap = map;`) and read
// by PIT_StompThing (p_map.js) and other files -> shared object S (03-PORTING-RULES §6).
import { S } from './doomstat.js';
// M11n: C P_SetupLevel (p_setup.c:682) ends with P_SpawnSpecials ().
// Circular import p_setup -> p_spec -> p_setup is fine: function declarations
// are hoisted and nothing is called at module load time.
import { P_SpawnSpecials } from './p_spec.js';
// M15: C P_SetupLevel (p_setup.c:607) calls S_Start () — "Make sure all
// sounds are stopped before Z_FreeTags". Circular import p_setup -> s_sound ->
// g_game -> p_setup is fine for the same reason (s_sound.js's module-load
// S_Init self-init never touches players/gameepisode).
import { S_Start } from './s_sound.js';

// --- map lump order (doomdata.h) ---
export const ML_LABEL = 0;
export const ML_THINGS = 1;
export const ML_LINEDEFS = 2;
export const ML_SIDEDEFS = 3;
export const ML_VERTEXES = 4;
export const ML_SEGS = 5;
export const ML_SSECTORS = 6;
export const ML_NODES = 7;
export const ML_SECTORS = 8;
export const ML_REJECT = 9;
export const ML_BLOCKMAP = 10;

// bounding box coordinate storage (m_bbox.h)
export const BOXTOP = 0;
export const BOXBOTTOM = 1;
export const BOXLEFT = 2;
export const BOXRIGHT = 3;

// slopetype_t (r_defs.h)
export const ST_HORIZONTAL = 0;
export const ST_VERTICAL = 1;
export const ST_POSITIVE = 2;
export const ST_NEGATIVE = 3;

// linedef flags (doomdata.h)
export const ML_BLOCKING = 1;
export const ML_BLOCKMONSTERS = 2;
export const ML_TWOSIDED = 4;
export const ML_DONTPEGTOP = 8;
export const ML_DONTPEGBOTTOM = 16;
export const ML_SECRET = 32;
export const ML_SOUNDBLOCK = 64;
export const ML_DONTDRAW = 128;
export const ML_MAPPED = 256;

// blockmap geometry (p_local.h)
export const MAPBLOCKUNITS = 128;
export const MAPBLOCKSIZE = MAPBLOCKUNITS * FRACUNIT;
export const MAPBLOCKSHIFT = FRACBITS + 7;
export const MAXRADIUS = 32 * FRACUNIT;

// --- globals (written by this file only -> module-level export let, R6) ---
export let numvertexes = 0;
export let vertexes = [];
export let numsegs = 0;
export let segs = [];
export let numsectors = 0;
export let sectors = [];
export let numsubsectors = 0;
export let subsectors = [];
export let numnodes = 0;
export let nodes = [];
export let numlines = 0;
export let lines = [];
export let numsides = 0;
export let sides = [];

export let bmapwidth = 0;
export let bmapheight = 0;
export let blockmap = null; // Int16Array view, blockmap[i] = offset (words) for block i
export let blockmaplump = null; // Int16Array of the whole lump (incl. 4 header words)
export let bmaporgx = 0;
export let bmaporgy = 0;
export let blocklinks = [];

export let rejectmatrix = null;

// map things stored (not spawned) until M14
export let mapthings = [];

// --- struct factories (R5) ---
export function new_vertex_t() {
  return { x: 0, y: 0 };
}
export function new_sector_t() {
  return {
    floorheight: 0,
    ceilingheight: 0,
    floorpic: 0,
    ceilingpic: 0,
    lightlevel: 0,
    special: 0,
    tag: 0,
    soundtraversed: 0,
    soundtarget: null,
    blockbox: [0, 0, 0, 0],
    soundorg: { x: 0, y: 0, z: 0 },
    validcount: 0,
    thinglist: null,
    specialdata: null,
    linecount: 0,
    lines: null,
    index: 0, // added so R_PointInSubsector(...).sector.index works (01-PLAN M5)
  };
}
export function new_side_t() {
  return { textureoffset: 0, rowoffset: 0, toptexture: 0, bottomtexture: 0, midtexture: 0, sector: null };
}
export function new_line_t() {
  return {
    v1: null,
    v2: null,
    dx: 0,
    dy: 0,
    flags: 0,
    special: 0,
    tag: 0,
    sidenum: [0, 0],
    bbox: [0, 0, 0, 0],
    slopetype: 0,
    frontsector: null,
    backsector: null,
    validcount: 0,
    specialdata: null,
  };
}
export function new_seg_t() {
  return { v1: null, v2: null, offset: 0, angle: 0, sidedef: null, linedef: null, frontsector: null, backsector: null };
}
export function new_subsector_t() {
  return { sector: null, numlines: 0, firstline: 0 };
}
export function new_node_t() {
  return { x: 0, y: 0, dx: 0, dy: 0, bbox: [[0, 0, 0, 0], [0, 0, 0, 0]], children: [0, 0] };
}
export function new_mapthing_t() {
  return { x: 0, y: 0, angle: 0, type: 0, options: 0 };
}

function dvOf(bytes) {
  return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
}

function readName(bytes, ofs) {
  let s = '';
  for (let j = 0; j < 8; j++) {
    const c = bytes[ofs + j];
    if (c === 0) break;
    s += String.fromCharCode(c);
  }
  return s;
}

// port of m_bbox.c M_ClearBox / M_AddToBox (local helpers for P_GroupLines)
function M_ClearBox(box) {
  box[BOXTOP] = box[BOXRIGHT] = MININT;
  box[BOXBOTTOM] = box[BOXLEFT] = MAXINT;
}
function M_AddToBox(box, x, y) {
  if (x < box[BOXLEFT]) box[BOXLEFT] = x;
  else if (x > box[BOXRIGHT]) box[BOXRIGHT] = x;
  if (y < box[BOXBOTTOM]) box[BOXBOTTOM] = y;
  else if (y > box[BOXTOP]) box[BOXTOP] = y;
}

// port of p_setup.c P_LoadVertexes
export function P_LoadVertexes(lump) {
  numvertexes = W_LumpLength(lump) / 4; // sizeof(mapvertex_t)
  vertexes = new Array(numvertexes);
  const dv = dvOf(W_CacheLumpNum(lump));
  for (let i = 0; i < numvertexes; i++) {
    const v = new_vertex_t();
    v.x = dv.getInt16(i * 4, true) << FRACBITS;
    v.y = dv.getInt16(i * 4 + 2, true) << FRACBITS;
    vertexes[i] = v;
  }
}

// port of p_setup.c P_LoadSectors
export function P_LoadSectors(lump) {
  numsectors = W_LumpLength(lump) / 26; // sizeof(mapsector_t)
  sectors = new Array(numsectors);
  const data = W_CacheLumpNum(lump);
  const dv = dvOf(data);
  for (let i = 0; i < numsectors; i++) {
    const ofs = i * 26;
    const s = new_sector_t();
    s.index = i;
    s.floorheight = dv.getInt16(ofs, true) << FRACBITS;
    s.ceilingheight = dv.getInt16(ofs + 2, true) << FRACBITS;
    s.floorpic = R_FlatNumForName(readName(data, ofs + 4));
    s.ceilingpic = R_FlatNumForName(readName(data, ofs + 12));
    s.lightlevel = dv.getInt16(ofs + 20, true);
    s.special = dv.getInt16(ofs + 22, true);
    s.tag = dv.getInt16(ofs + 24, true);
    s.thinglist = null;
    sectors[i] = s;
  }
}

// port of p_setup.c P_LoadSideDefs
export function P_LoadSideDefs(lump) {
  numsides = W_LumpLength(lump) / 30; // sizeof(mapsidedef_t)
  sides = new Array(numsides);
  const data = W_CacheLumpNum(lump);
  const dv = dvOf(data);
  for (let i = 0; i < numsides; i++) {
    const ofs = i * 30;
    const sd = new_side_t();
    sd.textureoffset = dv.getInt16(ofs, true) << FRACBITS;
    sd.rowoffset = dv.getInt16(ofs + 2, true) << FRACBITS;
    sd.toptexture = R_TextureNumForName(readName(data, ofs + 4));
    sd.bottomtexture = R_TextureNumForName(readName(data, ofs + 12));
    sd.midtexture = R_TextureNumForName(readName(data, ofs + 20));
    sd.sector = sectors[dv.getInt16(ofs + 28, true)];
    sides[i] = sd;
  }
}

// port of p_setup.c P_LoadLineDefs
export function P_LoadLineDefs(lump) {
  numlines = W_LumpLength(lump) / 14; // sizeof(maplinedef_t)
  lines = new Array(numlines);
  const data = W_CacheLumpNum(lump);
  const dv = dvOf(data);
  for (let i = 0; i < numlines; i++) {
    const ofs = i * 14;
    const ld = new_line_t();
    ld.flags = dv.getInt16(ofs + 4, true);
    ld.special = dv.getInt16(ofs + 6, true);
    ld.tag = dv.getInt16(ofs + 8, true);
    const v1 = (ld.v1 = vertexes[dv.getInt16(ofs, true)]);
    const v2 = (ld.v2 = vertexes[dv.getInt16(ofs + 2, true)]);
    ld.dx = v2.x - v1.x;
    ld.dy = v2.y - v1.y;

    if (!ld.dx) ld.slopetype = ST_VERTICAL;
    else if (!ld.dy) ld.slopetype = ST_HORIZONTAL;
    else ld.slopetype = FixedDiv(ld.dy, ld.dx) > 0 ? ST_POSITIVE : ST_NEGATIVE;

    if (v1.x < v2.x) {
      ld.bbox[BOXLEFT] = v1.x;
      ld.bbox[BOXRIGHT] = v2.x;
    } else {
      ld.bbox[BOXLEFT] = v2.x;
      ld.bbox[BOXRIGHT] = v1.x;
    }
    if (v1.y < v2.y) {
      ld.bbox[BOXBOTTOM] = v1.y;
      ld.bbox[BOXTOP] = v2.y;
    } else {
      ld.bbox[BOXBOTTOM] = v2.y;
      ld.bbox[BOXTOP] = v1.y;
    }

    ld.sidenum[0] = dv.getInt16(ofs + 10, true);
    ld.sidenum[1] = dv.getInt16(ofs + 12, true); // 0xFFFF reads as -1

    ld.frontsector = ld.sidenum[0] !== -1 ? sides[ld.sidenum[0]].sector : null;
    ld.backsector = ld.sidenum[1] !== -1 ? sides[ld.sidenum[1]].sector : null;
    lines[i] = ld;
  }
}

// port of p_setup.c P_LoadSubsectors
export function P_LoadSubsectors(lump) {
  numsubsectors = W_LumpLength(lump) / 4; // sizeof(mapsubsector_t)
  subsectors = new Array(numsubsectors);
  const dv = dvOf(W_CacheLumpNum(lump));
  for (let i = 0; i < numsubsectors; i++) {
    const ss = new_subsector_t();
    ss.numlines = dv.getInt16(i * 4, true);
    ss.firstline = dv.getInt16(i * 4 + 2, true);
    subsectors[i] = ss;
  }
}

// port of p_setup.c P_LoadNodes
export function P_LoadNodes(lump) {
  numnodes = W_LumpLength(lump) / 28; // sizeof(mapnode_t)
  nodes = new Array(numnodes);
  const data = W_CacheLumpNum(lump);
  const dv = dvOf(data);
  for (let i = 0; i < numnodes; i++) {
    const ofs = i * 28;
    const no = new_node_t();
    no.x = dv.getInt16(ofs, true) << FRACBITS;
    no.y = dv.getInt16(ofs + 2, true) << FRACBITS;
    no.dx = dv.getInt16(ofs + 4, true) << FRACBITS;
    no.dy = dv.getInt16(ofs + 6, true) << FRACBITS;
    for (let j = 0; j < 2; j++) {
      no.children[j] = dv.getUint16(ofs + 24 + j * 2, true);
      for (let k = 0; k < 4; k++) {
        no.bbox[j][k] = dv.getInt16(ofs + 8 + j * 8 + k * 2, true) << FRACBITS;
      }
    }
    nodes[i] = no;
  }
}

// port of p_setup.c P_LoadSegs
export function P_LoadSegs(lump) {
  numsegs = W_LumpLength(lump) / 12; // sizeof(mapseg_t)
  segs = new Array(numsegs);
  const data = W_CacheLumpNum(lump);
  const dv = dvOf(data);
  for (let i = 0; i < numsegs; i++) {
    const ofs = i * 12;
    const li = new_seg_t();
    li.v1 = vertexes[dv.getInt16(ofs, true)];
    li.v2 = vertexes[dv.getInt16(ofs + 2, true)];
    li.angle = (dv.getInt16(ofs + 4, true) << 16) >>> 0; // BAM angle, unsigned (angle_t)
    const ldef = lines[dv.getInt16(ofs + 6, true)];
    li.linedef = ldef;
    const side = dv.getInt16(ofs + 8, true);
    li.sidedef = sides[ldef.sidenum[side]];
    li.frontsector = sides[ldef.sidenum[side]].sector;
    li.backsector = ldef.flags & ML_TWOSIDED ? sides[ldef.sidenum[side ^ 1]].sector : null;
    li.offset = dv.getInt16(ofs + 10, true) << 16;
    segs[i] = li;
  }
}

// port of p_setup.c P_LoadBlockMap
export function P_LoadBlockMap(lump) {
  const data = W_CacheLumpNum(lump);
  const dv = dvOf(data);
  const count = data.byteLength >> 1;
  // Read little-endian explicitly into an Int16Array (the C code byte-swaps in
  // place; on a little-endian host that is a no-op).
  blockmaplump = new Int16Array(count);
  for (let i = 0; i < count; i++) blockmaplump[i] = dv.getInt16(i * 2, true);

  bmaporgx = blockmaplump[0] << FRACBITS;
  bmaporgy = blockmaplump[1] << FRACBITS;
  bmapwidth = blockmaplump[2];
  bmapheight = blockmaplump[3];

  blockmap = blockmaplump.subarray(4); // blockmap[i] = word offset for block i
  blocklinks = new Array(bmapwidth * bmapheight).fill(null);
}

// port of p_setup.c P_GroupLines
export function P_GroupLines() {
  // look up sector number for each subsector
  for (let i = 0; i < numsubsectors; i++) {
    const ss = subsectors[i];
    ss.sector = segs[ss.firstline].sidedef.sector;
  }

  // count number of lines in each sector
  for (let i = 0; i < numlines; i++) {
    const li = lines[i];
    li.frontsector.linecount++;
    if (li.backsector && li.backsector !== li.frontsector) li.backsector.linecount++;
  }

  // build line tables for each sector
  const bbox = [0, 0, 0, 0];
  for (let i = 0; i < numsectors; i++) {
    const sector = sectors[i];
    M_ClearBox(bbox);
    sector.lines = [];
    for (let j = 0; j < numlines; j++) {
      const li = lines[j];
      if (li.frontsector === sector || li.backsector === sector) {
        sector.lines.push(li);
        M_AddToBox(bbox, li.v1.x, li.v1.y);
        M_AddToBox(bbox, li.v2.x, li.v2.y);
      }
    }
    if (sector.lines.length !== sector.linecount) throw new Error('P_GroupLines: miscounted');

    // set the degenmobj_t to the middle of the bounding box
    sector.soundorg.x = Math.trunc((bbox[BOXRIGHT] + bbox[BOXLEFT]) / 2);
    sector.soundorg.y = Math.trunc((bbox[BOXTOP] + bbox[BOXBOTTOM]) / 2);

    // adjust bounding box to map blocks
    let block = (bbox[BOXTOP] - bmaporgy + MAXRADIUS) >> MAPBLOCKSHIFT;
    sector.blockbox[BOXTOP] = block < bmapheight - 1 ? block : bmapheight - 1;
    block = (bbox[BOXBOTTOM] - bmaporgy + MAXRADIUS) >> MAPBLOCKSHIFT;
    sector.blockbox[BOXBOTTOM] = block >= 0 ? block : 0;
    block = (bbox[BOXRIGHT] - bmaporgx + MAXRADIUS) >> MAPBLOCKSHIFT;
    sector.blockbox[BOXRIGHT] = block < bmapwidth - 1 ? block : bmapwidth - 1;
    block = (bbox[BOXLEFT] - bmaporgx + MAXRADIUS) >> MAPBLOCKSHIFT;
    sector.blockbox[BOXLEFT] = block >= 0 ? block : 0;
  }
}

// port of p_setup.c P_LoadThings (stores mapthings only; no spawning until M14)
export function P_LoadThings(lump) {
  mapthings = [];
  const data = W_CacheLumpNum(lump);
  const dv = dvOf(data);
  const count = data.byteLength / 10; // sizeof(mapthing_t)
  for (let i = 0; i < count; i++) {
    const ofs = i * 10;
    const mt = new_mapthing_t();
    mt.x = dv.getInt16(ofs, true);
    mt.y = dv.getInt16(ofs + 2, true);
    mt.angle = dv.getInt16(ofs + 4, true);
    mt.type = dv.getInt16(ofs + 6, true);
    mt.options = dv.getInt16(ofs + 8, true);
    mapthings.push(mt);
  }
}

// port of p_setup.c P_SetupLevel (geometry load only; no game state / spawning)
// Doom 2 clone: commercial map naming (map01..map32). episode/skill unused here.
export function P_SetupLevel(episode, map, playermask, skill) {
  const lumpname = map < 10 ? `map0${map}` : `map${map}`;
  const lumpnum = W_GetNumForName(lumpname);

  // port of p_setup.c `gamemap = map;` (M10d: read by PIT_StompThing etc.)
  S.gamemap = map;

  // port of p_setup.c:607: S_Start (); — "Make sure all sounds are stopped
  // before Z_FreeTags". C calls it after G_InitNew set gamemap/gameepisode
  // (S_Start reads gamemap for the music number) and before the geometry
  // load; same order here.
  S_Start();

  // load map objects in order (doomdata.h map lump order)
  P_LoadBlockMap(lumpnum + ML_BLOCKMAP);
  P_LoadVertexes(lumpnum + ML_VERTEXES);
  P_LoadSectors(lumpnum + ML_SECTORS);
  P_LoadSideDefs(lumpnum + ML_SIDEDEFS);
  P_LoadLineDefs(lumpnum + ML_LINEDEFS);
  P_LoadSubsectors(lumpnum + ML_SSECTORS);
  P_LoadNodes(lumpnum + ML_NODES);
  P_LoadSegs(lumpnum + ML_SEGS);

  rejectmatrix = W_CacheLumpNum(lumpnum + ML_REJECT);

  P_GroupLines();

  // store things without spawning (M5)
  P_LoadThings(lumpnum + ML_THINGS);

  // port of p_setup.c:682: P_SpawnSpecials ();
  P_SpawnSpecials();
}