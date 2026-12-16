# 11 — M6 part 2 and part 3 split into small tasks

"M6 part 2" (all of r_bsp.c) was too large for one worker: three workers used 80 tool calls
each reading files and wrote nothing. Do these eight tasks instead, one per session or worker,
in order. Each has its own DONE marker.

## Rules for every small task

- Read PROGRESS.md only with `grep -n "M6" PROGRESS.md`; do not read the whole file.
- Do not read 00-BRIEF.md or other brief files. The facts below are enough. If you need a
  porting rule, read only that section of brief/03-PORTING-RULES.md (grep for its heading).
- Do not read whole C files. Read only the line ranges given (read_file with offset and limit).
  All C files are in references/DOOM/linuxdoom-1.10/.
- Do not read whole JS files over 200 lines. Use grep_search to find the export you need.
- Write code by your 8th tool call at the latest. Then run `node --test game/tests/*.test.mjs`.
- Log the steps, the test command and its output in PROGRESS.md under "## M6 part 2", and
  finish with "## <marker> DONE" (for example "## M6e DONE").

## Facts already established (do not look them up again)

Existing JS (from M5 and M6 part 1):

- `S` in game/src/doomstat.js holds globals written by more than one file. It already has
  validcount, sscount, walllights, viewx, viewy, viewz, viewangle, viewcos, viewsin,
  extralight, fixedcolormap and the dc_* column state: dc_colormapOfs, dc_x, dc_yl, dc_yh,
  dc_iscale, dc_texturemid, dc_source (a Uint8Array) and dc_sourceOfs (offset into it).
- r_main.js exports viewwidth, viewheight, centerx, centery, centerxfrac, centeryfrac,
  projection, clipangle, viewangletox, xtoviewangle, yslope, distscale, scalelight, zlight,
  scalelightfixed, colfunc, framecount, and R_PointToAngle, R_PointToDist,
  R_ScaleFromGlobalAngle, R_RenderPlayerView. It also exports rw_normalangle and rw_distance,
  but r_segs.c writes them, so task M6f moves them into S.
- r_draw.js: R_DrawColumn reads S.dc_*; columnofs, ylookup, viewwindowx, viewwindowy.
- r_data.js: textures[], texturepixels[tex] (Uint8Array, column-major), textureheight[]
  (fixed_t), texturetranslation[], colormaps (Uint8Array). `R_GetColumn(tex, col)` returns an
  OFFSET into texturepixels[tex]. So C `dc_source = R_GetColumn(t, c)` becomes
  `S.dc_source = texturepixels[t]; S.dc_sourceOfs = R_GetColumn(t, c);`.
- r_sky.js: skyflatnum, skytexture, skytexturemid.
- r_things.js: screenheightarray, negonearray (arrays filled by R_ExecuteSetViewSize).
  R_AddSprites does not exist yet.
- p_setup.js arrays: vertexes, segs, sectors, subsectors, nodes, lines, sides, numnodes,
  numsubsectors. Fields:
  - seg: v1, v2, offset, angle, sidedef, linedef, frontsector, backsector
  - node: x, y, dx, dy, bbox[2][4], children[2]
  - subsector: sector, numlines, firstline
  - sector: floorheight, ceilingheight, floorpic, ceilingpic, lightlevel
  - side: textureoffset, rowoffset, toptexture, bottomtexture, midtexture, sector
  - line: flags, sidenum, v1, v2, dx, dy
  - Constants: BOXTOP=0, BOXBOTTOM=1, BOXLEFT=2, BOXRIGHT=3, ML_DONTPEGTOP=8, ML_DONTPEGBOTTOM=16,
    ML_MAPPED=256. NF_SUBSECTOR=0x8000 is exported from r_main.js.
- Current stubs: r_bsp.js R_RenderBSPNode; r_segs.js R_ClearClipSegs and R_ClearDrawSegs
  (wrong file: they belong to r_bsp.c, so M6f moves them); r_plane.js R_InitPlanes,
  R_ClearPlanes, R_DrawPlanes. R_DrawPlanes stays a stub until M7.

C constants: MAXDRAWSEGS=256, MAXSEGS=32, MAXVISPLANES=128, MAXOPENINGS=SCREENWIDTH*64,
SIL_NONE=0, SIL_BOTTOM=1, SIL_TOP=2, SIL_BOTH=3, HEIGHTBITS=12, HEIGHTUNIT=1<<12, MAXSHORT=0x7fff.

Pointer decisions (follow these exactly):

- Light tables are integer OFFSETS into colormaps (level*256), never subarray views. So
  `dc_colormap = walllights[index]` becomes `S.dc_colormapOfs = S.walllights[index]`.
- Pointers that cross files and are written by more than one file go in S as integers:
  S.ds_p (index into drawsegs), S.lastopening (index into openings), S.floorplane and
  S.ceilingplane (visplane objects or null), S.rw_normalangle, S.rw_distance.
- `newend` (r_bsp.c) is a module-level index into solidsegs.
- `drawsegs` is an array of MAXDRAWSEGS objects created once:
  `{curline, x1, x2, scale1, scale2, scalestep, silhouette, bsilheight, tsilheight,
  sprtopclip, sprtopclipOfs, sprbottomclip, sprbottomclipOfs, maskedtexturecol,
  maskedtexturecolOfs}`. Each short* field is an (array, offset) pair; NULL is `null`.
  The offset may be negative, because C stores `lastopening - x1`. Reading `ptr[x]` becomes
  `arr[ofs + x]`.
- `openings` is an Int16Array(MAXOPENINGS); floorclip and ceilingclip are
  Int16Array(SCREENWIDTH). All three live in r_plane.js.
- visplane_t is an object `{height, picnum, lightlevel, minx, maxx, top, bottom}`. top and
  bottom are Uint8Array(SCREENWIDTH + 2), and C index x is stored at [x + 1], so C's
  top[-1] and top[SCREENWIDTH] (the pads) are [0] and [SCREENWIDTH + 1]. Always write
  `pl.top[x + 1]`. Create the MAXVISPLANES objects once; `lastvisplane` is an index.

## Task M6e — light tables as offsets (marker: M6e)

In game/src/r_main.js, R_InitLightTables stores `colormaps.subarray(...)` views in zlight.
R_ExecuteSetViewSize does the same in scalelight. Change both to store the integer offset
`level * 256`. Use grep_search to find both lines; do not read the whole file.
Test (game/tests/r_light.test.mjs): after R_InitLightTables and R_ExecuteSetViewSize (copy
the setup from game/tests/r_main_m6d.test.mjs), every zlight[i][j] and scalelight[i][j] is an
integer, a multiple of 256, and between 0 and 31*256.

## Task M6f — r_bsp.c clip lists (marker: M6f)

Port from r_bsp.c: the globals (lines 40-60), R_ClearDrawSegs (68-72), cliprange_t and
solidsegs (75-100), R_ClipSolidWallSegment (101-196), R_ClipPassWallSegment (197-244) and
R_ClearClipSegs (245-258) into game/src/r_bsp.js.
- Delete R_ClearClipSegs and R_ClearDrawSegs from r_segs.js and change the import in
  r_main.js to take them from r_bsp.js.
- R_StoreWallRange does not exist yet. Add an empty exported
  `R_StoreWallRange(start, stop)` to r_segs.js marked "// TODO M6i".
- Add ds_p, lastopening, floorplane, ceilingplane, rw_normalangle and rw_distance to S.
  Remove the rw_normalangle/rw_distance exports from r_main.js and make
  R_ScaleFromGlobalAngle read S.rw_normalangle and S.rw_distance.
- Export solidsegs, the newend getter, drawsegs, curline, sidedef, linedef, frontsector and
  backsector from r_bsp.js. r_segs.js reads them later.
Test (game/tests/r_bsp.test.mjs): after setting viewwidth via R_ExecuteSetViewSize,
R_ClearClipSegs() gives solidsegs[0] = {first: -0x7fffffff, last: -1}, solidsegs[1] =
{first: 320, last: 0x7fffffff} and newend 2. Then R_ClipSolidWallSegment(10, 20) gives
newend 3 and solidsegs[1] = {first: 10, last: 20}.

## Task M6g — visplane storage (marker: M6g)

Port from r_plane.c: the globals (lines 40-100), R_InitPlanes (101-120), R_ClearPlanes
(185-217), R_FindPlane (218-265) and R_CheckPlane (266-330) into game/src/r_plane.js. Leave
R_MapPlane, R_MakeSpans and R_DrawPlanes for M7. R_DrawPlanes stays an empty stub.
Test (game/tests/r_plane.test.mjs): after R_ExecuteSetViewSize and R_ClearPlanes, calling
R_FindPlane(0, 5, 160) twice returns the same object and lastvisplane is 1. R_FindPlane with
a different height returns a new object. R_CheckPlane(pl, 10, 20) on a fresh plane returns
the same plane.

## Task M6h — r_bsp.c BSP walker (marker: M6h)

Port from r_bsp.c: R_AddLine (259-380), R_CheckBBox with its checkcoord table (381-496),
R_Subsector (497-551) and R_RenderBSPNode (552-580) into game/src/r_bsp.js. Replace the stub.
- R_Subsector calls R_FindPlane (from r_plane.js; write S.floorplane and S.ceilingplane) and
  R_AddSprites. R_AddSprites does not exist: add an empty exported `R_AddSprites(sec)` to
  r_things.js marked "// TODO M8".
- R_AddLine calls R_StoreWallRange through R_ClipSolidWallSegment and R_ClipPassWallSegment.
  It is still the empty stub from M6f, and that is fine.
Test (game/tests/r_bsp.test.mjs, add a second test): load MAP01 like
game/tests/p_setup.test.mjs does and put the view at player 1 start. Then call
R_ClearClipSegs(), R_ClearDrawSegs(), R_ClearPlanes() and R_RenderBSPNode(numnodes - 1).
It must not throw, and S.sscount must be > 0.

## Task M6i — r_segs.c globals and R_RenderSegLoop (marker: M6i)

Port from r_segs.c: the globals (lines 30-100) and R_RenderSegLoop with HEIGHTBITS/HEIGHTUNIT
(203-374) into game/src/r_segs.js. R_RenderMaskedSegRange (103-202) is M8: add it as an
empty exported stub marked "// TODO M8".
- Light: `S.dc_colormapOfs = S.walllights[index]`.
- Texture: `S.dc_source = texturepixels[tex]; S.dc_sourceOfs = R_GetColumn(tex, col)`.
- Visplane marks: `S.ceilingplane.top[rw_x + 1] = top`, and the same for bottom and
  floorplane.
- Call colfunc from r_main.js, not R_DrawColumn directly.
Test: the existing tests still pass, and `import('../src/r_segs.js')` works (add a one-line
test to game/tests/r_bsp.test.mjs).

## Task M6j — R_StoreWallRange, first half (marker: M6j)

Port R_StoreWallRange from r_segs.c lines 375-605 into game/src/r_segs.js. This half covers
the overflow check, the distance, the scale and the texture boundaries. Replace the M6f stub.
End the function where line 605 ends, with a comment "// TODO M6k: r_segs.c lines 606-746".
The function must still return normally.
Test: the M6h BSP test still passes. Add an assertion that after R_RenderBSPNode, S.ds_p is
still 0. The drawseg is only advanced in the second half.

## Task M6k — R_StoreWallRange, second half (marker: M6k)

Continue R_StoreWallRange from r_segs.c lines 606-746: the masked texture tables, rw_offset,
the light table, the plane checks, the texture edge steps, the R_RenderSegLoop call, the
sprite clip info and `S.ds_p++`. Use the drawseg (array, offset) pairs from the facts above.
Use grep_search for "TODO M6k" to find where to continue; do not reread lines 375-605.
Test: in the M6h BSP test, after R_RenderBSPNode, S.ds_p > 0. Also check that the view area
of the framebuffer (rows 0-167) has at least 1000 non-zero pixels.

## Task M6l — camera and screenshot (marker: M6l)

Do steps M6.2 and the M6 checks from brief/01-PLAN.md (read only lines 91-101):
- Add a temporary camera in main.js behind `?cam=1`. Put a fake player mobj at player 1
  start (x, y, angle, z = floor + 41*FRACUNIT) and call R_RenderPlayerView every frame.
- Take the screenshot game/shots/M06-walls.png with chrome-devtools (http.server on port
  8100 is already running). It should show textured walls with correct perspective. Floors
  and ceilings are still empty, which is expected.
- Check that the console shows no exception for 10 seconds.
When M6e-M6l are all DONE, write "## M6 part 2 DONE" and then "## M6 DONE".
