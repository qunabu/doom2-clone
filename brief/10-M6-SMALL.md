# 10 — M6 part 1 split into small tasks

M6 part 1 was too large for one session: the context filled up before any code was written.
Do these four tasks instead, one per session or worker, in order. Each has a DONE marker.

## Rules for every small task

- Read PROGRESS.md only with `grep -n "M6" PROGRESS.md`; do not read the whole file.
- Do not read whole C files. Read only the line ranges given below (read_file with offset and limit).
- Do not read brief files except the sections named in the task.
- Write code by your 8th tool call at the latest. Then run `node --test game/tests/*.test.mjs`.
- Log the test command and output in PROGRESS.md under "## M6 part 1" and finish with the DONE marker.

## Facts already established (do not look them up again)

- `SlopeDiv` is in tables.c line 50 (SLOPERANGE=2048, SLOPEBITS=11, DBITS=5). Put it in game/src/tables.js or next to the generated tables; export it.
- r_main.c constants: LIGHTSCALESHIFT=12, LIGHTLEVELS=16, LIGHTSEGSHIFT=4, MAXLIGHTSCALE=48, MAXLIGHTZ=128, LIGHTZSHIFT=20, NUMCOLORMAPS=32, DISTMAP=2.
- Globals written by several C files go in `S` (doomstat.js): validcount, sscount, walllights, viewx, viewy, viewz, viewangle, viewcos, viewsin, extralight, fixedcolormap.
- screenblocks = 10, detailLevel = 0. View window 320x168.
- finesine/finetangent/tantoangle are in game/src/gen/tables.js. FixedMul/FixedDiv in game/src/m_fixed.js.

## Task M6a — point and angle math (marker: M6a)

Port from references/DOOM/linuxdoom-1.10/r_main.c: R_PointToAngle (lines 292-377), R_PointToAngle2 (378-391), R_PointToDist (392-452), R_ScaleFromGlobalAngle (453-508), and SlopeDiv from tables.c (lines 45-65).
Add game/tests/r_main.test.mjs: R_PointToAngle2(0,0,1<<16,0) === 0; R_PointToAngle2(0,0,0,1<<16) === 0x3FFFFFFF (ANG90-1, as in the C code); R_PointToAngle2(0,0,-(1<<16),0) === 0x7FFFFFFF (ANG180-1). Compare as unsigned (>>> 0).

## Task M6b — tables and view size (marker: M6b)

Port from r_main.c: R_InitTables (509-543), R_InitTextureMapping (544-613), R_InitLightTables (614-657), R_SetViewSize (658-670), R_ExecuteSetViewSize (671-772).
Test: after R_ExecuteSetViewSize with screenblocks 10 and detailLevel 0: viewwidth 320, viewheight 168, centerx 160, centery 84, centerxfrac === 160<<16, projection === centerxfrac.

## Task M6c — column drawer (marker: M6c)

Port from references/DOOM/linuxdoom-1.10/r_draw.c: R_DrawColumn (find it with `grep -n "R_DrawColumn" r_draw.c`, read only its body) and R_InitBuffer (line 696 to the end of that function).
Test: draw one column of a known texture into the framebuffer and check that the pixels equal colormap[texel].

## Task M6d — frame setup (marker: M6d)

Port from r_main.c: R_Init (773-829), R_SetupFrame (830-869), R_RenderPlayerView (870-end). R_RenderPlayerView must call R_RenderBSPNode, which does not exist yet: import it from r_bsp.js and create r_bsp.js with an empty exported R_RenderBSPNode marked "// TODO M6 part 2".
When all four markers M6a-M6d are DONE, also write "## M6 part 1 DONE".
