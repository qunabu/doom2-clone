# 12 — M8 split into small tasks

M8 (sprites and masked walls) was too large for one worker: four worker runs made no
progress and wrote nothing. Do these eight tasks instead, one per worker, in order.
Each has its own DONE marker.

## Rules for every small task

- Read PROGRESS.md only with `grep -nE "^## M8|^### M8|^BLOCKED" PROGRESS.md`; do not read
  the whole file.
- Do not read 00-BRIEF.md or other brief files. The facts below are enough. If you need a
  porting rule, read only that section of brief/03-PORTING-RULES.md (grep for its heading).
- Do not read whole C files. Read only the line ranges given (read_file with offset and
  limit). All C files are in references/DOOM/linuxdoom-1.10/.
- Do not read whole JS files over 200 lines. Use grep_search to find the export you need.
- Write code by your 8th tool call at the latest. Then run `node --test game/tests/*.test.mjs`.
- Log the steps, the test command and its output in PROGRESS.md under "## M8", and finish
  with "## <marker> DONE" (for example "## M8c DONE").
- When M8h is done, also write the line "## M8 DONE" and set the M8 status table row to done.

## Facts already established (do not look them up again)

Existing JS (from M0-M7):

- `S` in game/src/doomstat.js holds globals written by more than one file. It already has
  validcount, sscount, walllights, viewx, viewy, viewz, viewangle, viewcos, viewsin,
  extralight, fixedcolormap and the dc_* column state: dc_colormapOfs, dc_x, dc_yl, dc_yh,
  dc_iscale, dc_texturemid, dc_source (a Uint8Array) and dc_sourceOfs (offset into it).
- r_main.js exports viewwidth, viewheight, centerx, centery, centerxfrac, centeryfrac,
  projection, clipangle, viewangletox, xtoviewangle, yslope, distscale, scalelight, zlight,
  scalelightfixed, colfunc, basecolfunc, fuzzcolfunc, transcolfunc, framecount,
  R_PointToAngle, R_PointToDist, R_ScaleFromGlobalAngle, R_RenderPlayerView, R_Init,
  R_ExecuteSetViewSize, R_PointInSubsector, NF_SUBSECTOR. R_ExecuteSetViewSize already wires
  colfunc = basecolfunc = R_DrawColumn, fuzzcolfunc = R_DrawFuzzColumn,
  transcolfunc = R_DrawTranslatedColumn (r_main.js lines 407-414). R_RenderPlayerView
  already calls R_ClearSprites() and R_DrawMasked() — both are empty stubs today.
- r_draw.js: R_DrawColumn reads S.dc_*; columnofs, ylookup, viewwindowx, viewwindowy,
  R_InitBuffer, R_DrawSpan. Stubs to replace in M8g: R_DrawFuzzColumn, R_DrawTranslatedColumn.
  (R_DrawColumnLow, R_DrawSpanLow, R_InitTranslationTables are also stubs; only the first
  two of M8g's three functions are needed now.)
- r_data.js: firstspritelump, lastspritelump, numspritelumps, spritewidth[], spriteoffset[],
  spritetopoffset[] (fixed_t), texturepixels[], colormaps, R_GetColumn(tex, col) returns an
  OFFSET into texturepixels[tex].
- r_things.js: sprites[], numsprites, R_InstallSpriteLump, R_InitSpriteDefs, negonearray[],
  screenheightarray[], R_InitSprites. Stubs to replace: R_ClearSprites() (line 108, TODO M8),
  R_AddSprites(sec) (line 111, TODO M8).
- r_bsp.js: drawsegs (array of MAXDRAWSEGS objects), R_ClearDrawSegs, R_RenderBSPNode,
  R_Subsector. Each drawseg has curline, x1, x2, scale1, scale2, scalestep, silhouette,
  bsilheight, tsilheight, sprtopclip, sprtopclipOfs, sprbottomclip, sprbottomclipOfs,
  maskedtexturecol, maskedtexturecolOfs. Each short* field is an (array, offset) pair; NULL
  is `null`; reading `ptr[x]` becomes `arr[ofs + x]` (the offset may be negative).
- r_plane.js: openings is an Int16Array(MAXOPENINGS); floorclip and ceilingclip are
  Int16Array(SCREENWIDTH). R_DrawPlanes is done (M7).
- r_segs.js: R_RenderSegLoop, R_StoreWallRange are done. Stub to replace in M8e:
  R_RenderMaskedSegRange() (line 108, TODO M8).
- p_setup.js: mapthings[] of `{ x, y, angle, type, options }` — x, y, angle, type are the
  raw int16 values from the map (x/y in map units, angle in degrees 0-359). P_SetupLevel
  does NOT spawn anything. `new_sector_t()` (line 87) creates sector objects; they have no
  thinglist field yet.
- gen/info.js: `states` array of `{ sprite, frame, tics, action, nextstate, misc1, misc2 }`
  (frame keeps the FF_FULLBRIGHT bit 32768); `mobjinfo` array of
  `{ doomednum, spawnstate, spawnhealth, ... }`. SPR_* constants are in the same file.
- main.js: the `?cam=1` camera builds a fake player at the player 1 start and calls
  R_RenderPlayerView every frame. It accepts `?x=/?y=/?ang=` (map units / degrees) and
  `?debug=1`.

C constants and layouts:

- MAXVISSPRITES = 128 (r_things.h line 31).
- patch_t (r_defs.h lines 352-364): `{short width; short height; short leftoffset;
  short topoffset; int columnofs[8];}` — only columnofs[width] is used, and columnofs[0]
  is the byte offset of the first column's data from the start of the patch. In JS the
  patch is a Uint8Array; read these with a DataView (see R_InitSpriteLumps in r_data.js).
- post_t / column_t (r_defs.h lines 283-292): `{byte topdelta; byte length;}` then the
  pixel bytes. In JS: a Uint8Array where column[0] is topdelta, column[1] is length.
- vissprite_t (r_defs.h lines 375-409).
- In C, mfloorclip and mceilingclip (r_things.c lines 345-346) are `short*` pointers set
  by R_RenderMaskedSegRange (r_segs.c lines 140-141) from ds->sprbottomclip / ds->sprtopclip,
  which point into r_plane.js's `openings`. In JS they are cross-file state: store them in
  S as (array, offset) pairs — S.mfloorclip / S.mfloorclipOfs and S.mceilingclip /
  S.mceilingclipOfs. Reading `mfloorclip[x]` becomes `S.mfloorclip[S.mfloorclipOfs + x]`.
- spryscale and sprtopscreen (r_things.c lines 348-349) are written by R_DrawVisSprite and
  read by R_DrawMaskedColumn, both in r_things.js: keep them as module-level `let` in
  r_things.js. Same for vissprite_p and overflowsprite (all r_things.js-internal):
  module-level state, with read-only getters where other files need to see them.
- dc_translation is a new dc_* field: add S.dc_translation (an offset into translationtables,
  or null). translationtables is a module-level `let` in r_draw.js, an empty array until
  M8g ports R_InitTranslationTables.

Pointer decisions (follow these exactly):

- Display mobjs live in a NEW file game/src/p_display.js. A display mobj is a plain object
  `{ x, y, z, angle, sprite, frame, flags, snext }` (fixed_t x/y/z, angle_t angle, sprite
  and frame are indices into states/sprites). Add `thinglist: null` to new_sector_t() in
  p_setup.js and link display mobjs through snext (head insertion, like C's P_SpawnMobj).
- R_AddSprites(sec) iterates sec.thinglist — nothing else.

## Task M8a — display mobjs (marker: M8a)

Create game/src/p_display.js with `P_SpawnDisplayMobjs()`:
- For every entry in mapthings (p_setup.js): find the mobjinfo entry whose doomednum equals
  mt.type; skip the mapthing if there is none (this skips player starts and other non-mobj
  types). Otherwise create a display mobj: x = mt.x << 16, y = mt.y << 16,
  z = R_PointInSubsector(x, y).sector.floorheight,
  angle = (ANG45 * Math.floor(mt.angle / 45)) >>> 0 (ANG45 from tables.js),
  state = mobjinfo[spawnstate] -> sprite = states[mi.spawnstate].sprite,
  frame = states[mi.spawnstate].frame, flags = 0, snext = null.
- Link it into the sector's thinglist (head insertion).
- Add `thinglist: null` to new_sector_t() in p_setup.js.
- Call P_SpawnDisplayMobjs() in main.js right after P_SetupLevel in the `?cam=1` branch.
Test (game/tests/p_display.test.mjs): load MAP01 like game/tests/p_setup.test.mjs does,
call P_SpawnDisplayMobjs(), then assert the total number of display mobjs across all
sectors equals the number of mapthings whose type has a mobjinfo with matching doomednum,
and that each mobj's sprite/frame equal states[mobjinfo.spawnstate].sprite/frame for its
type. Also assert the player-start type 1 is skipped if no mobjinfo claims doomednum 1.

## Task M8b — vissprite storage, R_ClearSprites, R_NewVisSprite (marker: M8b)

Port from r_things.c: the globals vissprites / vissprite_p / overflowsprite (lines 289-290,
326), R_ClearSprites (317-327) and R_NewVisSprite (328-344) into game/src/r_things.js,
replacing the R_ClearSprites stub. The vissprite_t struct (r_defs.h lines 375-409) becomes
an object factory; create the MAXVISSPRITES = 128 objects once. prev/next pointers are
indices into vissprites (or -1 for null). Export a getVisspriteP() getter and the
vissprites array.
Test (game/tests/r_things.test.mjs, create it if missing): after R_ClearSprites(),
getVisspriteP() is 0; 128 calls to R_NewVisSprite() return 128 distinct objects and
getVisspriteP() is 128; the 129th call returns the overflowsprite object.

## Task M8c — R_DrawMaskedColumn and R_DrawVisSprite (marker: M8c)

Port from r_things.c: R_DrawMaskedColumn (351-388) and R_DrawVisSprite (390-443) into
game/src/r_things.js.
- Add S.mfloorclip / S.mfloorclipOfs / S.mceilingclip / S.mceilingclipOfs and
  S.dc_translation to doomstat.js.
- Add `translationtables` as a module-level `let` (empty array) in r_draw.js and export a
  getter; R_InitTranslationTables (M8g) will fill it.
- Port the byte arithmetic EXACTLY as written, including the `+ 3` (column data start) and
  `+ column->length + 4` (advance) offsets — they are faithful to C's post_t layout
  (topdelta, length, then data) and must not be "fixed".
- R_DrawVisSprite: `patch = W_CacheLumpNum(vis->patch + firstspritelump, PU_CACHE)` becomes
  W_CacheLumpNum(vis.patch + firstspritelump); read width/leftoffset/topoffset/columnofs
  from the patch with a DataView. The MF_TRANSLATION branch sets
  S.dc_translation = translationtablesOfs - 256 + ((flags & MF_TRANSLATION) >> (MF_TRANSSHIFT - 8))
  (translationtablesOfs is the offset of translationtables' base; MF_TRANSLATION and
  MF_TRANSSHIFT are in gen/info.js — grep for them).
Test: add to game/tests/r_things.test.mjs: build a small fake column buffer in a
Uint8Array (topdelta 0, length 2, two pixels), set up S.dc_* and fake mfloorclip/mceilingclip
pairs into a scratch Int16Array, call R_DrawMaskedColumn and assert dc_yl/dc_yh were clamped
to the clip values. Then assert R_DrawVisSprite on a real vissprite built from a real MAP01
sprite lump does not throw.

## Task M8d — R_ProjectSprite and R_AddSprites (marker: M8d)

Port from r_things.c: R_ProjectSprite (447-612) and R_AddSprites (609-645) into
game/src/r_things.js, replacing the R_AddSprites stub. R_ProjectSprite fills a vissprite
from a display mobj: uses R_PointToAngle, R_PointToDist, R_ScaleFromGlobalAngle (r_main.js),
spritewidth/spriteoffset/spritetopoffset (r_data.js) and the sprites[] spriteframe table
(r_things.js) to pick the rotation frame. Port the angle/rotation logic exactly.
Test (add to game/tests/r_things.test.mjs): after loading MAP01, spawning display mobjs
(M8a) and running the M6h-style BSP pass (R_ClearClipSegs, R_ClearDrawSegs, R_ClearPlanes,
R_RenderBSPNode(numnodes - 1) — copy the setup from game/tests/r_bsp.test.mjs),
getVisspriteP() > 0.

## Task M8e — R_RenderMaskedSegRange (marker: M8e)

Port from r_segs.c lines 103-202 into game/src/r_segs.js, replacing the stub (line 108).
It computes the sprite clip columns per drawseg and sets ds->sprtopclip / ds->sprbottomclip
(the (array, offset) pairs into openings that already exist on drawsegs from M6) and
S.mfloorclip / S.mceilingclip (lines 140-141 of the C).
Test: the existing tests still pass. Add to game/tests/r_bsp.test.mjs (or r_segs test):
after the M6h-style BSP pass, at least one drawseg with a masked texture has non-null
sprtopclip and sprbottomclip.

## Task M8f — R_SortVisSprites and R_DrawSprite (marker: M8f)

Port from r_things.c: R_SortVisSprites (784-841) and R_DrawSprite (839-957) into
game/src/r_things.js. R_DrawSprite clips the sprite against the drawsegs (using the
sprtopclip/sprbottomclip/maskedtexturecol pairs) and calls R_DrawVisSprite.
Test: after the M8d BSP pass plus R_SortVisSprites, the vissprites are in non-decreasing
order of their C sort key (x1 for equal z). R_DrawSprite on the sorted list does not throw.

## Task M8g — R_DrawMasked, fuzz/translated columns, translation tables (marker: M8g)

Port into game/src/r_draw.js, replacing the stubs: R_DrawFuzzColumn (r_draw.c lines
285-384), R_DrawTranslatedColumn (385-458) and R_InitTranslationTables (459-483).
R_InitTranslationTables fills the module-level translationtables in r_draw.js.
Port R_DrawMasked from r_things.c lines 955-989 into game/src/r_things.js, replacing the
stub: it sorts the vissprites, draws them with R_DrawSprite, and at line 985 calls
R_DrawPlayerSprites — leave that call as `// TODO M10: R_DrawPlayerSprites (no player_t yet)`
and do NOT call it (R_DrawPlayerSprites is M8h).
Call R_InitTranslationTables() from R_Init in r_main.js (C r_main.c line 790).
Test: full R_RenderPlayerView on MAP01 (copy the camera setup from main.js into the test)
does not throw, and the framebuffer view area (rows 0-167) has at least 1000 non-zero
pixels. Also assert translationtables has 34 entries.

## Task M8h — R_DrawPSprite, R_DrawPlayerSprites, screenshot (marker: M8)

Port from r_things.c: R_DrawPSprite (643-745) and R_DrawPlayerSprites (746-786) into
game/src/r_things.js and export them, but do NOT wire them into R_DrawMasked (the call
site stays the M8g TODO comment — there is no player_t until M10). Log in PROGRESS.md that
the port is complete but unwired by design.
Then do the M8 check from brief/01-PLAN.md (read only lines 103-111):
- Serve the repo root over HTTP if nothing is listening on port 8100
  (`python3 -m http.server 8100`, background).
- With chrome-devtools MCP, open the game URL with `?cam=1` (add `?x=&y=&ang=` if the
  player 1 start view shows no monsters), wait for a few frames, and save the screenshot
  to game/shots/M08-sprites.png. It must show monsters and items standing at their map
  positions, front-facing when they face the camera, clipped correctly behind walls.
- Check the console shows no exception for 10 seconds.
When the screenshot and checks pass, write "## M8 DONE" and set the M8 status row to done.