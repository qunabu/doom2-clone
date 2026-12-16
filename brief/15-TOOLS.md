# 15 — helper tools for the worker (TLa-TLe)

Before M12, build five small tools. They exist so that later tasks take fewer tool calls:
most LOOP_DETECTED failures so far came from 40+ small reads and greps before the first
edit, and two M11n runs did the work but lost it because they looped before logging.
Do these five tasks, one per worker run, in order. Each has its own DONE marker.

## Rules for every task

- Read PROGRESS.md only with `grep -nE "^## TL|^BLOCKED" PROGRESS.md`.
- Do not read other brief files. The facts below are enough.
- No npm packages, no downloads. Node is v24: `fetch` and `WebSocket` are global.
- By your 8th tool call at the latest start writing the file. If you are about to repeat
  a tool call you already made, do not; write what you have instead.
- Log the steps, the test command and its result in PROGRESS.md under a heading
  `## TLx — <title>`, and finish with the line `## TLx DONE` (x = your task letter).
- Run `node --test game/tests/*.test.mjs` at the end of each task; it must stay green.

## Facts already established

- C sources: references/DOOM/linuxdoom-1.10/*.c and *.h. A function definition there
  starts at column 0 with the return type, either on the same line as the name
  (`void P_UseLines (player_t* player)`) or on the line above
  (`boolean\nPTR_UseTraverse (intercept_t* in)`). The body opens with `{` at column 0 and
  closes with `}` at column 0.
- The game runs at http://localhost:8100/game/index.html, served by
  `python3 -m http.server 8100 --bind 127.0.0.1` from the repo root. Check with
  `curl -s -o /dev/null -w "%{http_code}" http://localhost:8100/game/index.html`.
- game/src/testapi.js builds `window.__doom` (ready, mapStats, state, press, runTics,
  teleport, mobjs, pause). p_setup.js exports `lines, sectors, numlines, numsectors`.
  A line has v1/v2 (x, y in 16.16 fixed point), special, tag, frontsector, backsector.
  A sector has floorheight, ceilingheight (fixed point), specialdata, index.
- Front side of a line is to the right of v1 -> v2. A point 40 units in front of the
  middle of the line: normal = (dy, -dx) / length; player angle faces back along -normal.
- Chrome on this Mac: `/Applications/Google Chrome.app/Contents/MacOS/Google Chrome`.
- The model server the worker talks to is http://127.0.0.1:8090/v1 (an SSH tunnel that
  sometimes drops for a few minutes and comes back by itself).

## TLa — tools/c-func.mjs (C function lookup)

`node tools/c-func.mjs <Name> [file.c]` prints the whole definition of C function Name
(including the return-type line above it when the type is on its own line), each line
prefixed with `file.c:LINE:`. Without file.c it searches all .c files. Not found: print
`not found: Name` and exit 1. `node tools/c-func.mjs --list p_map.c` prints one line per
function: `Name START-END`.
Test (game/tests/tools.test.mjs, uses child_process.execFileSync): `P_UseLines` is found
in p_map.c and its output contains `PTR_UseTraverse`; `--list p_doors.c` contains
`EV_DoDoor`. DONE marker: TLa.

## TLb — test API helpers (game/src/testapi.js)

Add to window.__doom, each with a one-line comment:
- `lines(filter)`: array of `{i, special, tag, x, y, front, back}` (x, y = middle of the
  line in map units, front/back = sector index or -1); filter `{special: [..]}` or
  `{tag: n}` optional.
- `sector(i)`: `{floor, ceiling, special, tag, active}` in map units; active = specialdata
  is set.
- `faceLine(i, dist = 40)`: teleport the player `dist` units in front of line i, facing
  it (see Facts), return the new state().
- `frameHash()`: a 32-bit FNV-1a hash of the current frame's pixels (grep game/src for the
  framebuffer that I_FinishUpdate draws from; hash that array, not the canvas).
Check it in the browser with chrome-devtools evaluate_script: faceLine on the nearest
special-117 line, press('Space', 1), runTics(10): sector(back).ceiling is higher than
before. Log the numbers. DONE marker: TLb.

## TLc — tools/doom-eval.mjs (one-shot browser check)

`node tools/doom-eval.mjs "<js expression>" [--shot path.png] [--tics N]`:
starts Chrome headless (`--headless=new --remote-debugging-port=9333
--user-data-dir=<tmp dir>`), opens the game URL through the DevTools protocol
(`/json/new?<url>` with method PUT, then the tab's webSocketDebuggerUrl), waits until
`window.__doom && window.__doom.ready` (poll every 200 ms, give up after 20 s), evaluates
the expression with Runtime.evaluate (`awaitPromise: true, returnByValue: true`), prints
the result as JSON, saves a screenshot with Page.captureScreenshot when --shot is given,
and always kills Chrome and removes the tmp dir at the end. Exit 1 with the message on
any error (also when the game server is down: say so).
Test: `node tools/doom-eval.mjs "window.__doom.mapStats().linedefs"` prints a number > 0.
Log the command and its output (no node --test for this one; it needs the server).
DONE marker: TLc.

## TLd — tools/wait-llm.sh (tunnel check)

`bash tools/wait-llm.sh [seconds=300]`: polls
`curl -s -o /dev/null -w "%{http_code}" -m 5 http://127.0.0.1:8090/v1/models` every 10 s
until it gives 200 (exit 0) or the time runs out (print `model server down` and exit 1).
Test: run it once and log the result. Then add one rule to the numbered rules in
brief/09-ORCHESTRATOR.md: "Before starting a worker, run `bash tools/wait-llm.sh`. If it
fails, wait and run it again; a connection error is not a task failure." DONE marker: TLd.

## TLe — tell the worker about the tools

Edit .qwen/agents/milestone-worker.md (small edits only, do not rewrite it):
- Add a section `## Tools` listing tools/c-func.mjs, tools/doom-eval.mjs,
  window.__doom.lines/sector/faceLine/frameHash and tools/wait-llm.sh, one line each with
  an example. Say: "To read a C function use c-func.mjs, not grep plus read_file."
- Add a rule: "After each edit that works (file saved and tests pass), append a line
  `- step: <what changed>` under your task heading in PROGRESS.md at once. Do not wait
  for the end."
In brief/09-ORCHESTRATOR.md rule 5, add that a run which added new `- step:` lines counts
as progress, not as a failed run. DONE marker: TLe.
