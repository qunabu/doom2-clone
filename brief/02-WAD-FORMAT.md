# 02 — WAD format (exact byte layouts)

All numbers are little-endian. `int16` is signed, `uint16` unsigned, `int32` signed. `char[8]` is a name padded with NUL bytes; compare names in UPPERCASE and stop at the first NUL.
Read with `DataView` (`getInt16(ofs, true)` etc.). Never use `TextDecoder` for names (bytes above 127 exist); use `String.fromCharCode` byte by byte.

Check any WAD with: `node tools/wad-inspect.mjs wad/DOOM2.WAD --lumps`.

## 1. Header (12 bytes, offset 0)

| ofs | type | field |
|---|---|---|
| 0 | char[4] | `IWAD` or `PWAD` |
| 4 | int32 | numlumps |
| 8 | int32 | infotableofs (offset of the directory) |

## 2. Directory (numlumps entries x 16 bytes, at infotableofs)

| ofs | type | field |
|---|---|---|
| 0 | int32 | filepos |
| 4 | int32 | size |
| 8 | char[8] | name |

Lookup rule (same as w_wad.c `W_CheckNumForName`): search from the LAST lump to the first, return the first match. Marker lumps (size 0) like `F_START` are real entries.

## 3. Map lumps

A map is the marker lump `MAP01` followed by exactly these 10 lumps in this order:
`THINGS, LINEDEFS, SIDEDEFS, VERTEXES, SEGS, SSECTORS, NODES, SECTORS, REJECT, BLOCKMAP` (p_setup.c ML_THINGS=1 .. ML_BLOCKMAP=10).

### THINGS (10 bytes each) — mapthing_t
| ofs | type | field |
|---|---|---|
| 0 | int16 | x |
| 2 | int16 | y |
| 4 | int16 | angle (degrees, 0 = east, 90 = north) |
| 6 | int16 | type (doomednum, see info.c mobjinfo) |
| 8 | int16 | options: 1 = skill 1-2, 2 = skill 3, 4 = skill 4-5, 8 = ambush (deaf), 16 = not in single player |

### LINEDEFS (14 bytes) — maplinedef_t
| ofs | type | field |
|---|---|---|
| 0 | uint16 | v1 |
| 2 | uint16 | v2 |
| 4 | int16 | flags: 1 BLOCKING, 2 BLOCKMONSTERS, 4 TWOSIDED, 8 DONTPEGTOP, 16 DONTPEGBOTTOM, 32 SECRET, 64 SOUNDBLOCK, 128 DONTDRAW, 256 MAPPED |
| 6 | int16 | special |
| 8 | int16 | tag |
| 10 | uint16 | sidenum[0] (front) |
| 12 | uint16 | sidenum[1] (back), 0xFFFF = none (C reads it as int16 -1) |

### SIDEDEFS (30 bytes) — mapsidedef_t
| ofs | type | field |
|---|---|---|
| 0 | int16 | textureoffset |
| 2 | int16 | rowoffset |
| 4 | char[8] | toptexture (`-` = none) |
| 12 | char[8] | bottomtexture |
| 20 | char[8] | midtexture |
| 28 | int16 | sector |

### VERTEXES (4 bytes) — mapvertex_t: int16 x, int16 y. Convert to fixed: `x << 16`.

### SEGS (12 bytes) — mapseg_t
int16 v1, int16 v2, int16 angle (BAM >> 16; convert: `(angle << 16) >>> 0`), int16 linedef, int16 side (0 front, 1 back), int16 offset (convert `<< 16`).

### SSECTORS (4 bytes) — mapsubsector_t: int16 numsegs, int16 firstseg.

### NODES (28 bytes) — mapnode_t
| ofs | type | field |
|---|---|---|
| 0 | int16 | x |
| 2 | int16 | y |
| 4 | int16 | dx |
| 6 | int16 | dy |
| 8 | int16[4] | bbox[0] (right child): top, bottom, left, right |
| 16 | int16[4] | bbox[1] (left child) |
| 24 | uint16 | children[0] (right/front) |
| 26 | uint16 | children[1] (left/back) |

Child with bit `0x8000` (NF_SUBSECTOR) set is a subsector index `child & 0x7FFF`. The root node is `numnodes - 1`.

### SECTORS (26 bytes) — mapsector_t
int16 floorheight, int16 ceilingheight, char[8] floorpic, char[8] ceilingpic, int16 lightlevel, int16 special, int16 tag.

### REJECT
Bit array, `numsectors * numsectors` bits. Bit `s1 * numsectors + s2` set = sector s2 can not see s1 (p_sight.c P_CheckSight uses it). Byte = bitnum >> 3, bit = 1 << (bitnum & 7).

### BLOCKMAP (array of int16 words)
word 0 bmaporgx, word 1 bmaporgy, word 2 bmapwidth (columns), word 3 bmapheight (rows), then `width*height` offsets (in WORDS from the start of the lump). Each list: first word 0, then linedef numbers, terminated by -1 (0xFFFF). Block size 128 units (MAPBLOCKSHIFT = FRACBITS + 7).

## 4. Graphics

### PLAYPAL: 14 palettes x 768 bytes (R,G,B per color).
Palette 0 = normal. 1-8 = red (damage, strength), 9-12 = yellow (item pickup), 13 = green (radiation suit). See st_stuff.c ST_doPaletteStuff.

### COLORMAP: 34 maps x 256 bytes.
Map 0 = full bright ... map 31 = darkest. Map 32 = invulnerability (grayscale). Map 33 = all black. Lookup: `colormaps[map*256 + paletteIndex]`.

### Picture / patch format (used by wall patches, sprites, menus, status bar, fonts, TITLEPIC)
| ofs | type | field |
|---|---|---|
| 0 | int16 | width |
| 2 | int16 | height |
| 4 | int16 | leftoffset |
| 6 | int16 | topoffset |
| 8 | int32[width] | columnofs (from the start of the lump) |

Each column is a list of posts:
`uint8 topdelta` (0xFF = end of column), `uint8 length`, `uint8 unused`, `uint8[length] pixels`, `uint8 unused`.
Pixels not covered by a post are transparent.

### PNAMES: int32 count, then count x char[8] patch names (index = patch number used by TEXTURE1/2).

### TEXTURE1 / TEXTURE2 (Doom II has only TEXTURE1)
int32 numtextures, int32 offsets[numtextures] (from lump start). At each offset, maptexture_t:

| ofs | type | field |
|---|---|---|
| 0 | char[8] | name |
| 8 | int32 | masked (ignore) |
| 12 | int16 | width |
| 14 | int16 | height |
| 16 | int32 | columndirectory (ignore) |
| 20 | int16 | patchcount |
| 22 | mappatch_t[patchcount] | 10 bytes each: int16 originx, int16 originy, int16 patch (PNAMES index), int16 stepdir (ignore), int16 colormap (ignore) |

Texture numbering: TEXTURE1 entries first (0..n1-1), then TEXTURE2 (n1..). Texture 0 (`AASHITTY` / `AASTINKY`) is the "no texture" texture: sidedef name `-` maps to texture 0 and is never drawn.

### Flats: raw 64x64 = 4096 bytes, row-major (index = y*64 + x). Every lump strictly between `F_START` and `F_END` (also `FF_START`/`FF_END`) with size 4096. Markers `F1_START`, `F1_END`, `F2_START`, `F2_END`, `F3_START`, `F3_END` are size 0 and are skipped.

### Sprites: every lump between `S_START` and `S_END` (also `SS_START`/`SS_END`).
Name = 4-letter sprite + frame letter (`A`=0) + rotation digit (`0` = one image for all angles, `1`..`8` = view angles). An optional second pair (frame letter + rotation) means the same image is used mirrored for that rotation. Example: `TROOA2A8` = frame A rotation 2, and frame A rotation 8 mirrored. Port r_things.c R_InitSpriteDefs / R_InstallSpriteLump exactly.

### Sky: texture `SKY1` for MAP01-MAP11, `SKY2` MAP12-20, `SKY3` MAP21+ (g_game.c G_DoLoadLevel, commercial). Sector flat `F_SKY1` means sky.

## 5. Sound

### DS* lumps (DMX digital sound): the sound effects. Use these. Ignore DP* (PC speaker).
| ofs | type | field |
|---|---|---|
| 0 | uint16 | format = 3 |
| 2 | uint16 | sample rate (usually 11025) |
| 4 | uint32 | number of samples (includes 16 padding bytes at the start and 16 at the end) |
| 8 | uint8[] | samples, unsigned 8-bit (128 = silence) |

Play samples `[8+16 .. 8+numsamples-16)`. Convert: `(byte - 128) / 128`.
Lump name = `DS` + sfx name from sounds.c S_sfx (e.g. `pistol` -> `DSPISTOL`).

### D_* lumps: music in MUS format (MAP01 = `D_RUNNIN`, see sounds.c S_music and g_game.c / s_sound.c S_Start for the commercial mapping). Format in `06-ASSETS.md` section 5.

## 6. Lumps you ignore
`ENDOOM, GENMIDI, DMXGUS, DEMO1, DEMO2, DEMO3, DP*` (PC speaker sounds), `DMENUPIC`, `ENDOOM`.
