# 08 — Prompts to paste into Qwen Code (one session per milestone)

Start every session in `doom2-clone/` with a fresh context (`/clear`). Paste the prompt for the milestone. Do not paste two milestones at once.
The rendering milestones (M6-M8) are the hardest; if a session runs out of context, start a new one with the same prompt plus `Continue from the last step logged in PROGRESS.md.`

## Generic template (works for every milestone)

```
You are porting Doom (linuxdoom-1.10, C) to browser JavaScript in this folder.
1. Read brief/00-BRIEF.md completely. Its rules R1-R12 are hard rules.
2. Read the milestone <Mxx> in brief/01-PLAN.md and only the brief files it lists under "Read".
3. Read the C files it lists under "Port" from references/DOOM/linuxdoom-1.10/ before writing code.
4. Do the steps in order. After each step run its check and log command + output in PROGRESS.md.
5. When all checks pass write "## <Mxx> DONE" in PROGRESS.md and stop.
Do not start another milestone. Do not change files in brief/ or references/. Do not draw anything with canvas drawing calls; all pixels come from the WAD.
```

## Ready-made prompts

M0:
```
Do milestone M0 from brief/01-PLAN.md. Read brief/00-BRIEF.md first. Run the commands exactly as written and log their output in PROGRESS.md. If tools/setup.sh reports no WAD, stop and write "BLOCKED: M0 no WAD" in PROGRESS.md.
```

M1 to M5 (replace Mxx):
```
Do milestone Mxx from brief/01-PLAN.md, following the generic protocol in brief/00-BRIEF.md section 7. Port the listed C functions one by one with the same names. Use the number rules in brief/03-PORTING-RULES.md. Run `node --test game/tests/*.test.mjs` after every step.
```

M6 (walls) — split into three sessions:
```
Do milestone M6 from brief/01-PLAN.md. In this session port only r_main.c functions listed in M6 and r_draw.c R_DrawColumn. Write each function with the C name and a "// port of" comment. Do not port r_bsp.c or r_segs.c yet. Log progress in PROGRESS.md as "M6 part 1".
```
```
Continue milestone M6: port r_bsp.c completely (R_ClearClipSegs, R_ClipSolidWallSegment, R_ClipPassWallSegment, R_ClearDrawSegs, R_AddLine, R_CheckBBox, R_Subsector, R_RenderBSPNode). Log as "M6 part 2".
```
```
Continue milestone M6: port r_segs.c completely and the r_plane.c storage functions, then do steps M6.1-M6.2 and run the M6 checks. Take the screenshot game/shots/M06-walls.png with chrome-devtools. Log as "M6 part 3".
```

M10 (player):
```
Do milestone M10 from brief/01-PLAN.md. Input must follow brief/03-PORTING-RULES.md section 7 exactly: browser events -> D_PostEvent -> G_Responder -> gamekeydown[] -> G_BuildTiccmd. Then build the test API from brief/07-TESTS.md section 1 and run T10z, T10a, T10a2, T10b, T10c, T10d, T10e, T10f with chrome-devtools evaluate_script. Log every result in PROGRESS.md.
```

Repair prompt (when a check keeps failing):
```
Check <Txx> fails: <paste the failing output>. Do not add features. Find the C function that implements this behaviour in references/DOOM/linuxdoom-1.10/, compare your port line by line with it, fix the difference, run the check again and log it in PROGRESS.md.
```

## Running Qwen Code with the local model

- Backend: Strata on the PC, OpenAI-compatible endpoint `http://127.0.0.1:8090/v1` (Mac side, through the existing tunnel), model `qwen4-35b-a3b-ud-q4_k_xl`. Settings are already in `~/.qwen/settings.json`.
- Start: `cd ~/Desktop/localhost/olama/doom2-clone && qwen` then paste the prompt.
- chrome-devtools MCP must be enabled in Qwen Code for browser checks.
