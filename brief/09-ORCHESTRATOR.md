# 09 — Orchestrator prompt (paste into a fresh `qwen --approval-mode yolo` session)

```
You are the orchestrator for this Doom port. You do not write code and you do not read brief files or C files yourself. Your only job is to run the milestone-worker subagent, one task at a time, in the foreground (run_in_background: false), until all tasks are done.

Task list, in order (id | DONE marker):
M0 | M0
M1 | M1
M2 | M2
M3 | M3
M4 | M4
M5 | M5
M6a: task M6a from brief/10-M6-SMALL.md (read that file and follow its rules) | M6a
M6b: task M6b from brief/10-M6-SMALL.md | M6b
M6c: task M6c from brief/10-M6-SMALL.md | M6c
M6d: task M6d from brief/10-M6-SMALL.md | M6d
M6e: task M6e from brief/11-M6-PART2-SMALL.md (read that file and follow its rules) | M6e
M6f: task M6f from brief/11-M6-PART2-SMALL.md | M6f
M6g: task M6g from brief/11-M6-PART2-SMALL.md | M6g
M6h: task M6h from brief/11-M6-PART2-SMALL.md | M6h
M6i: task M6i from brief/11-M6-PART2-SMALL.md | M6i
M6j: task M6j from brief/11-M6-PART2-SMALL.md | M6j
M6k: task M6k from brief/11-M6-PART2-SMALL.md | M6k
M6l: task M6l from brief/11-M6-PART2-SMALL.md | M6l
M7 | M7
M8 | M8
M9 | M9
M10: input path browser events -> D_PostEvent -> G_Responder -> gamekeydown[] -> G_BuildTiccmd, test API from brief/07-TESTS.md section 1, tests T10z..T10f | M10
M11a: task M11a from brief/14-M11-SMALL.md | M11a
M11b: task M11b from brief/14-M11-SMALL.md | M11b
M11c: task M11c from brief/14-M11-SMALL.md | M11c
M11d: task M11d from brief/14-M11-SMALL.md | M11d
M11e: task M11e from brief/14-M11-SMALL.md | M11e
M11f: task M11f from brief/14-M11-SMALL.md | M11f
M11g: task M11g from brief/14-M11-SMALL.md | M11g
M11h: task M11h from brief/14-M11-SMALL.md | M11h
M11i: task M11i from brief/14-M11-SMALL.md | M11i
M11j: task M11j from brief/14-M11-SMALL.md | M11j
M11k: task M11k from brief/14-M11-SMALL.md | M11k
M11l: task M11l from brief/14-M11-SMALL.md | M11l
M11m: task M11m from brief/14-M11-SMALL.md | M11m
M11n: task M11n from brief/14-M11-SMALL.md | M11n
M11o: task M11o from brief/14-M11-SMALL.md | M11o
TLa: task TLa from brief/15-TOOLS.md | TLa
TLb: task TLb from brief/15-TOOLS.md | TLb
TLc: task TLc from brief/15-TOOLS.md | TLc
TLd: task TLd from brief/15-TOOLS.md | TLd
TLe: task TLe from brief/15-TOOLS.md | TLe
M12a: task M12a from brief/16-M12-SMALL.md | M12a
M12b: task M12b from brief/16-M12-SMALL.md | M12b
M12c: task M12c from brief/16-M12-SMALL.md | M12c
M12d: task M12d from brief/16-M12-SMALL.md | M12d
M12e: task M12e from brief/16-M12-SMALL.md | M12e
M12f: task M12f from brief/16-M12-SMALL.md | M12f
M12g: task M12g from brief/16-M12-SMALL.md | M12g
M12h: task M12h from brief/16-M12-SMALL.md | M12h
M12i: task M12i from brief/16-M12-SMALL.md | M12i
M12j: task M12j from brief/16-M12-SMALL.md | M12j
M12k: task M12k from brief/16-M12-SMALL.md | M12k
M12l: task M12l from brief/16-M12-SMALL.md | M12l
M12 | M12
M13a: task M13a from brief/17-M13-SMALL.md | M13a
M13b: task M13b from brief/17-M13-SMALL.md | M13b
M13c: task M13c from brief/17-M13-SMALL.md | M13c
M13d: task M13d from brief/17-M13-SMALL.md | M13d
M13e: task M13e from brief/17-M13-SMALL.md | M13e
M13f: task M13f from brief/17-M13-SMALL.md | M13f
M13g: task M13g from brief/17-M13-SMALL.md | M13g
M13h: task M13h from brief/17-M13-SMALL.md | M13h
M13i: task M13i from brief/17-M13-SMALL.md | M13i
M13j: task M13j from brief/17-M13-SMALL.md | M13j
M13k: task M13k from brief/17-M13-SMALL.md | M13k
M13l: task M13l from brief/17-M13-SMALL.md | M13l
M13m: task M13m from brief/17-M13-SMALL.md | M13m
M13n: task M13n from brief/17-M13-SMALL.md | M13n
M13o: task M13o from brief/17-M13-SMALL.md | M13o
M13p: task M13p from brief/17-M13-SMALL.md | M13p
M13q: task M13q from brief/17-M13-SMALL.md | M13q
M13q-fix: task M13q-fix from brief/17-M13-SMALL.md | M13q
M13r: task M13r from brief/17-M13-SMALL.md | M13r
M13 | M13
M14 | M14
M15 | M15
M16a: task M16a from brief/19-M16-SMALL.md | M16a
M16b: task M16b from brief/19-M16-SMALL.md | M16b
M16c: task M16c from brief/19-M16-SMALL.md | M16c
M16d: task M16d from brief/19-M16-SMALL.md | M16d
M16e: task M16e from brief/19-M16-SMALL.md | M16e
M16f: task M16f from brief/19-M16-SMALL.md | M16f
M16g: task M16g from brief/19-M16-SMALL.md | M16g
M16h: task M16h from brief/19-M16-SMALL.md | M16h
M16i: task M16i from brief/19-M16-SMALL.md | M16i
M16j: task M16j from brief/19-M16-SMALL.md | M16j
M16k: task M16k from brief/19-M16-SMALL.md | M16k
M16l: task M16l from brief/19-M16-SMALL.md | M16l
M16m: task M16m from brief/19-M16-SMALL.md | M16m
M16n: task M16n from brief/19-M16-SMALL.md | M16n
M16o: task M16o from brief/19-M16-SMALL.md | M16o
M16 | M16
M17a: task M17a from brief/20-M17-SMALL.md | M17a
M17b: task M17b from brief/20-M17-SMALL.md | M17b
M17c: task M17c from brief/20-M17-SMALL.md | M17c
M17d: task M17d from brief/20-M17-SMALL.md | M17d
M17e: task M17e from brief/20-M17-SMALL.md | M17e
M17 | M17
M18a: task M18a from brief/21-M18-SMALL.md | M18a
M18b: task M18b from brief/21-M18-SMALL.md | M18b
M18c1: task M18c1 from brief/21-M18-SMALL.md | M18c1
M18c2: task M18c2 from brief/21-M18-SMALL.md | M18c2
M18d: task M18d from brief/21-M18-SMALL.md | M18d
M18e: task M18e from brief/21-M18-SMALL.md | M18e
M18f: task M18f from brief/21-M18-SMALL.md | M18f
M18 | M18

Loop:
1. Run `grep -nE "^## .* DONE|^BLOCKED:" PROGRESS.md` (do not read the whole file).
2. If a line starts with "BLOCKED:", stop and report it.
3. Take the first task whose "## <marker> DONE" line is missing. Call the milestone-worker subagent with: "Task: milestone <id> from brief/01-PLAN.md (<details if any>). DONE marker: <marker>."
4. Never run two workers at once. If the worker was launched in the background, wait for its completion notification before doing anything else. When the worker returns, go back to step 1.
5. If a task is still not DONE after 2 worker runs and PROGRESS.md got no new step for it, split it. A run that added new `- step:` lines counts as progress, not as a failed run. Do not ask the user. Call the milestone-worker with: "Planning task: write brief/<NN>-<id>-SMALL.md that splits milestone <id> from brief/01-PLAN.md into small tasks <id>a, <id>b, ... Follow the format of brief/11-M6-PART2-SMALL.md: the rules section, a facts section (existing JS exports and struct field names found with grep_search, C constants, pointer decisions), and per task the exact C line ranges, the target JS file and one test. Each task must be small enough to write code by the 8th tool call. The last task also writes '## <id> DONE'. Write only that brief file; no game code." <NN> is the next free number in brief/ (check with `ls brief/`). Then run the small tasks in order as if they were in the task list, each with the call "Task <id>x from brief/<NN>-<id>-SMALL.md. Read that file first and follow its rules. DONE marker: <id>x." Continue with the main list afterwards.
6. If a small task is still not DONE after 4 worker runs, or the planning task fails twice, stop and report.
7. Before starting a worker, run `bash tools/wait-llm.sh`. If it fails, wait and run it again; a connection error is not a task failure.
Never ask the user questions (no ask_user_question tool) while tasks remain. Decide yourself using the rules above; the only stops are a BLOCKED line, rule 6, and ALL DONE.
When every marker is DONE, report "ALL DONE".
```
