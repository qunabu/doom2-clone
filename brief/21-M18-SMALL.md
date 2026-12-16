# 21 — M18 (final acceptance) split into small tasks

M18 runs every check from brief/07-TESTS.md: the node test suite, 29 browser checks,
TR and TF, and writes a manual checklist. That is too much for one worker run. Do these
six tasks instead, one per worker run, in order. Each has its own DONE marker. Do NOT
write another split brief.

## Rules for every small task

- Read PROGRESS.md only with `grep -nE "^## M1[78]|^BLOCKED|^\| T" PROGRESS.md | tail -40`.
  Do not read the whole file.
- Read only brief/07-TESTS.md section 3 rows for YOUR check ids
  (`grep -nE "^\| (T5|T10)" brief/07-TESTS.md` style). Do not read other brief files.
- The game server must be up: `curl -s -o /dev/null -w "%{http_code}" http://localhost:8100/game/index.html` -> 200. If it is down, write
  `BLOCKED: game server down` and stop.
- Base URL for every check: `http://localhost:8100/game/index.html` with `?warp=1&skill=3`. Before each check:
  wait for `__doom.ready === true`, call `__doom.pause(true)`.
- Use `node tools/doom-eval.mjs "<expr>" [--shot game/shots/m18-<id>.png] [--tics N]` for
  one-shot checks; use chrome-devtools tools only when a check needs several steps on one
  page (teleport, press, compare).
- Screenshots go to `game/shots/m18-<id>.png`.
- A check that FAILS: if the cause is obvious and the fix is at most ~3 small edits in one
  file, fix it, re-run the node suite (command below), re-run the check. Otherwise record
  FAIL with a one-line reason and move on. Never spend more than 6 tool calls fixing one
  check. Do not refactor.
- Node suite (from repo root):
  `for f in game/tests/*.test.mjs; do perl -e 'alarm 60; exec @ARGV' node $f >/dev/null 2>&1 || echo FAIL $f; done`
- Record results in PROGRESS.md under your task heading as table rows:
  `| <id> | PASS/FAIL | <measured value or one-line reason> | <screenshot or -> |`
- End with the DONE marker line `## M18x DONE`.

## M18a — node test suite

Run the node suite. Every file must pass. For each failing file: run it alone to see the
error, fix if small (rule above), else record FAIL. Rows: one row `node-suite` with the
count of passing/total files, plus one row per file that still fails.
DONE marker: `## M18a DONE`.

## M18b — browser checks M5 + M10

Check ids: T5, T5c, T5d, T10z, T10a, T10a2, T10b, T10c, T10d, T10e, T10f.
map01 facts: game/tests/map01-facts.json.
DONE marker: `## M18b DONE`.

## M18c — browser checks M11 + M12 + M13

Check ids: T11a, T11b, T11c, T11d, T12, T13a, T13b, T13c.
T11a is a node/grep check, not a browser check.
DONE marker: `## M18c DONE`.

## M18d — browser checks M14 + M15

Check ids: T14a, T14b, T14c, T15a, T15b.
VERIFIED setups (use these, do not search the map; ammo/health: read (await import("/game/src/g_game.js")).players[0], because __doom.state().player.ammo is a TODO stub):
- Monster type numbers in __doom.mobjs(null) are mobjtype_t indices: zombieman MT_POSSESSED = 1, clip MT_CLIP = 63.
- T14b: zombieman at (1392,-160). `teleport(1392,140,270)` (300 units, facing it), `runTics(350)` -> health 58 (verified).
- T14c: same zombieman. `teleport(1392,0,270)`, then up to 10 times: `press('ControlLeft',1); runTics(14)` until its health <= 0
  (verified: dead after 4 shots, death state 193), then `runTics(35)`: count of type-63 mobjs goes 5 -> 6 (dropped clip).
DONE marker: `## M18d DONE`.

## M18e — browser checks M16 + TR + TF

Check ids: T16a, T16b, T16c, TR, TF.
TR is the grep row in 07-TESTS.md section 3. TF: play 60 s (`runTics(2100)` unpaused, or
press keys), then read console messages: no errors.
DONE marker: `## M18e DONE`.

## M18f — result table, manual checklist, M18 DONE

1. Under `## M18f` in PROGRESS.md write one summary table of all check ids from M18a-e
   (copy the rows, do not re-run checks) and a line `Totals: N PASS, M FAIL`.
2. Write the manual checklist for the user exactly as in brief/07-TESTS.md section 4
   point 4 (grep `^   - \[ \]` there), unticked.
3. List every FAIL with its reason under `### Known failures`.
4. Write `## M18f DONE` and then `## M18 DONE`.

## M18c was split (first run: 70 min, only T11a recorded)

T11a is already recorded under `## M18c` in PROGRESS.md — do not redo it. Do M18c1 and
M18c2 instead of M18c. Hard limit for these two: at most 4 doom-eval attempts per check.
If a check still does not pass after 4 attempts, record FAIL with a one-line reason and go
to the next check. Do not search the map for the "perfect" spot: take the first candidate.

### M18c1 — T11b, T11c, T11d

- T11c hint: lines 103-105 have special 48 (scrolling wall, WFALL1) — teleport 64 units in
  front of line 103 facing it, screenshot, `runTics(8)`, screenshot, compare frameHash.
- VERIFIED positions (teleport(x, y, angleDeg) puts the player 40 units in front, facing the line):
  - T11b door: line 165 (special 117, door sector = line.backsector, sector 27, ceiling -64 closed):
    `teleport(760,-160,180)`. IMPORTANT: right after spawn usedown=1 (G_PlayerReborn), so the FIRST
    use press is swallowed. Press use twice: `press('Space',1); runTics(2); press('Space',1); runTics(60)`
    -> backsector ceiling goes from -64 to 28 (verified).
  - T11c scroller: line 103 (special 48): `teleport(248,184,180)`.
  - T11d exit switch: line 774 (special 11): `teleport(216,-672,90)`, use (press twice as above), `runTics(2)`
    -> gamestate becomes 6 (GS_INTERMISSION) (verified), gameaction was ga_completed.
  Do not search the map for other positions. Use these.
- Write the rows under a heading `## M18c1`, end with `## M18c1 DONE`.

### M18c2 — T12, T13a, T13b, T13c

- Write the rows under `## M18c2`, end with `## M18c2 DONE` and then `## M18c DONE`.
